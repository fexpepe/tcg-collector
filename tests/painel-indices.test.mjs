// O painel com o banco frio (migração 20261221a + admin.js): em 19/12/2026 a
// 1ª abertura do dia levou 32 s, 27 deles na admin_dashboard, que toda aba
// esperava. Eram leituras espalhadas de disco: as páginas de gente no meio
// das dos robôs, e a card_views inteira pra um top 20.
//
// Ensaiado no PGlite com 380 mil eventos (ver o README das migrações):
// respostas idênticas em 1, 7, 30 e 90 dias, lendo de 4 a 11 vezes menos. O
// que se trava aqui:
//   - o índice serve às consultas do painel (colunas e filtro) e o maior
//     evento que o site manda cabe nele: linha grande demais é RECUSADA;
//   - a migração é só índice e vacuum: nenhuma função recriada;
//   - a aba que não usa o painel geral não espera por ele, nem pelo alarme.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const pasta = join(raiz, "supabase", "migrations");
const ler = (...p) => readFileSync(join(raiz, ...p), "utf8").replace(/\r\n/g, "\n");
const semNota = (txt) => txt.replace(/--[^\n]*/g, "");
const junto = (txt) => txt.replace(/\s+/g, " ");
const bruta = ler("supabase", "migrations", "20261221a_painel_indices.sql");
const sql = junto(semNota(bruta));
const admin = ler("src", "admin.js");
const erros = ler("src", "erros.js");

// A última versão de uma função no repositório.
const migracoes = readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort().map((f) => ler("supabase", "migrations", f));
const funcao = (nome) => {
  const txt = migracoes.filter((t) => t.includes(`create or replace function public.${nome}(`)).at(-1);
  assert.ok(txt, `não achei a função ${nome}`);
  const i = txt.indexOf(`create or replace function public.${nome}(`), abre = txt.indexOf("$$", i);
  return junto(semNota(txt.slice(i, txt.indexOf("$$;", abre + 2))));
};

test("só índice e vacuum: nenhuma função, tabela ou dado muda", () => {
  assert.doesNotMatch(sql, /create (or replace )?function|create table|\b(update|delete|insert|truncate)\b [a-z]/i);
  assert.equal((sql.match(/create index if not exists/g) || []).length, 3, "roda duas vezes sem erro");
  assert.ok(sql.includes("alter table public.events set (autovacuum_vacuum_insert_scale_factor = 0.01);"));
  for (const i of ["events_gente_idx", "events_gente_anon_idx", "card_views_top_idx"]) {
    assert.ok(bruta.slice(bruta.indexOf("-- Desfazer:")).includes(`public.${i}`), `o Desfazer tira o ${i}`);
  }
});

test("o índice de gente leva as colunas que o painel lê, com o mesmo filtro", () => {
  assert.ok(sql.includes("events_gente_idx on public.events (name, ts) include (anon, uid, path, game, props) where not bot;"));
  assert.ok(sql.includes("events_gente_anon_idx on public.events (anon, ts) where name = 'pageview' and not bot and anon is not null;"));
  assert.ok(sql.includes("card_views_top_idx on public.card_views (views desc);"));
  // Coluna fora do índice faz o banco voltar a abrir a tabela.
  const tem = ["ts", "name", "anon", "uid", "path", "game", "props"];
  const pv = /pv as \( select ([a-z, ]+) from events where name = 'pageview' and not bot and ts >= ini \)/.exec(funcao("admin_dashboard"));
  assert.ok(pv, "a base da admin_dashboard mudou: conferir o índice");
  pv[1].split(",").forEach((c) => assert.ok(tem.includes(c.trim()), `coluna fora do índice: ${c}`));
  for (const f of ["admin_pulso", "admin_jogos"]) assert.match(funcao(f), /from events where not bot and ts >= ant and name in \(/, f);
});

test("o maior jserror do site cabe numa linha de índice (~2,7 KB)", () => {
  assert.ok(erros.includes("slice(0, 300)") && erros.includes(".slice(0, 200), k }") && erros.includes("crus.length < 3") && erros.includes('".$1").slice(0, 120)'),
    "mudou um teto do jserror: refazer a conta do cabeçalho da 20261221a");
  // Tudo no teto, sem contar com a compressão, mais o resto das colunas.
  const props = { m: "x".repeat(300), s: "x".repeat(200), k: "persistente", f: Array(3).fill("x".repeat(120)), d: "m", v: "x".repeat(20), bt: "webdriver" };
  assert.ok(JSON.stringify(props).length + 80 + 64 + 32 + 16 < 1500);
});

// ── O painel ────────────────────────────────────────────────────────────────
test("a aba Robôs não espera o painel geral: ele é só o plano B dela", () => {
  assert.ok(admin.includes('    robos: ["robos"]\n  };'), "NEEDS da aba");
  assert.ok(admin.includes('const RESERVA = { robos: "dash" };'));
  assert.ok(admin.includes("const planoB = reserva && !vals[0] ? await need(reserva) : null;"), "só busca quando a consulta da aba não veio");
  assert.ok(admin.includes("d = d || {};   // o plano B também pode não ter vindo"));
});

test("o portão abre pela consulta da aba e cai na admin_dashboard sem ela", () => {
  const i = admin.indexOf("// 1ª pintura:"), portao = admin.slice(i, admin.indexOf("let quadro = 0;", i));
  assert.ok(portao.includes('(suas.indexOf("dash") < 0 && await need(suas[0])) || await need("dash")'));
  // É a resposta que prova o acesso: a 1ª consulta de cada aba tem que
  // devolver null pra quem não é admin.
  const needs = Function(`return (${/const NEEDS = (\{[\s\S]*?\n  \});/.exec(admin)[1]})`)();
  const rpc = Object.assign(Function(`return (${/const RPC = (\{[\s\S]*?\n  \});/.exec(admin)[1]})`)(), { funnel: "admin_funnel" });
  const portas = new Set(Object.values(needs).filter((k) => !k.includes("dash")).map((k) => rpc[k[0]]));
  assert.ok(portas.size >= 15);
  for (const f of portas) {
    assert.match(funcao(f), /if not (_is_admin\(\)|exists \(select 1 from profiles where user_id = auth\.uid\(\) and is_admin\)) then return null; end if;/, `${f} sem a trava de admin`);
  }
});

test("o alarme de medição não segura a aba: entra em cima quando chega", () => {
  assert.ok(admin.includes('const pedeSaude = need("health");'));
  const espera = /const \[vals\] = await Promise\.all\((.*)\);/.exec(admin);
  assert.ok(espera && !espera[1].includes("health"), "a saúde fora da espera da aba");
  const i = admin.indexOf("if (!saude) pedeSaude.then(");
  const chega = admin.slice(i, admin.indexOf("});", i));
  assert.ok(i > 0 && chega.includes("my !== seq") && chega.includes('insertAdjacentHTML("afterbegin", aviso(tab))'));
});

test("o README das migrações e o BACKEND.md contam a 20261221a", () => {
  assert.ok(ler("supabase", "migrations", "README.md").includes("`20261221a`"));
  assert.ok(ler("docs", "BACKEND.md").includes("(20261221a)"));
});

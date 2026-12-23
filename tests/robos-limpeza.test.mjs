// A limpeza das páginas antigas de robô (20261221b prepara, 20261221c liga):
// em 21/12/2026 o banco tinha 385 dos 500 MB do plano gratuito, 300 deles na
// `events`, e 93% das páginas dela são de robô.
//
// Ensaiada no PGlite com 378 mil eventos (ver o README das migrações): 27
// RPCs respondem o mesmo antes e depois. O que se trava aqui é o que não tem
// volta:
//   - o passo 1 não apaga evento, e o passo 2 é o único que chama a rotina;
//   - só sai página de robô, sem conta, com mais de 30 dias, já contada;
//   - refazer o resumo de um dia limpo não zera os robôs dele.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (...p) => readFileSync(join(raiz, ...p), "utf8").replace(/\r\n/g, "\n");
const mig = (f) => ler("supabase", "migrations", f);
const semNota = (txt) => txt.replace(/--[^\n]*/g, "");
const junto = (txt) => txt.replace(/\s+/g, " ");
const corpo = (txt, nome) => {
  const i = txt.indexOf(`create or replace function public.${nome}(`);
  assert.ok(i >= 0, "não achei a função " + nome);
  return semNota(txt.slice(i, txt.indexOf("end $$;", i)));
};
const linhas = (txt) => txt.split("\n").map((l) => l.trim().replace(/\s+/g, " ")).filter(Boolean);
const prepara = mig("20261221b_robos_limpeza.sql"), liga = mig("20261221c_robos_limpeza_liga.sql");
const antiga = mig("20261218a_robos_rapido.sql");
const limpa = junto(corpo(prepara, "robos_limpa"));

test("o passo 1 não apaga evento: a rotina nasce, mas ninguém a chama nem agenda", () => {
  const fora = semNota(prepara).replace(/create or replace function[\s\S]*?end \$\$;/g, "");
  assert.doesNotMatch(fora, /\b(delete|truncate|update|insert)\b|robos_limpa\(\s*\d|perform|cron\./i);
  assert.ok(junto(fora).includes("revoke all on function public.robos_limpa(int, int) from public, anon, authenticated;"));
});

test("só sai página de robô, sem conta e com mais de 30 dias", () => {
  const apaga = [...junto(semNota(prepara)).matchAll(/delete from events e? ?where[^;]*;/g)].map((m) => m[0]);
  assert.equal(apaga.length, 1, "um delete só na tabela de eventos");
  assert.ok(apaga[0].includes("where e.name = 'pageview' and e.bot and e.uid is null and e.ts >= v_ini and e.ts < v_fim"));
  // A admin_erros sabe que um erro é de robô pela página do mesmo navegador.
  assert.ok(apaga[0].includes("and not exists (select 1 from events j where j.anon = e.anon and j.name = 'jserror' and not j.bot)"));
  assert.ok(limpa.includes("- greatest(30, coalesce(p_dias, 30))"), "pedir menos de 30 não vale");
  assert.ok(limpa.includes("(corte - 1)::timestamp"));
});

test("dia que não bate com os dois resumos é refeito ou pulado, nunca apagado", () => {
  const i = limpa.indexOf("perform events_rollup(v_dia);"), pula = limpa.indexOf("continue;"), some = limpa.indexOf("delete from events");
  assert.ok(i > 0 && i < pula && pula < some, "confere ANTES de apagar");
  assert.equal(limpa.split("v_cru is distinct from").length, 5, "robos_dia e events_daily, antes e depois de refazer");
  assert.ok(limpa.indexOf("limpo_em = now()") > some, "marca o dia na mesma transação do delete");
  // Dia pulado não gasta a vez: senão 20 dias ruins travariam a fila.
  assert.ok(limpa.includes("exit when v_feitos >= ") && limpa.indexOf("v_feitos := v_feitos + 1") > some);
});

test("refazer o resumo de um dia limpo não zera os robôs", () => {
  const robos = junto(corpo(prepara, "robos_rollup"));
  const guarda = robos.indexOf("r.limpo_em is not null) then update robos_dia r set updated_at = now(), gente = (");
  assert.ok(guarda > 0 && guarda < robos.indexOf("insert into robos_dia"), "o dia limpo sai antes de recontar");
  assert.doesNotMatch(robos.slice(guarda, robos.indexOf("return;", guarda)), /pageviews =|navegadores =|dados =/);
  const eventos = junto(corpo(prepara, "events_rollup"));
  assert.ok(eventos.includes("bots = case when name = 'pageview' then bots else 0 end"));
  assert.ok(eventos.includes("bots = case when excluded.name = 'pageview' then events_daily.bots else excluded.bots end"));
  // Fora isso, são as da 20261218a.
  for (const f of ["robos_rollup", "events_rollup"]) {
    const novo = linhas(corpo(prepara, f)).join(" ").replace("group by 1, 2, 3, 4 on conflict", "group by 1, 2, 3, 4; on conflict");
    for (const l of linhas(corpo(antiga, f)).filter((x) => !/^(ini|fim) timestamptz/.test(x))) assert.ok(novo.includes(l), `${f} perdeu: ${l}`);
  }
});

test("nenhuma migração mais nova traz de volta as rotinas sem a proteção", () => {
  const depois = readdirSync(join(raiz, "supabase", "migrations")).filter((f) => f.endsWith(".sql") && f > "20261221b");
  for (const f of depois) for (const nome of ["robos_rollup", "events_rollup"]) {
    if (mig(f).includes(`create or replace function public.${nome}(`)) assert.match(corpo(mig(f), nome), /limpo_em is not null/, `${f}: ${nome}`);
  }
});

test("o passo 2 exige o 1, agenda sem duplicar e avisa que não tem volta", () => {
  const sql = junto(semNota(liga));
  assert.ok(sql.indexOf("to_regprocedure('public.robos_limpa(integer,integer)') is null then raise exception") > 0);
  assert.ok(sql.indexOf("cron.unschedule(jobid)") < sql.indexOf("cron.schedule('sleevu-robos-limpa', '30 3 * * *', 'select public.robos_limpa(30, 20);')"));
  assert.match(liga, /APAGA DADO E NÃO TEM VOLTA/);
  // O vacuum comum depois do full: é ele que devolve a leitura só pelo índice.
  assert.ok(liga.indexOf("--   vacuum full public.events;") < liga.indexOf("--   vacuum analyze public.events;"));
  assert.doesNotMatch(sql, /vacuum/, "vacuum não roda junto com outros comandos");
});

test("o índice repetido só sai se o outro existir e estiver válido", () => {
  const sql = junto(semNota(prepara));
  const i = sql.indexOf("to_regclass('public.events_anon_idx') and i.indisvalid) then raise exception");
  assert.ok(i > 0 && i < sql.indexOf("drop index if exists public.events_anon_ts_idx;"));
});

test("nenhum cifrão solto, e a documentação conta a regra", () => {
  for (const l of (prepara + liga).split("\n")) if (l.includes("$")) assert.match(l, /\$\$/, "cifrão solto: " + l.trim());
  const readme = mig("README.md");
  for (const m of ["20261221b", "20261221c"]) assert.ok(readme.includes(`\n- \`${m}\``), m);
  assert.match(ler("docs", "BACKEND.md"), /`robos_limpa`/);
  assert.match(ler("src", "admin.js"), /página aberta por robô fica 30 dias/);
});

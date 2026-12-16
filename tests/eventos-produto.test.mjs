// Os nomes dos eventos de produto (E6) precisam bater EXATAMENTE com a whitelist
// do trigger `events_guard` no banco (migração 20260830a). O banco descarta
// CALADO o nome que não conhece — `return null` no BEFORE INSERT, e o PostgREST
// responde 201 do mesmo jeito. Ou seja: um nome errado aqui não gera erro
// nenhum, em lugar nenhum; simplesmente mede zero para sempre, e a gente só
// descobre meses depois olhando um painel vazio e achando que ninguém usa a
// feature.
//
// Este teste é a única coisa entre um typo e esse silêncio.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8");

// A whitelist como o BANCO a conhece, lida da migração — não copiada à mão pra
// cá, senão as duas listas divergiriam sem ninguém notar. Vale a migração MAIS
// NOVA que (re)define o events_guard: `create or replace` substitui a função
// inteira, então a lista que está no banco é a da última que a escreveu (hoje a
// 20260914a, que herdou os sete nomes da 20260830a).
function nomesDaMigracao() {
  const dir = join(raiz, "supabase", "migrations");
  const arquivos = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const define = arquivos.filter((f) => /create or replace function public\.events_guard\(\)/.test(ler(join("supabase", "migrations", f))));
  assert.ok(define.length, "nenhuma migração define o events_guard");
  const sql = ler(join("supabase", "migrations", define[define.length - 1]));
  // A lista vai até o 1º ")": até 2026-12 a regex pedia um "then return null"
  // logo depois, que o guard não tem desde a 20260914a (agora é "then perform
  // _descarta") — ela só passava porque esticava até um "_is_admin()) then
  // return null" de outra função mais abaixo no mesmo arquivo. A 20261216a
  // não tem nada depois do guard e o acaso acabou.
  const bloco = /new\.name not in \(([^)]*)\)/.exec(sql);
  assert.ok(bloco, `não achei a whitelist no SQL da migração ${define[define.length - 1]}`);
  return new Set([...bloco[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
}

// E como o CLIENTE a conhece.
function nomesDoCliente() {
  const js = ler("src/shared.js");
  const bloco = /const EVENTOS = \[([^\]]*)\]/.exec(js);
  assert.ok(bloco, "não achei a lista EVENTOS no shared.js");
  return new Set([...bloco[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
}

test("todo nome que o cliente envia existe na whitelist do banco", () => {
  const banco = nomesDaMigracao();
  for (const nome of nomesDoCliente()) {
    assert.ok(banco.has(nome), `'${nome}' não está na whitelist do events_guard — seria descartado em silêncio`);
  }
});

test("o pageview e o jserror continuam na whitelist", () => {
  // Eles não passam pelo logEvento, mas vivem na MESMA lista do banco: uma
  // migração futura que reescreva a função sem eles derrubaria o analytics
  // inteiro sem erro nenhum.
  const banco = nomesDaMigracao();
  assert.ok(banco.has("pageview"), "pageview saiu da whitelist");
  assert.ok(banco.has("jserror"), "jserror saiu da whitelist");
});

test("os cinco eventos de produto estão declarados no cliente", () => {
  const cliente = nomesDoCliente();
  for (const nome of ["export_done", "import_done", "deck_created", "backup_done", "share_created"]) {
    assert.ok(cliente.has(nome), `${nome} não está em EVENTOS`);
  }
});

test("todo logEvento do código usa um nome declarado", () => {
  // Pega o typo no lugar onde ele de fato acontece: na chamada.
  const cliente = nomesDoCliente();
  for (const arquivo of ["src/shared.js", "src/decks.js"]) {
    for (const m of ler(arquivo).matchAll(/logEvento\(\s*"([a-z_]+)"/g)) {
      assert.ok(cliente.has(m[1]), `${arquivo} chama logEvento("${m[1]}"), que não está em EVENTOS`);
    }
  }
});

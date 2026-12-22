// O retrato diário do /admin (migração 20261222a + admin.js): a série parou em
// 16/12/2026 e só foi vista dia 21. A conta foi ensaiada no PGlite (README das
// migrações); aqui se trava o que fazia a falha passar batida.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (...p) => readFileSync(join(raiz, ...p), "utf8").replace(/\r\n/g, "\n");
const bruta = ler("supabase", "migrations", "20261222a_retrato_diario.sql");
const sql = bruta.replace(/--[^\n]*/g, "");
const funcao = (txt, nome) => { const i = txt.indexOf(`create or replace function public.${nome}(`); assert.ok(i >= 0, nome); return txt.slice(i, txt.indexOf("end $$;", i)); };
const admin = ler("src", "admin.js");
const recorta = (ini, fim) => { const i = admin.indexOf(ini); assert.ok(i > 0, ini); return admin.slice(i, admin.indexOf(fim, i) + fim.length); };

test("o retrato tem as mesmas chaves e lê a coleção uma vez só", () => {
  const nova = funcao(sql, "metrics_snapshot"), velha = funcao(ler("supabase", "migrations", "20260928a_analytics_2_1.sql"), "metrics_snapshot");
  const chaves = (t) => [...t.matchAll(/^\s+'(\w+)',\s/gm)].map((m) => m[1]);
  assert.ok(chaves(velha).length >= 30);
  assert.deepEqual(chaves(nova), chaves(velha));
  assert.equal(nova.split("_colecao_usuarios()").length - 1, 1);
});

test("hoje e os dias atrasados são tarefas separadas, duas vezes por dia", () => {
  const agenda = [...sql.matchAll(/cron\.schedule\('([^']+)', '([^']+)', '([^']+)'\)/g)].map((m) => m.slice(1));
  assert.deepEqual(agenda, [
    ["sleevu-metrics-daily", "5 3,15 * * *", "select public.metrics_snapshot();"],
    ["sleevu-metrics-fecha", "15 3,15 * * *", "select public.metrics_fecha();"]
  ]);
  const fecha = funcao(sql, "metrics_fecha");
  assert.ok(fecha.includes("m.updated_at >= (g + interval '1 day') at time zone 'America/Sao_Paulo'"), "dia fotografado antes de terminar ainda está aberto");
  assert.ok(fecha.includes("exit when clock_timestamp() - inicio"), "para antes do tempo esgotar");
});

test("a aba Crescimento não refaz todos os buracos de uma vez", () => {
  const g = funcao(sql, "admin_growth");
  assert.ok(g.includes("perform metrics_fecha(5, 8);") && !g.includes("generate_series"));
  assert.ok(g.includes("set statement_timeout = '30s'") && g.includes("if not _is_admin() then return null; end if;"));
  assert.ok(sql.includes("revoke all on function public.metrics_fecha(int, int) from public, anon, authenticated;"));
});

test("nenhum cifrão dentro de corpo de função (o SQL Editor se perde)", () => {
  sql.split("$$").forEach((parte) => assert.ok(!parte.includes("$")));
  assert.equal((sql.split("$$").length - 1) % 2, 0);
});

test("o painel avisa quando o retrato para", () => {
  const retrato = Function("esc", "dataBR", `${recorta("function retratoParado(", "\n  }")}; return retratoParado;`)((x) => x, (d) => d);
  const em = (t) => Date.parse(t);
  assert.equal(retrato({ metrics_ultimo: "2026-12-21" }, em("2026-12-21T20:00:00-03:00")), "");
  assert.equal(retrato({ metrics_ultimo: "2026-12-20" }, em("2026-12-21T11:00:00-03:00")), "", "a tarefa ainda tenta ao meio-dia");
  assert.match(retrato({ metrics_ultimo: "2026-12-16" }, em("2026-12-21T11:00:00-03:00")), /parou em 2026-12-16/);
  assert.equal(retrato(null), "");
  assert.equal(retrato({ metrics_ultimo: null }), "", "banco sem a coluna");
  assert.ok(admin.includes("+ retratoParado(saude);"));
});

test("trocar o #aba no endereço troca a aba; âncora que não é aba não faz nada", () => {
  const monta = Function("TAB_GROUP", "location", `${recorta("const abaDoEndereco = ", "\n  };")} return abaDoEndereco;`);
  const local = { hash: "" }, aba = monta({ geral: "visao", robos: "tecnico" }, local);
  for (const [hash, espera] of [["#robos", "robos"], ["", null], ["#nada", null], ["#constructor", null]]) { local.hash = hash; assert.equal(aba(), espera, hash); }
  assert.ok(admin.includes('window.addEventListener("hashchange", () => { const t = abaDoEndereco(); if (t && t !== state.tab) go(t); });'));
});

// O retrato diário do /admin (migração 20261222a + admin.js): a série parou em
// 16/12/2026 e só foi vista dia 21. A conta foi ensaiada no PGlite (README das
// migrações); aqui se trava o que fazia a falha passar batida.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { painel } from "./lib/admin-sandbox.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (...p) => readFileSync(join(raiz, ...p), "utf8").replace(/\r\n/g, "\n");
const bruta = ler("supabase", "migrations", "20261222a_retrato_diario.sql");
const sql = bruta.replace(/--[^\n]*/g, "");
const funcao = (txt, nome) => { const i = txt.indexOf(`create or replace function public.${nome}(`); assert.ok(i >= 0, nome); return txt.slice(i, txt.indexOf("end $$;", i)); };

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
  const { atencao } = painel();
  const avisos = (metrics_ultimo, t) => Array.from(atencao({ foto: { medicao: { paradas: [], metrics_ultimo, ultimo_evento: t } }, agora: Date.parse(t) }).itens, (i) => [i.texto, i.aba]);
  assert.deepEqual(avisos("2026-12-21", "2026-12-21T20:00:00-03:00"), []);
  assert.deepEqual(avisos("2026-12-20", "2026-12-21T11:00:00-03:00"), [], "a tarefa ainda tenta ao meio-dia");
  assert.deepEqual(avisos("2026-12-16", "2026-12-21T11:00:00-03:00"), [["O retrato diário parou em 16/12", "crescimento"]]);
  assert.deepEqual(avisos(null, "2026-12-21T11:00:00-03:00"), [], "banco sem a coluna");
});

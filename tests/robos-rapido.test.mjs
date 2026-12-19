// A aba Robôs sem reler o `events` inteiro (migração 20261218a): em
// 17/12/2026 a de 30 dias levou 32 s pra abrir com o banco frio, porque a
// admin_robos e a admin_dashboard recontavam ~200 mil páginas de robô a cada
// abertura. Dia fechado passa a ser contado uma vez e guardado (`robos_dia`).
//
// Ensaiado no PGlite com 378 mil eventos (ver o README das migrações): as
// duas RPCs devolvem o mesmo de antes em 1, 7, 30, 90 e 365 dias. O que se
// trava aqui, já que o arquivo roda direto no banco:
//   - a regra do tipo é a da 20261217a, letra por letra;
//   - hoje nunca sai do resumo, e dia que falta é lido ao vivo (a rotina da
//     madrugada que não rodou deixa lento, não errado);
//   - a events_rollup é a da 20260928a mais a chamada do robô, protegida;
//   - a admin_dashboard é a da 20260914a com SÓ as páginas de robô trocadas.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, "supabase", "migrations", f), "utf8").replace(/\r\n/g, "\n");
const semNota = (txt) => txt.replace(/--[^\n]*/g, "");
const sql = semNota(ler("20261218a_robos_rapido.sql"));
const motivo = semNota(ler("20261217a_robo_motivo.sql"));
const v21 = semNota(ler("20260928a_analytics_2_1.sql"));
const painel = semNota(ler("20260914a_admin_dashboard.sql"));
const admin = readFileSync(join(raiz, "src", "admin.js"), "utf8").replace(/\r\n/g, "\n");

// Da assinatura até o `$$;` que fecha o corpo (sql ou plpgsql).
const corpo = (txt, nome) => {
  const i = txt.indexOf(`create or replace function public.${nome}(`);
  assert.ok(i >= 0, `não achei a função ${nome}`);
  const abre = txt.indexOf("$$", i);
  return txt.slice(i, txt.indexOf("$$;", abre + 2) + 3);
};
const linhas = (txt) => txt.split("\n").map((l) => l.trim()).filter(Boolean);
const junto = (txt) => txt.replace(/\s+/g, " ");

test("a regra do tipo é a da 20261217a, sem mudar uma letra", () => {
  const regra = (txt) => junto(/(case\s+when pv\.p->>'bt' in[\s\S]*?else 'declarado'\s+end as tipo)/.exec(txt)[1]);
  assert.equal(regra(corpo(sql, "_robos_do_dia")), regra(corpo(motivo, "admin_robos")));
  // E mora num lugar só: quem guarda e quem lê ao vivo usam a mesma conta.
  assert.equal(sql.split("_raspador_sg_cn(").length, 2, "a regra do raspador apareceu em mais de um lugar");
  assert.match(corpo(sql, "robos_rollup"), /from _robos_do_dia\(p_dia\) x/);
  assert.match(corpo(sql, "_robos_dias"), /cross join lateral _robos_do_dia\(f\.dia\) x/);
});

test("o dia é o de Brasília, pelo mesmo corte da events_rollup", () => {
  const f = junto(corpo(sql, "_robos_do_dia"));
  assert.ok(f.includes("e.ts >= p_dia::timestamp at time zone 'America/Sao_Paulo' and e.ts < (p_dia + 1)::timestamp at time zone 'America/Sao_Paulo'"));
});

test("hoje nunca sai do resumo, e o dia que falta é lido ao vivo", () => {
  const f = junto(corpo(sql, "_robos_dias"));
  assert.match(f, /r\.day < \(select h\.dia from hoje h\)/, "a linha de hoje, se existir, não vale");
  assert.match(f, /faltam as materialized \(/, "a lista do que falta fica pronta antes da conta ao vivo");
  assert.match(f, /where g\.i::date not in \(select p\.day from prontos p\)/);
  const g = junto(corpo(sql, "robos_rollup"));
  assert.match(g, /if p_dia >= \(now\(\) at time zone 'America\/Sao_Paulo'\)::date or p_dia < coalesce\(\(select \(min\(ts\)/,
    "não guarda hoje (não fechou) nem dia de antes do 1º evento (zeraria o que já foi limpo do events)");
  assert.match(g, /on conflict \(day\) do update set/, "refazer o dia corrige a linha");
});

test("a events_rollup é a da 20260928a, mais a chamada do robô protegida", () => {
  const novo = linhas(corpo(sql, "events_rollup")), velho = linhas(corpo(v21, "events_rollup"));
  assert.deepEqual(velho.filter((l) => !novo.includes(l)), [], "linha da events_rollup sumiu");
  assert.deepEqual(novo.filter((l) => !velho.includes(l)), [
    "perform robos_rollup(p_day);", "exception when others then",
    "raise warning 'robos_rollup(%): %', p_day, sqlerrm;", "end;"
  ], "linha nova inesperada na events_rollup");
});

test("a admin_dashboard é a da 20260914a, e só as páginas de robô mudam de fonte", () => {
  const novo = linhas(corpo(sql, "admin_dashboard")), velho = linhas(corpo(painel, "admin_dashboard"));
  assert.deepEqual(velho.filter((l) => !novo.includes(l)), [
    "returns jsonb language plpgsql stable security definer set search_path = public as $$",
    "pvb as (",
    "select ts, path from events where name = 'pageview' and bot and ts >= ini",
    "where t.v ~ '^[0-9]+(\\.[0-9]+)?$')",
    "'pageviews_bot', (select count(*) from pvb),",
    "(select count(*) from pvb where pvb.ts >= g.day and pvb.ts < g.day + interval '1 day') as bots,",
    "select path, count(*)::int as views",
    "from pvb group by path order by views desc limit 10) x)"
  ], "saiu linha que não é a dos robôs");
  assert.deepEqual(novo.filter((l) => !velho.includes(l)), [
    "returns jsonb language plpgsql stable security definer",
    "set search_path = public set statement_timeout = '30s' as $$",
    "pvb as materialized (",
    "select x.dia, x.pageviews, x.dados",
    "from _robos_dias((ini at time zone 'America/Sao_Paulo')::date, (hoje at time zone 'America/Sao_Paulo')::date) x",
    "where t.v ~ '^[0-9]+(\\.[0-9]+)?\\Z')",
    "'pageviews_bot', (select coalesce(sum(pvb.pageviews), 0) from pvb),",
    "(select coalesce(sum(pvb.pageviews), 0) from pvb where pvb.dia = (g.day at time zone 'America/Sao_Paulo')::date) as bots,",
    "select nullif(t.key, '') as path, sum(t.value::int)::int as views",
    "from pvb cross join lateral jsonb_each_text(pvb.dados->'paginas') t",
    "group by 1 order by views desc limit 10) x)"
  ], "linha nova inesperada na admin_dashboard");
});

test("admin_robos: só admin, 30 s, as mesmas chaves, e nenhuma leitura direta do events", () => {
  const f = corpo(sql, "admin_robos"), v = corpo(motivo, "admin_robos");
  assert.match(f, /stable\s+security\s+definer\s+set\s+search_path\s*=\s*public\s+set\s+statement_timeout\s*=\s*'30s'/i);
  assert.match(f, /begin\s+if\s+not\s+_is_admin\(\)\s+then\s+return\s+null;\s+end\s+if;/i);
  assert.doesNotMatch(f, /\bevents\b/, "reler o events aqui é o que deixava a aba lenta");
  const chaves = (txt) => [...txt.matchAll(/^    '([a-z_]+)',/gm)].map((m) => m[1]);
  assert.ok(chaves(v).length >= 10);
  assert.deepEqual(chaves(f), chaves(v), "o painel lê estas chaves");
});

test("tudo trancado: a tabela sem leitura, os ajudantes sem execute, as duas RPCs só pra quem logou", () => {
  assert.match(sql, /alter table public\.robos_dia enable row level security;\s+revoke all on public\.robos_dia from public, anon, authenticated;/);
  for (const f of ["_robos_do_dia(date)", "robos_rollup(date)", "events_rollup(date)", "_robos_dias(date, date)"])
    assert.ok(sql.includes(`revoke all on function public.${f} from public, anon, authenticated;`), "falta trancar " + f);
  for (const f of ["admin_robos(int)", "admin_dashboard(int)"]) {
    assert.ok(sql.includes(`revoke all on function public.${f} from public, anon;`), "falta tirar do anon: " + f);
    assert.ok(sql.includes(`grant execute on function public.${f} to authenticated;`), "create or replace sem grant: " + f);
  }
});

test("a migração não mexe em evento nenhum, e nenhum cifrão solto", () => {
  assert.doesNotMatch(sql, /\b(update\s+(public\.)?events|delete\s+from\s+(public\.)?events\b(?!_)|truncate|drop\s+table)\b/i);
  for (const l of sql.split("\n")) {
    if (l.includes("$")) assert.match(l, /\$\$/, "cifrão solto: " + l.trim());
  }
});

test("o painel diz que o navegador-robô conta uma vez por DIA", () => {
  assert.match(admin, /kpi\("Navegadores-robô"[^\n]*nota: "cada um conta uma vez por dia"/);
});

test("a 20261218a entra nas pendentes do README, e o BACKEND documenta a tabela", () => {
  const readme = ler("README.md");
  const pend = readme.slice(readme.indexOf("## Pendentes de aplicar"), readme.indexOf("### Já aplicadas"));
  assert.match(pend, /\n- `20261218a` — \/admin: robô sai de um \*\*resumo por dia\*\*/);
  assert.match(pend, /`20261218a`[\s\S]*\*\*Conferir depois de aplicar:\*\*[\s\S]*`20261217a`/);
  assert.match(readFileSync(join(raiz, "docs", "BACKEND.md"), "utf8"), /\| `robos_dia` \| PK `day`;/);
});

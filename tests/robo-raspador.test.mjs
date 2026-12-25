// Raspador de Singapura/China (migração 20261216a): o events_guard passa a
// marcar como robô o navegador automático que, de 13/12/2026 em diante,
// abriu dezenas de milhares de páginas de carta vindo de data centers de
// Singapura e da China (cabeçalho do .sql: a evidência), e a correção marca
// pra trás o que ele já tinha gravado desde 01/12.
//
// O comportamento foi ensaiado no PGlite com o guard e o events_rollup reais
// (ver o README das migrações). O que se trava aqui é o que não pode mudar sem
// ninguém ver, já que o arquivo roda direto no banco de produção:
//   - o guard novo é a 20261110a + uma regra: nenhum evento some da whitelist
//     e o país do pageview segue saindo do cf-ipcountry;
//   - a regra pede os cinco sinais juntos (país, chinês, computador, sem
//     origem, sem conta) — qualquer um a menos e gente de verdade cairia;
//   - nada é APAGADO do `events`, só reclassificado, desde 01/12, e dá pra
//     desfazer pela lista trancada;
//   - quem fez qualquer ação de produto nunca entra na correção.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { categorias } from "./lib/admin-sandbox.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, "supabase", "migrations", f), "utf8").replace(/\r\n/g, "\n");
const bruto = ler("20261216a_robo_raspador_sg_cn.sql");
// O cabeçalho cita a receita de desfazer (com update e truncate): as
// garantias valem pro SQL que RODA, então os comentários saem antes.
const sql = bruto.replace(/--[^\n]*/g, "");
const geo = ler("20261110a_admin_geo.sql").replace(/--[^\n]*/g, "");

const corpo = (txt, nome) => {
  const m = new RegExp("create or replace function public\\." + nome + "\\([\\s\\S]*?end \\$\\$;", "i").exec(txt);
  assert.ok(m, `não achei a função ${nome}`);
  return m[0];
};
const linhas = (txt) => txt.split("\n").map((l) => l.trim()).filter(Boolean);

test("o guard novo é o da 20261110a com uma regra a mais, e nada sai", () => {
  const novo = linhas(corpo(sql, "events_guard"));
  const velho = linhas(corpo(geo, "events_guard"));
  const sobra = velho.filter((l) => !novo.includes(l));
  assert.deepEqual(sobra, [], "linha do guard da 20261110a sumiu: " + sobra.join(" | "));
  const extra = novo.filter((l) => !velho.includes(l));
  // O que entra: a chamada da regra (e seus argumentos) e o país lido uma vez
  // no começo — nenhuma outra mudança.
  for (const l of extra) {
    assert.match(l, /_raspador_sg_cn|^co,$|accept-language|mobile\|android|props->>'r'|new\.uid is not null\)$/,
      "linha nova inesperada no guard: " + l);
  }
  assert.match(corpo(sql, "events_guard"), /co\s*:=\s*upper\(coalesce\(h->>'cf-ipcountry',\s*''\)\);[\s\S]*new\.bot\s*:=/i,
    "o país tem de ser lido ANTES do new.bot (a regra usa)");
});

test("a regra pede os cinco sinais juntos", () => {
  const r = /create or replace function public\._raspador_sg_cn\([\s\S]*?\$\$;/i.exec(sql);
  assert.ok(r, "sumiu a função da regra");
  const f = r[0];
  assert.match(f, /upper\(trim\(p_co\)\)\s+in\s+\('CN',\s*'SG'\)/i, "país: só CN e SG");
  assert.match(f, /lower\(left\(trim\(p_lingua\),\s*2\)\)\s*=\s*'zh'/i, "idioma: chinês");
  assert.match(f, /and\s+coalesce\(p_computador,\s*false\)/i, "aparelho: computador");
  assert.match(f, /and\s+coalesce\(p_origem,\s*''\)\s*=\s*''/i, "sem site de origem");
  assert.match(f, /and\s+not\s+coalesce\(p_logado,\s*false\)/i, "sem conta");
  assert.doesNotMatch(f.slice(f.indexOf("$$")), /\bor\b/i, "a regra é um E de ponta a ponta: um 'or' abriria pra gente");
  assert.match(f, /immutable/i);
});

test("nada é apagado do events: a correção só reclassifica, e só desde 01/12", () => {
  assert.doesNotMatch(sql, /\bdelete\s+from\s+(public\.)?events\b/i, "delete no events");
  assert.doesNotMatch(sql, /\btruncate\b/i, "truncate fora da receita de desfazer");
  assert.doesNotMatch(sql, /\bdrop\s+table\s+(if\s+exists\s+)?(public\.)?events\b/i);
  const updates = [...sql.matchAll(/update\s+public\.events\b[\s\S]*?;/gi)].map((m) => m[0]);
  assert.equal(updates.length, 1, "esperava um único update no events");
  assert.match(updates[0], /set\s+bot\s*=\s*true/i, "o update só pode ligar o flag de robô");
  assert.match(updates[0], /not\s+e\.bot/i, "o update tem de pular o que já era robô");
  assert.match(updates[0], /e\.ts\s*>=\s*desde/i, "o update tem de começar no corte");
  assert.match(sql, /desde\s+timestamptz\s*:=\s*date\s+'2026-12-01'::timestamp\s+at\s+time\s+zone\s+'America\/Sao_Paulo'/i);
  assert.match(sql, /p_desde\s+date\s+default\s+date\s+'2026-12-01'/i, "a régua tem de olhar só desde 01/12");
});

test("quem fez qualquer ação de produto fica fora da correção", () => {
  assert.match(sql, /agiu\s+as\s*\([\s\S]*?e\.name\s+not\s+in\s*\(\s*'pageview',\s*'jserror',\s*'page_time',\s*'onboard_state',\s*'exp_view',\s*'ad_view'\s*\)/i);
  assert.match(sql, /not\s+exists\s*\(\s*select\s+1\s+from\s+agiu/i);
  // Todas as páginas do navegador batem na regra, não só uma.
  assert.match(sql, /bool_and\(coalesce\(pv\.bate,\s*false\)\)\s+as\s+todas/i);
  assert.match(sql, /where\s+a\.todas/i);
});

test("reaplicar vê o mesmo mundo e a lista nasce trancada", () => {
  assert.match(sql, /not\s+e\.bot\s+or\s+e\.anon\s+in\s*\(\s*select\s+r\.anon\s+from\s+robos_raspador\s+r\s*\)/i,
    "sem contar o que já foi marcado, a prévia some depois de aplicar");
  assert.match(sql, /on\s+conflict\s+\(anon\)\s+do\s+nothing/i);
  assert.match(sql, /alter\s+table\s+public\.robos_raspador\s+enable\s+row\s+level\s+security/i);
  assert.match(sql, /revoke\s+all\s+on\s+public\.robos_raspador\s+from\s+public,\s*anon,\s*authenticated/i);
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\._raspador_sg_cn\(text,\s*text,\s*boolean,\s*text,\s*boolean\)\s+from\s+public,\s*anon,\s*authenticated/i);
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\._raspador_sg_cn_candidatos\(date\)\s+from\s+public,\s*anon,\s*authenticated/i);
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\.events_guard\(\)\s+from\s+public,\s*anon,\s*authenticated/i);
  assert.doesNotMatch(sql, /grant\s+/i, "nenhum grant: ninguém lê a lista pela API");
});

test("a migração entra na lista de pendentes do README", () => {
  const readme = readFileSync(join(raiz, "supabase", "migrations", "README.md"), "utf8").replace(/\r\n/g, "\n");
  const pend = readme.slice(readme.indexOf("## Pendentes de aplicar"), readme.indexOf("### Já aplicadas"));
  assert.match(pend, /\n- `20261216a` — o \*\*raspador de Singapura\/China\*\*/);
  assert.match(pend, /Conferir depois de aplicar:\*\*[\s\S]*robos_raspador/);
});

test("refaz a série só com as funções que existem, e o desfazer está escrito", () => {
  assert.match(sql, /to_regprocedure\('public\.metrics_snapshot\(date\)'\)\s+is\s+not\s+null/i);
  assert.match(sql, /to_regprocedure\('public\.events_rollup\(date\)'\)\s+is\s+not\s+null/i);
  assert.match(bruto, /DESFAZER[\s\S]*set bot = false from public\.robos_raspador/i, "a receita de desfazer sumiu do cabeçalho");
  // Nenhum cifrão solto em corpo de função (o SQL Editor se perde).
  for (const l of sql.split("\n")) {
    if (l.includes("$")) assert.match(l, /\$\$/, "cifrão solto: " + l.trim());
  }
});

// ── 20261216b: a aba Técnico › Robôs (admin_robos) ─────────────────────────
// Ensaiada no PGlite junto da 20261216a: null pra quem não é admin, série com
// todos os dias do período somando o total, os três tipos, o período anterior.
const robosBruto = ler("20261216b_admin_robos.sql");
const robosSql = robosBruto.replace(/--[^\n]*/g, "");
const admin = readFileSync(join(raiz, "src", "admin.js"), "utf8").replace(/\r\n/g, "\n");

test("admin_robos: só admin, só leitura, 30 s e o execute fechado pro anon", () => {
  const f = corpo(robosSql, "admin_robos");
  assert.match(f, /^create or replace function public\.admin_robos\(days int default 30\)/i);
  assert.match(f, /stable\s+security\s+definer\s+set\s+search_path\s*=\s*public\s+set\s+statement_timeout\s*=\s*'30s'/i);
  assert.match(f, /begin\s+if\s+not\s+_is_admin\(\)\s+then\s+return\s+null;\s+end\s+if;/i, "a checagem de admin vem antes de tudo");
  assert.doesNotMatch(robosSql, /\b(insert\s+into|update\s+public|delete\s+from|truncate|drop\s+table|alter\s+table)\b/i, "a RPC do painel só lê");
  assert.match(robosSql, /revoke\s+all\s+on\s+function\s+public\.admin_robos\(int\)\s+from\s+public,\s*anon;/i);
  assert.match(robosSql, /grant\s+execute\s+on\s+function\s+public\.admin_robos\(int\)\s+to\s+authenticated;/i);
  for (const l of robosSql.split("\n")) {
    if (l.includes("$")) assert.match(l, /\$\$/, "cifrão solto: " + l.trim());
  }
});

test("admin_robos: o tipo usa a MESMA regra do guard, e o painel conhece os três", () => {
  const f = corpo(robosSql, "admin_robos");
  assert.match(f, /pv\.anon\s+in\s+\(select\s+r\.anon\s+from\s+robos_raspador\s+r\)/i, "o que a correção marcou conta como raspador");
  assert.match(f, /_raspador_sg_cn\(pv\.p->>'co',\s*pv\.p->>'l',\s*pv\.p->>'d'\s*=\s*'d',\s*pv\.p->>'r',\s*pv\.uid\s+is\s+not\s+null\)/i);
  assert.match(f, /when\s+pv\.p->>'wd'\s*=\s*'1'\s+then\s+'webdriver'/i);
  assert.match(f, /where\s+pv\.bot\b/i, "só o que já é robô entra na conta");
  const tiposSql = [...f.matchAll(/then\s+'([a-z]+)'|else\s+'([a-z]+)'/gi)].map((m) => m[1] || m[2]).sort();
  const bloco = /const TIPO_ROBO = \{([\s\S]*?)\n  \};/.exec(admin);
  assert.ok(bloco, "sumiu o TIPO_ROBO do admin.js");
  const tiposJs = [...bloco[1].matchAll(/^\s+([a-z]+):\s*\[/gm)].map((m) => m[1]).sort();
  assert.deepEqual(tiposJs, tiposSql, "tipo que a RPC devolve e o painel não desenha (ou o contrário)");
  // E a série traz uma coluna por tipo: o gráfico empilha pelas chaves.
  for (const t of tiposSql) assert.match(f, new RegExp(`'${t}',\\s*coalesce\\(s\\.${t},\\s*0\\)`), `série sem a coluna ${t}`);
});

test("a tela Robôs está na Saúde técnica, abre pela admin_robos, e cai no resumo antigo sem a migração", () => {
  assert.ok(categorias().find((c) => c[0] === "saude")[2].includes("robos"));
  // O dashboard saiu da espera em 21/12 (27 s a frio): é só o plano B.
  assert.match(admin, /\n    robos: \["robos"\]\n/, "NEEDS da aba");
  assert.match(admin, /const RESERVA = \{ robos: "dash" \};/, "sem a admin_robos, o resumo antigo ainda tem de onde sair");
  assert.match(admin, /robos: "admin_robos"/, "RPC");
  const opcionais = /const OPCIONAIS = \{([\s\S]*?)\n  \};/.exec(admin)[1];
  assert.match(opcionais, /\n    robos: \["robos"\],?\n/, "a admin_robos é opcional: sem ela a aba não quebra");
  assert.match(admin, /robos: "20261216a_robo_raspador_sg_cn\.sql e depois 20261216b_admin_robos\.sql"/, "MIGRACAO aponta os arquivos");
  assert.match(admin, /robos: \(x\) => tabRobos\(x\.dash, x\.robos\)/);
  assert.match(admin, /if \(rb === undefined\) return `[^`]*20261216b_admin_robos\.sql[^`]*\$\{robosAntigo\(d\)\}`;/, "sem a migração: aviso + o resumo antigo");
  // O Resumo leva pra aba (uma linha, não um 13º cartão) e a Qualidade também.
  assert.match(admin, /\$\{linhaRobos\(o\)\}/);
  assert.equal((admin.match(/data-tab="robos"/g) || []).length, 2, "atalho no Resumo e na Qualidade");
});

test("a 20261216b entra nas pendentes do README, depois da 20261216a", () => {
  const readme = readFileSync(join(raiz, "supabase", "migrations", "README.md"), "utf8").replace(/\r\n/g, "\n");
  const pend = readme.slice(readme.indexOf("## Pendentes de aplicar"), readme.indexOf("### Já aplicadas"));
  assert.match(pend, /\n- `20261216b` — \/admin: aba \*\*Técnico › Robôs\*\*/);
  assert.match(pend, /`20261216b`[\s\S]*depois da `20261216a`/);
});

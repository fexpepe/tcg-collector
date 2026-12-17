// O motivo de cada robô (migração 20261217a): o events_guard grava em
// props.bt POR QUE o evento virou robô, e a aba Técnico › Robôs lê isso em
// vez de recalcular. Em 16/12/2026 os "Automatizados" do painel eram quase
// todos a busca do ChatGPT (OAI-SearchBot): diz quem é no user-agent, mas
// abre as cartas com o webdriver ligado, e a leitura testava o webdriver
// antes porque o user-agent nunca foi gravado.
//
// Ensaiado no PGlite por cima da 20261216a + 20261216b (ver o README das
// migrações). O que se trava aqui, já que o arquivo roda direto no banco:
//   - o guard é o da 20261216a com UMA troca: os testes de user-agent e de
//     webdriver em variáveis, com as MESMAS expressões — nenhum evento muda
//     de gente pra robô nem o contrário;
//   - o user-agent manda no motivo, depois o webdriver, depois a regra do
//     raspador; o bt do cliente nunca passa, e gente nunca leva bt;
//   - a admin_robos usa o bt e, sem ele, a regra da 20261216b, e diz quantas
//     páginas ainda são da regra antiga.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, "supabase", "migrations", f), "utf8").replace(/\r\n/g, "\n");
const sql = ler("20261217a_robo_motivo.sql").replace(/--[^\n]*/g, "");
const anterior = ler("20261216a_robo_raspador_sg_cn.sql").replace(/--[^\n]*/g, "");
const abaAnterior = ler("20261216b_admin_robos.sql").replace(/--[^\n]*/g, "");
const admin = readFileSync(join(raiz, "src", "admin.js"), "utf8").replace(/\r\n/g, "\n");

const corpo = (txt, nome) => {
  const m = new RegExp("create or replace function public\\." + nome + "\\([\\s\\S]*?end \\$\\$;", "i").exec(txt);
  assert.ok(m, `não achei a função ${nome}`);
  return m[0];
};
const linhas = (txt) => txt.split("\n").map((l) => l.trim()).filter(Boolean);

test("o guard é o da 20261216a: só o webdriver vira variável, e o resto fica", () => {
  const novo = linhas(corpo(sql, "events_guard"));
  const velho = linhas(corpo(anterior, "events_guard"));
  const sobra = velho.filter((l) => !novo.includes(l));
  assert.deepEqual(sobra, ["or coalesce(new.props->>'wd', '') = '1'"],
    "linha do guard da 20261216a sumiu: " + sobra.join(" | "));
  const extra = novo.filter((l) => !velho.includes(l));
  const esperadas = [
    "por_ua boolean;", "por_wd boolean;", "por_ua := (", ");",
    "por_wd := coalesce(new.props->>'wd', '') = '1';", "por_ua", "or por_wd",
    "if new.props is null or jsonb_typeof(new.props) = 'object' then", "if new.bot then",
    "new.props := (coalesce(new.props, '{}'::jsonb) - 'bt') || jsonb_build_object('bt',",
    "case when por_ua then 'declarado' when por_wd then 'webdriver' else 'raspador' end);",
    "elsif new.props ? 'bt' then", "new.props := new.props - 'bt';", "end if;"
  ];
  for (const l of extra) assert.ok(esperadas.includes(l), "linha nova inesperada no guard: " + l);
});

test("o new.bot é o mesmo: user-agent e webdriver nas variáveis, o raspador como antes", () => {
  const f = corpo(sql, "events_guard");
  const v = corpo(anterior, "events_guard");
  // As expressões de user-agent saem da 16a SEM mudar um caractere.
  const ua = (txt) => /new\.bot\s*:=\s*\(\s*(ua = ''[\s\S]*?site24x7\)')/.exec(txt) || /por_ua\s*:=\s*\(\s*(ua = ''[\s\S]*?site24x7\)')/.exec(txt);
  assert.equal(ua(f)[1], ua(v)[1], "o teste de user-agent mudou");
  assert.match(f, /por_ua\s*:=\s*\([\s\S]*?\);\s*por_wd\s*:=\s*coalesce\(new\.props->>'wd',\s*''\)\s*=\s*'1';\s*new\.bot\s*:=\s*\(\s*por_ua\s+or\s+por_wd\s+or\s+_raspador_sg_cn\(/,
    "new.bot = user-agent OU webdriver OU a regra do raspador");
  assert.match(f, /co\s*:=\s*upper\(coalesce\(h->>'cf-ipcountry',\s*''\)\);[\s\S]*por_ua\s*:=/i, "o país segue lido antes");
});

test("o motivo: user-agent primeiro, nunca o do cliente, e só em props nulo ou objeto", () => {
  const f = corpo(sql, "events_guard");
  assert.match(f, /case when por_ua then 'declarado' when por_wd then 'webdriver' else 'raspador' end/,
    "quem diz que é robô no user-agent se identifica, mesmo com webdriver");
  // O bt sai antes de entrar (robô) e sai de gente.
  assert.match(f, /if new\.bot then\s+new\.props := \(coalesce\(new\.props, '\{\}'::jsonb\) - 'bt'\) \|\|/);
  assert.match(f, /elsif new\.props \? 'bt' then\s+new\.props := new\.props - 'bt';/);
  assert.match(f, /if new\.props is null or jsonb_typeof\(new\.props\) = 'object' then\s+if new\.bot then/,
    "tirar chave de jsonb que é lista dá erro: só props nulo ou objeto");
  // O bloco do motivo vem depois do new.bot e antes do país (que preserva o bt).
  const iBot = f.indexOf("new.bot := ("), iBt = f.indexOf("jsonb_build_object('bt'"), iCo = f.indexOf("jsonb_build_object('co'");
  assert.ok(iBot < iBt && iBt < iCo, "ordem: new.bot, depois o motivo, depois o país");
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\.events_guard\(\)\s+from\s+public,\s*anon,\s*authenticated/i);
});

test("a migração só redefine funções: nada de update, delete ou tabela nova", () => {
  assert.doesNotMatch(sql, /\b(update\s+public\.|delete\s+from|truncate|drop\s+table|alter\s+table|create\s+table|insert\s+into)\b/i);
  for (const l of sql.split("\n")) {
    if (l.includes("$")) assert.match(l, /\$\$/, "cifrão solto: " + l.trim());
  }
});

test("admin_robos: o bt manda, sem ele a regra da 20261216b, e diz quantas são antigas", () => {
  const f = corpo(sql, "admin_robos");
  const v = corpo(abaAnterior, "admin_robos");
  assert.match(f, /^create or replace function public\.admin_robos\(days int default 30\)/i);
  assert.match(f, /stable\s+security\s+definer\s+set\s+search_path\s*=\s*public\s+set\s+statement_timeout\s*=\s*'30s'/i);
  assert.match(f, /begin\s+if\s+not\s+_is_admin\(\)\s+then\s+return\s+null;\s+end\s+if;/i);
  assert.match(f, /case\s+when\s+pv\.p->>'bt'\s+in\s+\('declarado',\s*'webdriver',\s*'raspador'\)\s+then\s+pv\.p->>'bt'\s+when\s+pv\.anon\s+in/i,
    "o bt é o primeiro caso do tipo");
  // O resto do case é o da 20261216b, igual.
  const regraVelha = (txt) => /(when\s+pv\.anon\s+in[\s\S]*?else\s+'declarado'\s+end\s+as\s+tipo)/i.exec(txt)[1].replace(/\s+/g, " ");
  assert.equal(regraVelha(f), regraVelha(v), "a regra de antes mudou");
  assert.match(f, /coalesce\(pv\.p->>'bt'\s+in\s+\('declarado',\s*'webdriver',\s*'raspador'\),\s*false\)\s+as\s+com_motivo/i);
  assert.match(f, /'sem_motivo',\s*\(select\s+count\(\*\)\s+from\s+atual\s+a\s+where\s+not\s+a\.com_motivo\)/i);
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\.admin_robos\(int\)\s+from\s+public,\s*anon;/i);
  assert.match(sql, /grant\s+execute\s+on\s+function\s+public\.admin_robos\(int\)\s+to\s+authenticated;/i);
});

test("os tipos do guard, da admin_robos e do painel são os mesmos três", () => {
  const guard = [...corpo(sql, "events_guard").matchAll(/then '([a-z]+)'|else '([a-z]+)' end\)/g)].map((m) => m[1] || m[2]).sort();
  const lista = /pv\.p->>'bt'\s+in\s+\(([^)]*)\)\s+then/i.exec(corpo(sql, "admin_robos"))[1].match(/[a-z]+/g).sort();
  const bloco = /const TIPO_ROBO = \{([\s\S]*?)\n  \};/.exec(admin);
  const js = [...bloco[1].matchAll(/^\s+([a-z]+):\s*\[/gm)].map((m) => m[1]).sort();
  assert.deepEqual(guard, js, "o guard grava um tipo que o painel não desenha (ou o contrário)");
  assert.deepEqual(lista, js, "a admin_robos aceita um bt que o painel não conhece (ou o contrário)");
});

test("o painel avisa das páginas sem motivo, e some quando não há", () => {
  const f = /function notaMotivo\(rb\) \{([\s\S]*?)\n  \}/.exec(admin);
  assert.ok(f, "sumiu o notaMotivo do admin.js");
  assert.match(f[1], /if \(sem === undefined\) return "[^"]*20261217a_robo_motivo\.sql/, "sem a migração: diz qual aplicar");
  assert.match(f[1], /if \(!\(Number\(sem\) > 0\)\) return "";/, "sem página antiga: nada");
  assert.match(admin, /join\("\. "\) \+ "\." \+ notaMotivo\(rb\)\)/, "a nota vai no Que tipo de robô");
});

test("a 20261217a entra nas pendentes do README, e a 16a e a 16b ficam marcadas como aplicadas", () => {
  const readme = readFileSync(join(raiz, "supabase", "migrations", "README.md"), "utf8").replace(/\r\n/g, "\n");
  const pend = readme.slice(readme.indexOf("## Pendentes de aplicar"), readme.indexOf("### Já aplicadas"));
  assert.match(pend, /\n- `20261217a` — robô: o \*\*guard grava o motivo\*\*/);
  assert.match(pend, /`20261217a`[\s\S]*\*\*Conferir depois de aplicar:\*\*[\s\S]*`20261216b`/);
  assert.match(pend, /`20261216b`[\s\S]*\*\*Aplicada em 2026-12-16\*\*[\s\S]*`20261216a`[\s\S]*\*\*Aplicada em 2026-12-16\*\*/);
});

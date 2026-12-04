// Os textos que a borda escreve em português seguem o idioma de quem lê
// (2026-11-22, pacote 2C da revisão de novembro). Estes testes leem a FONTE do
// cliente (o navegador não roda aqui): travam as linhas novas no lugar certo.
// As funções puras da borda têm teste em games-rota.test.mjs e indices.test.mjs.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("título da aba: o cliente troca pelo data-titulo-<idioma> da borda, sem pôr data-i18n no <title>", () => {
  const app = ler("src/app.js");
  const i = app.indexOf("data-titulo-${shared.getLanguage()}");
  assert.ok(i > 0, "a tela de sets (app.js) lê o atributo do idioma");
  assert.match(app.slice(i, i + 200), /document\.title = tituloNoIdioma/);

  const det = ler("src/detail.js");
  const corpo = det.slice(det.indexOf("function acertaTituloDaAba()"));
  const atributo = corpo.indexOf("data-titulo-${shared.getLanguage()}");
  const saida = corpo.indexOf("if (!detailName || rotaDaBorda");
  assert.ok(atributo > 0 && saida > 0, "as duas linhas existem em acertaTituloDaAba");
  assert.ok(atributo < saida, "o atributo é lido ANTES da saída antecipada da página da borda");
  assert.match(corpo.slice(0, saida), /rotaDaBorda/, "só vale pra página montada pra este endereço");

  // O título da borda nunca volta a ter data-i18n (o robô indexaria "Sets - Sleevu").
  const dec = ler("functions/_lib/decora-app.js");
  assert.match(dec, /el\.removeAttribute\("data-i18n"\)/);
  assert.doesNotMatch(dec, /setAttribute\("data-i18n"/);
});

test("home: os números da faixa seguem o separador do idioma, no cliente, e o HTML segue em inglês", () => {
  const home = ler("src/home.js");
  assert.match(home, /querySelectorAll\("\.lp-stat strong"\)/);
  assert.match(home, /toLocaleString\(locale, \{ useGrouping: "always" \}\)/);
  // O número que o robô lê continua no HTML, com a vírgula de milhar do
  // inglês desde o passo 4 da troca de público (2026-12-04; antes, o ponto do
  // português). O admin-charts.test trava o VALOR contra o og-image e o kit;
  // aqui só o formato: travar o valor quebrava o teste a cada recontagem
  // (2026-11-25, 300.000+ → 440.000+).
  const html = ler("index.html");
  assert.match(html, /<strong>\d{1,3}(,\d{3})+\+<\/strong><span data-i18n="home\.lp\.statCards"/);
  assert.match(html, /<strong>\d{1,3}(,\d{3})+\+<\/strong><span data-i18n="home\.lp\.statSets"/);
  // O que o Intl devolve pra esses números nos três idiomas (o "always" segura
  // o separador também nos 4 dígitos, onde o es o tiraria).
  const fmt = (loc, n) => n.toLocaleString(loc, { useGrouping: "always" });
  assert.equal(fmt("en-US", 440000), "440,000");
  assert.equal(fmt("es-ES", 440000), "440.000");
  assert.equal(fmt("pt-BR", 440000), "440.000");
  assert.equal(fmt("en-US", 4200), "4,200");
  assert.equal(fmt("es-ES", 4200), "4.200");
  assert.equal(fmt("pt-BR", 4200), "4.200");
  // Só número puro é reescrito, e o "+" fica onde estava (o "49" não ganha um).
  const re = /^(\d[\d.,]*)(\+?)$/;
  assert.ok(re.test("440,000+") && re.test("4,200+") && re.test("440.000+") && re.test("49"));
  assert.match(home, /\/\^\(\\d\[\\d\.,\]\*\)\(\\\+\?\)\$\//, "o home.js lê o número nos dois formatos");
  assert.ok(!re.test("R$ · $ · €"));
  assert.equal(re.exec("49")[2], "");
});

test("vendas: a data da venda segue o idioma e valor fora do formato ISO sai como veio", () => {
  const fonte = ler("src/sales.js");
  const i = fonte.indexOf("const fmtDate = (s) => {");
  assert.ok(i > 0, "sumiu o fmtDate");
  // Extrai a função e roda com um `shared` de mentira (o idioma muda o formato).
  const corpo = fonte.slice(i, fonte.indexOf("};", i) + 2);
  const monta = (locale) => new Function("shared", `${corpo}; return fmtDate;`)({ getLocale: () => locale });
  assert.match(corpo, /day: "2-digit", month: "2-digit", year: "2-digit"/);
  assert.equal(monta("pt-BR")("2026-03-04"), "04/03/26");
  assert.equal(monta("es-ES")("2026-03-04"), "04/03/26");
  assert.equal(monta("en-US")("2026-03-04"), "03/04/26");
  for (const solto of ["", "04/03/26", "2026-3-4", "2026-13-45", undefined]) {
    assert.equal(monta("en-US")(solto), solto, `${solto} sai como veio`);
  }
});

// 2026-12-04: a cópia genérica do sets.html (a reserva do service worker pra
// um jogo ainda não visitado, e o app nativo) deixava a aba em "Sets - Sleevu".
test("título da aba na cópia genérica do sets.html: o nome do jogo, sem data-i18n", () => {
  const app = ler("src/app.js");
  const i = app.indexOf("document.title = tituloNoIdioma");
  const ramo = app.slice(i, i + 1600);
  assert.match(ramo, /else if \(tituloDaAba && tituloDaAba\.hasAttribute\("data-i18n"\) && \/\^\\\/games\\\/\[a-z0-9-\]\+\$\/\.test\(location\.pathname\)\)/,
    "só na cópia que ainda tem o data-i18n, e só em /games/<jogo>");
  assert.match(ramo, /lineDef && lineDef\.label/, "a linha vintage usa o nome dela");
  assert.match(ramo, /tituloDaAba\.removeAttribute\("data-i18n"\)/, "senão a tradução devolve o genérico");
  assert.match(ramo, /shared\.t\("title\.gameSets", \{ nome \}\)/);
  // O texto, nos três idiomas, no molde do título curto da borda.
  const i18n = ler("src/i18n.js");
  for (const t of ["{nome} — sets e cartas | Sleevu", "{nome} — sets and cards | Sleevu", "{nome} — sets y cartas | Sleevu"]) {
    assert.ok(i18n.includes(`"title.gameSets": "${t}"`), t);
  }
  // A reserva do service worker segue a mesma (é ela que abre offline).
  assert.match(ler("sw.js"), /if \(\/\^\\\/games\\\/\[a-z0-9-\]\+\$\/\.test\(p\)\) return new URL\("sets\.html", self\.location\)\.href;/);
});

test("página de set em inglês: a trilha 'Games' aponta pro /hub, no link visível e no JSON-LD", () => {
  const fonte = ler("scripts/prerender-catalog.mjs");
  // O 1º nível da trilha: /hub em inglês, /games em português (o /games é uma
  // página estática só em português).
  assert.match(fonte, /\{ nome: isEn \? "Games" : "Jogos", url: `\$\{ORIGIN\}\$\{isEn \? "\/hub" : "\/games"\}` \}/);
  // Os dois lugares leem a MESMA lista `trilha`: link visível e BreadcrumbList.
  assert.match(fonte, /itemListElement: trilha\.map\(\(t, i\) => \(\{ "@type": "ListItem", position: i \+ 1, name: t\.nome, item: t\.url \}\)\)/);
  assert.match(fonte, /const trilhaHtml = [^\n]*\$\{trilha\.slice\(0, -1\)\s*\n?\s*\.map\(\(t\) => `<a href="\$\{escapeAttr\(t\.url\.replace\(ORIGIN, ""\)\)\}">/);
  assert.ok(ler("hub.html").length > 0, "o /hub existe (hub.html)");
});

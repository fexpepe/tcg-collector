// A casca do app em inglês na borda (functions/_lib/casca-en.js, 2026-12-03,
// passo 2 da troca de público). Trava:
//   - a tabela que a borda lê (casca-en-textos.js) é a do src/i18n.js: o
//     gerador refeito com os arquivos de hoje dá o mesmo arquivo;
//   - a tabela não tem chave de elemento VAZIO na casca (a troca o encheria) nem
//     do <title> (quem o escreve é a borda);
//   - as trocas (texto, aria-label, placeholder, title e o contador sem chave)
//     com um elemento de mentira, porque o HTMLRewriter não roda em node;
//   - todo botão das cascas com aria-label traduzível e title tem o title
//     traduzível também (o "Grade"/"Lista" ficava em português).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chavesDaCasca, trocasDaCasca, CHAVES_DA_BORDA, TROCAS_SEM_CHAVE } from "../functions/_lib/casca-en.js";
import { TEXTOS_CASCA_EN } from "../functions/_lib/casca-en-textos.js";
import { moduloDasCascas, chavesDasCascas, CASCAS } from "../scripts/gen-casca-en.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (...p) => readFileSync(join(raiz, ...p), "utf8").replace(/\r\n/g, "\n");
const HTMLS = CASCAS.map((f) => ler(f));
const I18N = ler("src", "i18n.js");

test("casca-en-textos.js é exatamente o que o gerador faz com as cascas e o i18n.js", () => {
  assert.equal(ler("functions", "_lib", "casca-en-textos.js"), moduloDasCascas(HTMLS, I18N),
    "a tabela ficou pra trás: rode node scripts/gen-casca-en.mjs");
});

test("as chaves: elemento com texto, aria, placeholder e title entram; vazio e <title> não", () => {
  const html = `<title data-i18n="title.sets">Sets</title>
    <p data-i18n="boot.stuck"></p><a data-i18n="boot.retry">
    </a><span data-i18n="nav.sets">Sets</span>
    <nav data-i18n-aria="aria.pages" aria-label="Páginas"></nav>
    <input data-i18n-placeholder="search.placeholder.sets" placeholder="x">
    <label data-i18n-title="master.toggleDesc" title="y">z</label>`;
  const { chaves, vazias } = chavesDaCasca(html);
  assert.deepEqual(chaves, ["aria.pages", "master.toggleDesc", "nav.sets", "search.placeholder.sets"]);
  assert.deepEqual(vazias, ["boot.retry", "boot.stuck"]);
  assert.throws(() => chavesDasCascas(['<p data-i18n="a"></p>', '<p data-i18n="a">x</p>']), /elemento vazio E com texto/);
});

test("a tabela cobre as cascas e os índices, sem chave vazia nem de título", () => {
  const tabela = Object.keys(TEXTOS_CASCA_EN);
  for (const html of HTMLS) {
    const { chaves, vazias } = chavesDaCasca(html);
    for (const k of chaves) assert.ok(tabela.includes(k), `sem ${k} na tabela`);
    for (const k of vazias) assert.ok(!tabela.includes(k), `${k} é de elemento vazio e não pode ser trocada`);
  }
  for (const k of CHAVES_DA_BORDA) assert.ok(tabela.includes(k), `sem ${k} (texto da borda)`);
  assert.ok(!tabela.some((k) => k.startsWith("title.")), "o <title> é da borda");
  assert.ok(!tabela.some((k) => k.startsWith("boot.")), "o cartão de emergência é do CSS");
  assert.equal(TEXTOS_CASCA_EN["search.title"], "Search:");
});

// Elemento de mentira com a API do HTMLRewriter que as trocas usam.
function el(tag, attrs) {
  const a = new Map(Object.entries(attrs));
  return {
    tagName: tag,
    conteudo: null,
    getAttribute: (k) => (a.has(k) ? a.get(k) : null),
    setAttribute: (k, v) => a.set(k, v),
    attr: (k) => a.get(k),
    setInnerContent(v, op) { assert.ok(!op || op.html === false, "texto, não HTML"); this.conteudo = v; }
  };
}

test("as trocas: texto, aria-label, placeholder, title e o {game}", () => {
  const t = trocasDaCasca({ "nav.sets": "Sets", "mkt.title": "{game} market today", "aria.viewGrid": "Grid", "search.placeholder.sets": "Set name…", "results.count.other": "{n} results" }, "Gundam Carddass");
  const span = el("span", { "data-i18n": "nav.sets" });
  t.texto.element(span);
  assert.equal(span.conteudo, "Sets");
  // Sem a chave na tabela, o elemento fica como está.
  const outro = el("p", { "data-i18n": "chave.que.nao.existe" });
  t.texto.element(outro);
  assert.equal(outro.conteudo, null);
  // O <title> é da borda, e quem já tirou o data-i18n (o h1 do set) também.
  const titulo = el("title", { "data-i18n": "nav.sets" });
  t.texto.element(titulo);
  assert.equal(titulo.conteudo, null);
  const h1 = el("h1", {});
  t.texto.element(h1);
  assert.equal(h1.conteudo, null);
  const mkt = el("section", { "data-i18n-aria": "mkt.title", "aria-label": "Mercado do jogo" });
  t.aria.element(mkt);
  assert.equal(mkt.attr("aria-label"), "Gundam Carddass market today");
  const botao = el("button", { "data-i18n-title": "aria.viewGrid", title: "Grade" });
  t.title.element(botao);
  assert.equal(botao.attr("title"), "Grid");
  const busca = el("input", { "data-i18n-placeholder": "search.placeholder.sets", placeholder: "Nome do set" });
  t.placeholder.element(busca);
  assert.equal(busca.attr("placeholder"), "Set name…");
  // O contador que o cliente escreve: o molde em inglês com o número da casca.
  assert.deepEqual(TROCAS_SEM_CHAVE.map((x) => x.seletor), ["#resultCount"]);
  const contador = el("p", { id: "resultCount" });
  t.semChave[0][1].element(contador);
  assert.equal(contador.conteudo, "0 results");
  // Desde o passo 4 (2026-12-04) a casca já nasce com o contador em inglês, e
  // a troca da borda dá o mesmo texto (fica como rede, se o HTML escorregar).
  assert.match(ler("sets.html"), /<p id="resultCount">0 results<\/p>/, "o molde supõe o 0 da casca");
});

test("botão com aria-label e title traduzíveis: o title também tem chave", () => {
  const raizHtml = readdirSync(raiz).filter((f) => f.endsWith(".html"));
  const faltam = [];
  for (const f of raizHtml) {
    for (const m of ler(f).matchAll(/<button\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/g)) {
      const attrs = m[1];
      if (/\sdata-i18n-aria=/.test(attrs) && /\stitle=/.test(attrs) && !/\sdata-i18n-title=/.test(attrs)) faltam.push(`${f}: ${attrs.trim().slice(0, 90)}`);
    }
  }
  assert.deepEqual(faltam, [], "title sem data-i18n-title fica no idioma do HTML pra todo mundo");
});

test("a borda usa a troca nas telas do jogo, do set e da carta, depois do título", () => {
  const borda = ler("functions", "games", "[[path]].js");
  assert.match(borda, /if \(lang === "en"\) rw = traduzCasca\(rw\.on\("html", atributo\("lang", "en"\)\), TEXTOS_CASCA_EN, jogo\.nome\);/);
  const decora = ler("functions", "_lib", "decora-app.js");
  assert.ok(decora.indexOf("if (emIngles) rw = traduzCasca(") > decora.indexOf('.on("#detailTitle", texto(pecas.h1))'),
    "a troca vem depois do h1 e do <title>, que tiram o data-i18n");
});

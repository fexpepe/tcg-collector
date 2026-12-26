// Páginas estáticas traduzíveis (2026-12-03): a /games, a de artista e a de
// deck saem do prerender no idioma do HTML (pt) e, no navegador, o
// src/estatica-textos.js troca o texto marcado (data-tx*) pro idioma de quem
// lê, que o theme.js decide. O robô continua lendo o idioma do HTML.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import "../src/estatica-textos.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (f) => readFileSync(join(raiz, f), "utf8").replace(/\r\n/g, "\n");
const { TEXTOS, tx, marca, traduz } = globalThis.SleevuEstatica;
const IDIOMAS = ["pt", "en", "es"];

// As tabelas do app (src/i18n*.js), pra conferir as chaves de mesmo nome.
function tabelasDoApp() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  for (const f of ["src/i18n.js", "src/i18n-decks.js"]) vm.runInContext(ler(f), sandbox);
  return sandbox.window.TCG_MESSAGES;
}

test("os três idiomas têm as mesmas chaves", () => {
  const pt = Object.keys(TEXTOS.pt).sort();
  for (const l of IDIOMAS) assert.deepEqual(Object.keys(TEXTOS[l]).sort(), pt, `${l} fora de paridade com pt`);
});

// nav.* e aria.pages têm o mesmo nome lá; deck.zona.X é a decks.zone.X do
// i18n-decks.js (nome diferente por causa da guarda 7 do check.mjs).
const chaveNoApp = (chave) => (chave.startsWith("deck.zona.") ? `decks.zone.${chave.slice(10)}` : chave);

test("o que também existe no i18n do app tem o mesmo texto de lá, nos três idiomas", () => {
  const app = tabelasDoApp();
  let conferidas = 0;
  for (const l of IDIOMAS) {
    for (const [chave, texto] of Object.entries(TEXTOS[l])) {
      if (!/^(nav|aria|deck\.zona)\./.test(chave)) continue;
      const doApp = chaveNoApp(chave);
      assert.ok(app[l][doApp] != null, `${doApp} não existe no i18n do app (${l})`);
      assert.equal(texto, app[l][doApp], `${chave} (${l}) diverge de ${doApp} no i18n do app`);
      conferidas++;
    }
  }
  assert.ok(conferidas >= 3 * 20, `esperava as do menu e as 18 zonas de deck, conferi ${conferidas}`);
});

test("toda zona de deck do app tem rótulo na página estática", () => {
  const app = tabelasDoApp();
  const zonas = Object.keys(app.pt).filter((k) => k.startsWith("decks.zone."));
  assert.ok(zonas.length >= 18);
  for (const z of zonas) assert.ok(TEXTOS.pt[`deck.zona.${z.slice(11)}`] != null, `${z} sem rótulo no src/estatica-textos.js`);
});

test("o que falta cai no inglês, depois no português; chave inexistente é null", () => {
  const T = globalThis.SleevuEstatica.TEXTOS;
  T.fr = { "artista.cta": "Voir sur Sleevu" };
  try {
    assert.equal(tx("fr", "artista.cta"), "Voir sur Sleevu");
    assert.equal(tx("fr", "deck.lista"), "Card list", "chave que falta no francês vem em inglês");
    assert.equal(tx("xx", "nav.games"), "Games", "idioma desconhecido cai no inglês");
    assert.equal(tx("pt", "nao.existe"), null);
  } finally {
    delete T.fr;
  }
});

test("plural e número no formato de cada idioma", () => {
  assert.equal(tx("pt", "jogos.meta", { sets: 42, cartas: 1550 }), "42 sets · 1.550 cartas");
  assert.equal(tx("en", "jogos.meta", { sets: 42, cartas: 1550 }), "42 sets · 1,550 cards");
  assert.equal(tx("pt", "jogos.meta", { sets: 1, cartas: 1 }), "1 set · 1 carta");
  assert.equal(tx("en", "artista.meta", { n: 1, jogos: "Pokémon" }), "1 card · Pokémon");
  assert.equal(tx("es", "artista.mais", { n: 3 }), "Y 3 cartas más");
  assert.equal(tx("en", "deck.titulo", { deck: "X", jogo: "Lorcana", n: 60, preco: "12.50" }), "X — Lorcana deck (60 cards) — US$ 12.50 | Sleevu");
  assert.equal(tx("pt", "deck.titulo", { deck: "X", jogo: "Lorcana", n: 60, preco: "" }), "X — deck de Lorcana (60 cartas) | Sleevu");
});

test("marca() escapa o nome e as variáveis no atributo", () => {
  assert.equal(marca("artista.cta"), ' data-tx="artista.cta"');
  assert.equal(marca("deck.capa", { nome: `A "B" <c> & d'e` }, "alt"),
    ' data-tx-alt="deck.capa" data-tx-v="{&quot;nome&quot;:&quot;A \\&quot;B\\&quot; &lt;c&gt; &amp; d&#39;e&quot;}"');
  assert.equal(marca("artista.alt", { nome: "Ken" }, "sufixo-alt"), ' data-tx-sufixo-alt="artista.alt" data-tx-v="{&quot;nome&quot;:&quot;Ken&quot;}"');
});

// DOM de mentira: só o que o traduz() usa.
function el(attrs, extra = {}) {
  const a = new Map(Object.entries(attrs));
  return {
    textContent: extra.texto || "",
    getAttribute: (k) => (a.has(k) ? a.get(k) : null),
    setAttribute: (k, v) => a.set(k, String(v)),
    hasAttribute: (k) => a.has(k),
    removeAttribute: (k) => a.delete(k),
    querySelectorAll: (sel) => (extra.filhos || []).filter((f) => casa(f, sel)),
    attrs: a
  };
}
function casa(e, sel) {
  const m = /^(img)?\[([\w-]+)\]$/.exec(sel);
  return Boolean(m) && e.hasAttribute(m[2]) && (!m[1] || e.tag === "img");
}
function documento(els) {
  return { querySelectorAll: (sel) => els.filter((e) => casa(e, sel)) };
}
const v = (o) => JSON.stringify(o);

test("traduz(): texto, aria-label, alt e o final do alt da grade", () => {
  const img = (alt) => Object.assign(el({ alt }), { tag: "img" });
  const imgs = [img("Pikachu — Base Set, arte de Ken Sugimori"), img("Raichu — Fossil, arte de Ken Sugimori"), img("sem sufixo")];
  const h1 = el({ "data-tx": "artista.h1", "data-tx-v": v({ nome: "Ken Sugimori" }) }, { texto: "Cartas ilustradas por Ken Sugimori" });
  const nav = el({ "data-tx-aria": "artista.ondeAria", "aria-label": "Onde este artista aparece" });
  const capa = el({ "data-tx-alt": "deck.capa", "data-tx-v": v({ nome: "Mono Red" }), alt: "Capa do deck Mono Red" });
  const grade = el({ "data-tx-sufixo-alt": "artista.alt", "data-tx-v": v({ nome: "Ken Sugimori" }) }, { filhos: imgs });
  const quebrado = el({ "data-tx": "artista.cta", "data-tx-v": "{não é json" }, { texto: "Ver no Sleevu" });
  const desconhecido = el({ "data-tx": "nao.existe" }, { texto: "fica" });
  traduz(documento([h1, nav, capa, grade, quebrado, desconhecido]), "en", "pt");
  assert.equal(h1.textContent, "Cards illustrated by Ken Sugimori");
  assert.equal(nav.getAttribute("aria-label"), "Where this artist appears");
  assert.equal(capa.getAttribute("alt"), "Mono Red deck cover");
  assert.deepEqual(imgs.map((i) => i.getAttribute("alt")), ["Pikachu — Base Set, art by Ken Sugimori", "Raichu — Fossil, art by Ken Sugimori", "sem sufixo"]);
  assert.equal(quebrado.textContent, "View on Sleevu", "variável ilegível não derruba a tradução");
  assert.equal(desconhecido.textContent, "fica", "chave sem texto fica como veio");
});

// O theme.js e depois o estatica-textos.js num navegador de mentira, na ordem
// da página: o primeiro decide o idioma, o segundo troca o texto.
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
function pagina({ ua = CHROME, linguas = ["en-US"], salvo = null, traduzivel = true, elementos = [] } = {}) {
  const attrs = new Map([["lang", "pt-BR"], ["data-idioma-fixo", ""]]);
  if (traduzivel) attrs.set("data-traduzivel", "");
  const prazos = [];
  const html = {
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), hasAttribute: (k) => attrs.has(k),
    setAttribute: (k, val) => attrs.set(k, String(val)), removeAttribute: (k) => attrs.delete(k)
  };
  const store = new Map(salvo ? [["tcg-collector-ui-lang-v1", salvo]] : []);
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem() {}, removeItem() {} };
  const sandbox = {
    document: { documentElement: html, currentScript: null, write() { throw new Error("document.write inesperado"); }, ...documento(elementos) },
    navigator: { userAgent: ua, languages: linguas, language: linguas[0] },
    localStorage: storage, sessionStorage: storage,
    location: { pathname: "/artist/x", search: "", hash: "", replace() {} },
    history: { state: null, replaceState() {} },
    matchMedia: () => ({ matches: false }),
    setTimeout: (fn, ms) => { prazos.push(ms); return prazos.length; }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ler("src/theme.js"), sandbox);
  // Só o prazo da espera do texto (3 s): o theme.js tem outros (o do cartão
  // de falha do boot, 15 s).
  const depoisDoTema = { leitor: sandbox.SLEEVU_LANG, espera: attrs.has("data-i18n-espera"), lang: attrs.get("lang"), prazos: prazos.filter((ms) => ms === 3000) };
  vm.runInContext(ler("src/estatica-textos.js"), sandbox);
  return { depoisDoTema, lang: attrs.get("lang"), espera: attrs.has("data-i18n-espera") };
}
const h1 = () => el({ "data-tx": "nav.games" }, { texto: "Jogos" });

test("gente com o navegador em inglês: texto escondido até a troca, depois inglês e lang en", () => {
  const titulo = h1();
  const r = pagina({ elementos: [titulo] });
  assert.deepEqual(r.depoisDoTema, { leitor: "en", espera: true, lang: "pt-BR", prazos: [3000] },
    "o theme.js decide o idioma, esconde o texto com prazo e NÃO troca o lang antes do texto");
  assert.equal(titulo.textContent, "Games");
  assert.equal(r.lang, "en");
  assert.equal(r.espera, false, "o texto volta a aparecer");
});

test("a escolha salva vence o navegador; em português nada muda nem espera", () => {
  const es = h1();
  assert.equal(pagina({ salvo: "es", elementos: [es] }).lang, "es");
  assert.equal(es.textContent, "Juegos");
  const pt = h1();
  const r = pagina({ linguas: ["en-US"], salvo: "pt", elementos: [pt] });
  assert.deepEqual(r.depoisDoTema, { leitor: "pt", espera: false, lang: "pt-BR", prazos: [] });
  assert.equal(pt.textContent, "Jogos");
  assert.equal(r.lang, "pt-BR");
});

test("robô lê o idioma do HTML: nada é traduzido nem escondido", () => {
  const titulo = h1();
  const r = pagina({ ua: GOOGLEBOT, linguas: ["en-US"], elementos: [titulo] });
  assert.deepEqual(r.depoisDoTema, { leitor: "pt", espera: false, lang: "pt-BR", prazos: [] });
  assert.equal(titulo.textContent, "Jogos");
  assert.equal(r.lang, "pt-BR");
});

test("página de idioma fixo SEM data-traduzivel segue como antes (a variante -en do set)", () => {
  const titulo = h1();
  const r = pagina({ traduzivel: false, linguas: ["es-ES"], elementos: [titulo] });
  assert.deepEqual(r.depoisDoTema, { leitor: "pt", espera: false, lang: "pt-BR", prazos: [] });
  assert.equal(titulo.textContent, "Jogos");
});

test("a espera do texto marcado é a mesma regra do styles.css", () => {
  const css = ler("styles.css");
  assert.match(css, /html\[data-i18n-espera\] \[data-i18n\],\s*html\[data-i18n-espera\] \[data-i18n-html\],\s*html\[data-i18n-espera\] \[data-tx\] \{ visibility: hidden; \}/);
});

test("o prerender: as três páginas traduzíveis carregam o tradutor logo depois do theme.js", () => {
  const prerender = ler("scripts/prerender-catalog.mjs");
  const templates = prerender.split("<!doctype html>").slice(1).map((t) => t.split("</html>")[0]);
  const traduziveis = templates.filter((t) => /<html lang="[^"]+" data-idioma-fixo data-traduzivel[^>]*>/.test(t));
  assert.equal(traduziveis.length, 3, "esperava /games, artista e deck");
  for (const t of traduziveis) {
    assert.match(t, /<script src="\/src\/theme\.js"><\/script>\n\s*\$\{SCRIPT_ESTATICA\}/);
  }
  assert.match(prerender, /const SCRIPT_ESTATICA = '<script defer src="\/src\/estatica-textos\.js"><\/script>';/);
  // As páginas que NÃO são traduzidas no cliente não carregam o tradutor.
  for (const t of templates.filter((x) => !traduziveis.includes(x))) assert.ok(!t.includes("SCRIPT_ESTATICA"));
});

test("toda chave que o prerender usa existe no dicionário", () => {
  const prerender = ler("scripts/prerender-catalog.mjs");
  const chaves = new Set();
  for (const m of prerender.matchAll(/\b(?:tEst|MARCA)\("([\w.]+)"/g)) chaves.add(m[1]);
  assert.ok(chaves.size >= 20, `achei só ${chaves.size} chaves no prerender`);
  for (const c of chaves) assert.ok(TEXTOS.pt[c] != null, `o prerender usa "${c}", que não está no src/estatica-textos.js`);
});

test("o cabeçalho estático marca os links só quando recebe as chaves", async () => {
  const { cabecalhoEstatico } = await import("../functions/_lib/cabecalho-estatico.js");
  const comChave = cabecalhoEstatico([["/games", "Sets", "nav.sets"]], "Páginas");
  assert.match(comChave, /<a href="\/games" data-tx="nav\.sets">Sets<\/a>/);
  assert.match(comChave, /data-tx-aria="aria\.pages" aria-label="Páginas"/);
  const semChave = cabecalhoEstatico([["/games", "Sets"]], "Pages");
  assert.doesNotMatch(semChave, /data-tx/, "a variante -en do set não ganha marca nenhuma");
});

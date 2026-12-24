// "Toque no + das cartas que você tem" (2026-12-24, pacote D do plano da
// primeira carta): só pra quem não marcou nenhuma, decidido pelo theme.js antes
// da primeira pintura.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { makeLocalStorage } from "./lib/shared-sandbox.mjs";

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

// Roda o theme.js de verdade e devolve os atributos que ele pôs no <html>.
function carimbos(guardado, armazenamento = makeLocalStorage(guardado)) {
  const attrs = {};
  const raiz = { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs, removeAttribute: (k) => { delete attrs[k]; }, style: {}, dataset: {} };
  const nada = () => {};
  const ctx = {
    document: { documentElement: raiz, cookie: "", addEventListener: nada, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ setAttribute: nada, style: {} }), head: { appendChild: nada } },
    localStorage: armazenamento, sessionStorage: makeLocalStorage(),
    navigator: { language: "pt-BR", languages: ["pt-BR"], userAgent: "Mozilla/5.0" },
    location: { pathname: "/hub", search: "", hash: "", origin: "https://sleevu.app", hostname: "sleevu.app", href: "https://sleevu.app/hub", replace: nada },
    matchMedia: () => ({ matches: false, addEventListener: nada }), addEventListener: nada, setTimeout: nada, clearTimeout: nada, URL, URLSearchParams, console
  };
  ctx.window = ctx;
  vm.runInNewContext(ler("src/theme.js"), ctx);
  return attrs;
}
const semCarta = (guardado) => "data-sem-carta" in carimbos(guardado);

test("quem não marcou nada é carimbado, em visita nova ou com a coleção esvaziada", () => {
  assert.equal(semCarta({}), true);
  assert.equal(semCarta({ "tcg-collector-pokemon-collection-v3": "{}", "tcg-collector-magic-collection-v3": "{}" }), true);
  // Desejo e marca de sincronização não são carta na coleção.
  assert.equal(semCarta({ "tcg-collector-pokemon-wishlist-v1": '{"a":["Normal"]}', "tcg-collector-pokemon-collection-meta-v1": '{"mod":{"a":1}}' }), true);
});

test("uma carta em qualquer jogo já basta pra frase não aparecer", () => {
  assert.equal(semCarta({ "tcg-collector-pokemon-collection-v3": "{}", "tcg-collector-onepiece-collection-v3": '{"op-1":{"Normal":{"NM":1}}}' }), false);
});

test("a frase está em Jogos e logo antes da grade do set, escondida por padrão", () => {
  assert.match(ler("hub.html"), /<h1 data-i18n="hub\.heading">[\s\S]{0,300}class="ajuda-mais"[\s\S]{0,400}data-i18n="ajuda\.jogos">[^<]+</);
  // Colada na grade: é o "+ .is-binder" do CSS que a tira do fichário.
  assert.match(ler("detail.html"), /<p class="ajuda-mais">.*data-i18n="ajuda\.set">[^<]+<\/span><\/p>\n\s*<section id="detailGrid"/);
  const css = ler("styles.css");
  assert.match(css, /\n\.ajuda-mais \{ display: none; \}/);
  assert.match(css, /\.ajuda-mais:has\(\+ \.is-binder\),\n.*\.ajuda-mais:has\(~ \.empty-state:not\(\[hidden\]\)\) \{ display: none; \}/);
});

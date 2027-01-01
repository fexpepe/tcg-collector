// A home é em inglês desde o passo 4 da troca de público (2026-12-04,
// docs/IDIOMAS.md). De 2026-11-28 até ali, o inglês morava em /en/ (o mesmo
// index.html trocado na borda, com hreflang pra home em português); agora o
// próprio index.html nasce em inglês e /en/ leva 301 pra /.
//
// O que se trava aqui:
//   - o <head> da home em inglês: lang, título, descrição, Open Graph, Twitter
//     e o JSON-LD do WebSite, com os mesmos textos do i18n que a /en/ usava
//     (title.home e home.lp.sub), nada escrito à mão;
//   - sem hreflang e sem data-idioma-padrao: a home é uma só, e o português e
//     o espanhol são tradução de interface no mesmo endereço;
//   - o sitemap leva só a URL da home (sem o par com a /en/);
//   - a Function: /en e /en/ levam 301 pra /, com a query, sem buscar casca;
//     HEAD responde o mesmo, sem corpo;
//   - o theme.js na home em inglês: quem não escolheu idioma abre no do
//     navegador, o robô fica no inglês do HTML, a escolha salva vence, e só
//     quem lê em outro idioma espera o pacote de tradução.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { tabelaDoIdioma } from "../scripts/gen-casca-en.mjs";
import { onRequestGet, onRequestHead } from "../functions/en.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const lerLF = (...caminho) => readFileSync(join(raiz, ...caminho), "utf8").replace(/\r\n/g, "\n");
const HOME = lerLF("index.html");
const THEME = lerLF("src", "theme.js");
const EN = tabelaDoIdioma(lerLF("src", "i18n.js"), "en");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const dec = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const meta = (chave) => {
  const m = new RegExp(`<meta (?:name|property)="${chave}" content="([^"]*)">`).exec(HOME);
  assert.ok(m, `sem a meta ${chave}`);
  return dec(m[1]);
};

// ── o index.html ────────────────────────────────────────────────────────────
test("home: o <head> em inglês, com os textos do i18n (title.home e home.lp.sub)", () => {
  assert.match(HOME, /^<!doctype html>\n<html lang="en">/);
  assert.ok(HOME.includes(`<title data-i18n="title.home">${esc(EN["title.home"])}</title>`), "título");
  for (const chave of ["description", "og:description", "twitter:description"]) assert.equal(meta(chave), EN["home.lp.sub"], chave);
  for (const chave of ["og:title", "twitter:title"]) assert.equal(meta(chave), EN["title.home"], chave);
  assert.match(HOME, /<link rel="canonical" href="https:\/\/sleevu\.app\/">/);
  assert.equal(meta("og:url"), "https://sleevu.app/");
});

test("home: o JSON-LD do WebSite em inglês, a Organization como era", () => {
  const corpo = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(HOME)[1];
  const grafo = JSON.parse(corpo)["@graph"];
  const site = grafo.find((n) => n["@type"] === "WebSite");
  assert.equal(site.inLanguage, "en");
  assert.equal(site.description, EN["home.lp.sub"]);
  const org = grafo.find((n) => n["@type"] === "Organization");
  assert.deepEqual(org.sameAs, ["https://www.instagram.com/sleevu.app"]);
});

test("home: uma só, sem hreflang nem data-idioma-padrao; a máquina da /en/ saiu", () => {
  assert.doesNotMatch(HOME, /hreflang=/);
  assert.doesNotMatch(HOME, /data-idioma-padrao|<base /);
  assert.doesNotMatch(THEME, /getAttribute\("data-idioma-padrao"\)/);
  for (const arq of ["functions/_lib/home-en.js", "functions/_lib/home-en-textos.js", "scripts/gen-home-en.mjs"]) {
    assert.ok(!existsSync(join(raiz, arq)), `${arq} voltou`);
  }
});

test("sitemap: a home vai só com a URL, sem o par da /en/", () => {
  const fonte = lerLF("scripts", "prerender-catalog.mjs");
  assert.doesNotMatch(fonte, /paresDaHome|CAMINHO_EN|home-en/);
  assert.match(fonte, /\["sitemap-pages\.xml", STATIC_URLS\.filter\(\(p\) => p !== "\/blog" \|\| \(blogPosts \|\| \[\]\)\.length\)\.map\(\(p\) => ORIGIN \+ p\)\]/);
  assert.doesNotMatch(lerLF("scripts", "lib", "sitemap.mjs"), /paresDaHome/);
});

// ── a Function ──────────────────────────────────────────────────────────────
function contexto(caminho, metodo = "GET") {
  const pedidos = [];
  const env = { ASSETS: { fetch: async (req) => { pedidos.push(new URL(req.url).pathname); return new Response("casca"); } } };
  return { context: { env, request: new Request(`https://sleevu.app${caminho}`, { method: metodo }) }, pedidos };
}

test("Function: /en e /en/ levam 301 pra home, com a query, sem buscar casca", async () => {
  for (const [pedido, destino] of [
    ["/en/", "https://sleevu.app/"],
    ["/en", "https://sleevu.app/"],
    ["/en/?utm_source=x", "https://sleevu.app/?utm_source=x"],
    ["/en?utm_source=x&b=1", "https://sleevu.app/?utm_source=x&b=1"]
  ]) {
    const { context, pedidos } = contexto(pedido);
    const r = await onRequestGet(context);
    assert.equal(r.status, 301, pedido);
    assert.equal(r.headers.get("location"), destino, pedido);
    assert.deepEqual(pedidos, [], "o redirecionamento não precisa da casca");
  }
  const head = await onRequestHead(contexto("/en/", "HEAD").context);
  assert.equal(head.status, 301);
  assert.equal(head.headers.get("location"), "https://sleevu.app/");
  assert.equal(await head.text(), "");
});

// ── o theme.js ──────────────────────────────────────────────────────────────
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const COM_PACOTES = THEME.replace("var I18N = null; /* SLEEVU_I18N */", 'var I18N = { i18n: { pt: "src/i18n.pt.js", en: "src/i18n.en.js", es: "src/i18n.es.js" } };');

function rodaTheme({ htmlLang = "en", languages = ["en-US"], ua = CHROME, salvo = null, pathname = "/", cookie = "", referrer = "" } = {}) {
  const attrs = new Map([["lang", htmlLang], ["data-i18n-packs", "i18n"]]);
  const dados = new Map(salvo ? [["tcg-collector-ui-lang-v1", salvo]] : []);
  const storage = { getItem: (k) => (dados.has(k) ? dados.get(k) : null), setItem: (k, v) => dados.set(k, String(v)), removeItem: (k) => dados.delete(k) };
  const window = { localStorage: storage, sessionStorage: storage, matchMedia: () => ({ matches: false }), addEventListener() {} };
  window.window = window;
  const escritos = [];
  const scripts = [];
  let foiPara = null;
  const document = {
    documentElement: { getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null), setAttribute: (n, v) => attrs.set(n, String(v)), hasAttribute: (n) => attrs.has(n), removeAttribute: (n) => attrs.delete(n) },
    currentScript: null,
    addEventListener() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    get scripts() { return scripts; },
    write: (html) => { const src = /src="([^"]+)"/.exec(html)[1]; escritos.push(src); scripts.push({ getAttribute: () => src, addEventListener() {} }); },
    cookie, referrer
  };
  vm.runInNewContext(COM_PACOTES, {
    window, document, localStorage: storage, sessionStorage: storage,
    navigator: { userAgent: ua, languages, language: languages[0] },
    location: { search: "", pathname, hash: "", origin: "https://sleevu.app", href: `https://sleevu.app${pathname}`, replace: (u) => { foiPara = u; } },
    history: { state: null, replaceState() {} },
    performance: { getEntriesByType: () => [] },
    setTimeout: () => 0
  });
  return { lang: attrs.get("lang"), sleevu: window.SLEEVU_LANG, escritos, espera: attrs.has("data-i18n-espera"), foiPara };
}

test("theme.js: na home em inglês, quem não escolheu idioma abre no do navegador; o robô, no inglês", () => {
  assert.deepEqual([rodaTheme({ languages: ["pt-BR"] }).sleevu, rodaTheme({ languages: ["pt-BR"] }).lang], ["pt", "pt-BR"]);
  assert.equal(rodaTheme({ languages: ["es-AR"] }).sleevu, "es");
  assert.equal(rodaTheme({ languages: ["en-US"] }).sleevu, "en");
  // Idioma que o site não tem: o inglês.
  assert.equal(rodaTheme({ languages: ["fr-FR"] }).sleevu, "en");
  // O robô vê o inglês do HTML, mesmo com o navegador dele em português.
  assert.equal(rodaTheme({ ua: GOOGLEBOT, languages: ["pt-BR"] }).sleevu, "en");
  // A escolha salva vence.
  assert.equal(rodaTheme({ salvo: "pt", languages: ["en-US"] }).sleevu, "pt");
  assert.equal(rodaTheme({ salvo: "es" }).lang, "es");
});

test("theme.js: quem lê em inglês não espera pacote; quem lê em português ou espanhol, espera", () => {
  const en = rodaTheme({ languages: ["en-US"] });
  assert.deepEqual(en.escritos, ["src/i18n.en.js"]);
  assert.equal(en.espera, false);
  const pt = rodaTheme({ languages: ["pt-BR"] });
  assert.deepEqual(pt.escritos, ["src/i18n.pt.js"]);
  assert.equal(pt.espera, true);
  assert.equal(rodaTheme({ salvo: "es" }).espera, true);
  // O blog segue em português: lá quem espera é quem lê em inglês.
  assert.equal(rodaTheme({ htmlLang: "pt-BR", languages: ["pt-BR"], pathname: "/blog" }).espera, false);
  assert.equal(rodaTheme({ htmlLang: "pt-BR", languages: ["en-US"], pathname: "/blog" }).espera, true);
  // Página sem lang: o idioma do site (inglês).
  assert.equal(rodaTheme({ htmlLang: "", ua: GOOGLEBOT }).sleevu, "en");
});

test("theme.js: quem já tem sessão e chega de fora na home vai pro Hoje no Sleevu", () => {
  const sessao = "sleevu_session=1";
  assert.equal(rodaTheme({ cookie: sessao }).foiPara, "/home");
  // Pelo logo também (2026-12-29). Sem sessão na primeira vez, ou fora da home: fica.
  assert.equal(rodaTheme({ cookie: sessao, referrer: "https://sleevu.app/hub" }).foiPara, "/home");
  assert.equal(rodaTheme().foiPara, null);
  assert.equal(rodaTheme({ pathname: "/hub", cookie: sessao }).foiPara, null);
});

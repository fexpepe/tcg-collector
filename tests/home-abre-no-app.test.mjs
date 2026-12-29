// Apresentação ou "Hoje no Sleevu"? A porta de entrada do site (theme.js, o
// primeiro script síncrono do <head>, ANTES da pintura).
//
// Nasceu em 2026-10-06 (auditoria de aquisição): o app instalado abre no
// start_url ("./", a landing), e quem já usava o Sleevu dava de cara com
// "Começar agora, é grátis" toda vez. Regra do Fernando desde 2026-12-29:
//   - com conta, a landing sempre passa pra /home, inclusive no clique do logo;
//   - sem conta, a PRIMEIRA vez é a landing, digitando o endereço ou tocando no
//     Início; quem já a viu neste aparelho e chega de fora cai na /home;
//   - sem conta, o logo segue mostrando a landing, e recarregar ou voltar também;
//   - com #âncora ninguém sai (a volta do link mágico fica com o shared.js);
//   - só a landing: nenhuma outra página é redirecionada.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const THEME = readFileSync(join(raiz, "src/theme.js"), "utf8");

// theme.js num navegador de mentira: devolve pra onde ele mandou (ou null), a
// marca que ficou no aparelho e se o Início do menu leva à landing.
function visita({ pathname = "/", hash = "", referrer = "", cookie = "", sessaoLocal = null, origin = "https://sleevu.app", dados = {}, jeito = "navigate", app = false } = {}) {
  if (sessaoLocal) dados["tcg-supabase-session-v1"] = sessaoLocal;
  const guarda = (d) => ({ getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: (k) => { delete d[k]; } });
  const storage = guarda(dados);
  const attrs = new Map([["lang", "pt-BR"]]);
  const window = { localStorage: storage, sessionStorage: guarda({}), matchMedia: () => ({ matches: false }), addEventListener() {} };
  window.window = window;
  if (app) window.Capacitor = { isNativePlatform: () => true };
  const document = {
    addEventListener() {},
    documentElement: { getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null), setAttribute: (n, v) => attrs.set(n, String(v)), hasAttribute: (n) => attrs.has(n) },
    createElement: () => ({}), head: { appendChild() {} },
    currentScript: null,
    querySelector: () => null,
    write: () => {},
    referrer,
    cookie
  };
  let foi = null;
  vm.runInNewContext(THEME, {
    window, document, localStorage: storage, sessionStorage: window.sessionStorage,
    performance: { getEntriesByType: () => [{ type: jeito }] },
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/141.0.0.0 Mobile Safari/537.36", languages: ["pt-BR"], language: "pt-BR" },
    location: { search: "", pathname, hash, origin, replace: (u) => { if (foi === null) foi = u; } },
    history: { state: null, replaceState() {} }
  });
  return { foi, marca: dados["sleevu-inicio-v1"] ?? null, inicioNaLanding: attrs.has("data-estreia") };
}
const destino = (op) => visita(op).foi;

const COOKIE = "outra=1; sleevu_session=%7B%22access_token%22%3A%22x%22%7D; tcg-consent=1";

test("app instalado / endereço digitado com sessão: vai pro Hoje no Sleevu", () => {
  assert.equal(destino({ cookie: COOKIE }), "/home");
  assert.equal(destino({ pathname: "/index.html", cookie: COOKIE }), "/home");
  assert.equal(destino({ pathname: "/index", cookie: COOKIE }), "/home");
});

test("volta pelo Google (referrer de outro site) com sessão: Hoje no Sleevu", () => {
  assert.equal(destino({ cookie: COOKIE, referrer: "https://www.google.com/" }), "/home");
  // Domínio parecido não conta como "de dentro".
  assert.equal(destino({ cookie: COOKIE, referrer: "https://sleevu.app.evil.example/" }), "/home");
});

test("com conta, o logo clicado dentro do site também leva ao Hoje no Sleevu", () => {
  assert.equal(destino({ cookie: COOKIE, referrer: "https://sleevu.app/sets" }), "/home");
  // /games e as de artista não têm shared.js: o logo delas aponta pra landing.
  assert.equal(destino({ cookie: COOKIE, referrer: "https://sleevu.app/games" }), "/home");
});

test("sem conta, a primeira vez é a apresentação; da segunda em diante, o Hoje no Sleevu", () => {
  const dados = {};
  assert.deepEqual(visita({ dados }), { foi: null, marca: "1", inicioNaLanding: false });
  assert.equal(visita({ dados }).foi, "/home", "digitou sleevu.app de novo");
  assert.equal(visita({ dados, referrer: "https://www.google.com/" }).foi, "/home", "voltou pelo Google");
  assert.equal(destino({ cookie: "tcg-consent=1; outro_sleevu_session=1" }), null, "cookie parecido não é sessão");
});

test("sem conta, quem já viu continua podendo ver: logo, recarregar e voltar ficam na landing", () => {
  const viu = () => ({ "sleevu-inicio-v1": "1" });
  assert.equal(destino({ dados: viu(), referrer: "https://sleevu.app/hub" }), null, "logo");
  // Trocar o idioma ou a moeda recarrega a página, já na primeira visita.
  assert.equal(destino({ dados: viu(), jeito: "reload" }), null);
  assert.equal(destino({ dados: viu(), jeito: "back_forward" }), null);
});

test("Início do menu: só quem nunca viu a apresentação passa por ela, e uma vez", () => {
  const dados = {};
  assert.deepEqual(visita({ pathname: "/games/pokemon", dados }), { foi: null, marca: null, inicioNaLanding: true });
  assert.equal(visita({ dados, referrer: "https://sleevu.app/games/pokemon" }).foi, null, "tocou no Início: vê a apresentação");
  assert.equal(visita({ pathname: "/games/pokemon", dados }).inicioNaLanding, false, "e daí em diante o Início é a /home");
  assert.equal(visita({ pathname: "/hub", cookie: COOKIE }).inicioNaLanding, false, "com conta, nunca");
  assert.equal(visita({ pathname: "/games/pokemon", app: true }).inicioNaLanding, false, "no app, nunca");
});

test("quem abriu a /home por um link não é tirado dela pelo Início, e ainda vê a apresentação depois", () => {
  const dados = {};
  assert.deepEqual(visita({ pathname: "/home", dados }), { foi: null, marca: "0", inicioNaLanding: false });
  assert.equal(visita({ pathname: "/hub", dados }).inicioNaLanding, false);
  assert.deepEqual(visita({ dados }), { foi: null, marca: "1", inicioNaLanding: false }, "digitou sleevu.app");
  assert.equal(visita({ pathname: "/home", dados }).marca, "1", "a /home não apaga que já viu");
  assert.equal(visita({ dados }).foi, "/home");
});

test("quem saiu da conta não volta a ser visita nova", () => {
  const dados = {};
  assert.equal(visita({ pathname: "/hub", cookie: COOKIE, dados }).marca, "1");
  assert.equal(visita({ dados }).foi, "/home");
});

test("âncora na landing fica: é um pedaço dela que a pessoa pediu", () => {
  assert.equal(destino({ cookie: COOKIE, hash: "#apoiar" }), null);
  assert.equal(destino({ dados: { "sleevu-inicio-v1": "1" }, hash: "#apoiar" }), null);
});

test("fora de *.sleevu.app a sessão vem do localStorage", () => {
  assert.equal(destino({ origin: "http://localhost:4173", sessaoLocal: "{\"access_token\":\"x\"}" }), "/home");
});

test("a volta do link mágico na home fica com o shared.js", () => {
  assert.equal(destino({ cookie: COOKIE, hash: "#access_token=abc&refresh_token=def" }), null);
  assert.equal(destino({ cookie: COOKIE, hash: "#error=access_denied&error_description=expired" }), null);
});

test("só a landing: as outras páginas não são redirecionadas", () => {
  for (const pathname of ["/sets", "/login", "/hub", "/home", "/users/fexpepe", "/games/pokemon", "/dashboard"]) {
    assert.equal(destino({ pathname, cookie: COOKIE }), null, pathname);
  }
});

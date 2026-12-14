// Nada no caminho que segura a tela fica esperando pra sempre (2026-10-08).
// Um <script> de catálogo ou um chunk cuja conexão pendura (nem resposta, nem
// erro) deixava a grade em esqueleto com "Carregando" indefinidamente — sem
// erro, sem "Tentar de novo", e sem o cartão de emergência, porque o app já
// tinha subido.
// 1. O catalogReady do game.js tem teto de 30 s: resolve assim mesmo e marca
//    window.SLEEVU.catalogoAtrasado.
// 2. Sem o manifest depois do teto, o awaitCatalog do shared.js vira erro —
//    quem chamou mostra o erro com saída, e não "nenhuma carta".
// 3. Os chunks têm prazo (AbortSignal.timeout) e a 2ª tentativa espera 1,5 s.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { loadShared } from "./lib/shared-sandbox.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const GAME = readFileSync(join(raiz, "src/game.js"), "utf8").replace(/\r\n/g, "\n");

// game.js como no <head> do detail.html, com o manifest que nunca responde.
function gameComScriptPendurado() {
  const timers = [], scripts = [], registros = [];
  const attrs = new Map();
  const el = () => ({ setAttribute() {}, getAttribute: () => null, appendChild: (x) => x, style: {}, dataset: {} });
  const document = {
    currentScript: { getAttribute: (n) => (n === "data-catalog" ? "cards" : null) },
    documentElement: { setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), hasAttribute: (k) => attrs.has(k), removeAttribute: (k) => attrs.delete(k), classList: { add() {}, remove() {} }, style: {}, dataset: {} },
    head: { appendChild: (s) => { if (s.src) scripts.push(s); } }, // o onload do <script> nunca vem
    createElement: () => el(), querySelector: () => null, addEventListener() {}, cookie: ""
  };
  const storage = { getItem: () => null, setItem() {}, removeItem() {} };
  const sandbox = {
    document, localStorage: storage, sessionStorage: storage,
    location: { pathname: "/games/pokemon/base-set", search: "", hash: "", origin: "https://sleevu.app", href: "https://sleevu.app/games/pokemon/base-set", replace() {} },
    history: { state: null, replaceState() {} },
    navigator: { language: "pt-BR", languages: ["pt-BR"] },
    fetch: () => new Promise(() => {}),
    URLSearchParams, URL, matchMedia: () => ({ matches: false }), addEventListener() {},
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }
  };
  sandbox.window = sandbox;
  sandbox.__sleevuErroPoe = (e) => registros.push(e);
  vm.runInNewContext(GAME.replace("var MANIFEST = false", "var MANIFEST = true"), sandbox);
  return { SLEEVU: sandbox.SLEEVU, timers, scripts, registros, sandbox };
}

test("catalogReady com script pendurado resolve no teto de 30 s e marca o atraso", async () => {
  const { SLEEVU, timers } = gameComScriptPendurado();
  assert.equal(SLEEVU.catalogoAtrasado, false);
  const teto = timers.find((x) => x.ms === 30000);
  assert.ok(teto, "sem o teto, a tela espera pra sempre");
  let resolveu = false;
  SLEEVU.catalogReady.then(() => { resolveu = true; });
  await Promise.resolve();
  assert.equal(resolveu, false, "antes do teto, segue esperando");
  teto.fn();
  await Promise.resolve();
  assert.equal(resolveu, true);
  assert.equal(SLEEVU.catalogoAtrasado, true);
});

test("sem o manifest depois do teto, o catálogo vira erro (com saída), não \"nenhuma carta\"", async () => {
  const sandbox = loadShared("window.__t = { loadCatalog };");
  sandbox.SLEEVU = { catalogReady: Promise.resolve(), catalogoAtrasado: true, manifest: true, game: "pokemon" };
  await assert.rejects(sandbox.__t.loadCatalog(), /catálogo não chegou/);
  // Com o manifest (ele chegou, quem atrasou foi outro arquivo), segue normal.
  sandbox.TCG_MANIFEST = { sets: [] };
  const r = await sandbox.__t.loadCatalog();
  assert.equal(r.cards.length, 0); // array de outro realm (vm): compara pelo tamanho
});

test("chunks: prazo em cada pedido e espera antes da 2ª tentativa", () => {
  const shared = readFileSync(join(raiz, "src/shared.js"), "utf8").replace(/\r\n/g, "\n");
  const i = shared.indexOf("async function fetchSetChunks(");
  const corpo = shared.slice(i, shared.indexOf("\n  }\n", i));
  assert.ok(corpo.includes("AbortSignal.timeout(45000)"));
  assert.ok(corpo.includes("const r = await fetch(url, prazo());"));
  assert.ok(corpo.includes('fetch(entry.file.replace("/sets/", "/pricing-chunks/"), prazo())'));
  assert.ok(/catch \(e\) \{\s*await new Promise\(\(res\) => setTimeout\(res, 1500\)\);\s*try \{ dados = await baixa\(entry\.file\); \}/.test(corpo));
});

// O principal é indispensável. Índices opcionais podem faltar sem perder
// o que já veio. O primeiro erro nunca fecha a carga nem entra em dobro.
test("manifesto recuperado antes de liberar a grade produz um único desfecho", async () => {
  const { SLEEVU, timers, scripts, sandbox, registros } = gameComScriptPendurado();
  assert.equal(scripts.length, 1);
  assert.equal(SLEEVU.exigeManifesto, true);
  assert.equal(scripts[0].__sleevuTentativa, true);
  scripts[0].onerror();
  let pronto = false;
  SLEEVU.catalogReady.then(() => { pronto = true; });
  await Promise.resolve();
  assert.equal(pronto, false);
  assert.equal(registros.length, 0);
  timers.find((x) => x.ms === 350).fn();
  assert.equal(scripts[1].src, scripts[0].src + "?sleevu_retry=1");
  sandbox.TCG_MANIFEST = { sets: [] };
  scripts[1].onload();
  await SLEEVU.catalogReady;
  assert.deepEqual(registros.map((x) => [x.k, x.s]), [["recuperado", scripts[0].src]]);
  assert.equal(SLEEVU.catalogoAtrasado, false);
});

test("manifesto inválido ou falha dupla oferece nova tentativa, sem fingir catálogo vazio", async () => {
  for (const fim of ["onerror", "onload"]) {
    const { SLEEVU, timers, scripts, registros } = gameComScriptPendurado();
    scripts[0].onerror();
    timers.find((x) => x.ms === 350).fn();
    scripts[1][fim]();
    await SLEEVU.catalogReady;
    assert.equal(scripts.length, 2);
    assert.deepEqual(registros.map((x) => x.k), ["persistente"]);
    const sb = loadShared("window.__t = { loadCatalog };");
    sb.SLEEVU = SLEEVU;
    await assert.rejects(sb.__t.loadCatalog(), /catálogo não chegou/);
  }
});

test("fatia de índice inválida recupera a chave correta sem sobrescrever as demais", async () => {
  const { SLEEVU, sandbox, timers, registros } = gameComScriptPendurado();
  sandbox.TCG_INDEXES = { artists: ["A"] };
  const urls = [];
  sandbox.fetch = async (url) => {
    urls.push(url);
    return urls.length === 1 ? new Response("<html>") : Response.json({ x: 1 });
  };
  const fim = new Promise((resolve) => SLEEVU.carregaDado("data/indexes-totals.generated.json", resolve));
  await new Promise((r) => setImmediate(r));
  timers.find((x) => x.ms === 350).fn();
  assert.equal(await fim, true);
  assert.equal(urls.length, 2);
  assert.deepEqual(sandbox.TCG_INDEXES, { artists: ["A"], pokemonTotals: { x: 1 } });
  assert.deepEqual(registros.map((x) => x.k), ["recuperado"]);
});

test("falha no manifesto de outro jogo mantém os dados do jogo da sessão", async () => {
  const sb = loadShared("window.__t = { loadGameCatalog };");
  const m = sb.TCG_MANIFEST = { sets: [], pc: 1 };
  const ix = sb.TCG_INDEXES = { artists: [] };
  const p = sb.TCG_PRICING = { ab: 1 };
  sb.SLEEVU = { game: "pokemon", manifest: true, carregaDado: (url, fim) => fim(false) };
  await assert.rejects(sb.__t.loadGameCatalog("ygo", "data/ygo/", []), /catálogo não chegou/);
  assert.equal(sb.TCG_MANIFEST, m);
  assert.equal(sb.TCG_INDEXES, ix);
  assert.equal(sb.TCG_PRICING, p);
});

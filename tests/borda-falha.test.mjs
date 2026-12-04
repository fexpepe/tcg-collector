// Falha passageira na leitura dos dados da borda (2026-12-04, SEO-010 do
// plano de SEO/GEO, docs/seo/IMPLEMENTATION.md). O jsonDoSite junta "não
// existe" e "falhou" em null, e nas telas do /games isso mentia pro Google:
//   - o chunk de cartas que falhou dava a página do set com "0 cartas", 200, e
//     ela ficava um dia no cache da borda; a carta dava 404;
//   - o mapa do jogo que falhou dava 404 em todo set e carta do jogo.
// Agora a falha é 503 com Retry-After (provisoria) e nada vai pro cache; o que
// NÃO EXISTE segue como era (jogo sem mapa: tela sem sets; set fora do mapa: 404).
//
// Em node não há HTMLRewriter: um de mentira, que só repassa, deixa a
// decoração passar, e assim o 503 daqui é o da leitura, não o da decoração.
import { test } from "node:test";
import assert from "node:assert/strict";
import { jsonDoSiteOuFalha } from "../functions/_lib/borda.js";
import { onRequestGet } from "../functions/games/[[path]].js";

globalThis.HTMLRewriter = class {
  on() { return this; }
  onDocument() { return this; }
  transform(r) { return r; }
};

const env = (rotas) => ({ ASSETS: { fetch: async (req) => {
  const p = new URL(req instanceof Request ? req.url : String(req)).pathname;
  const r = rotas[p];
  if (typeof r === "function") return r();
  if (r === undefined) return new Response("não achou", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
  if (typeof r === "number") return new Response("erro", { status: r });
  if (typeof r === "string") return new Response(r, { headers: { "content-type": "text/html; charset=utf-8" } });
  return Response.json(r);
} } });

const CASCA = '<html><head><meta name="sleevu-build" content="abc12345"><title>x</title></head><body>casca</body></html>';
const MAPA = { g: "pokemon", s: { "base-set": { n: "Base Set", f: ["data/pokemon/sets/base1.json"], c: 1, d: "1999-01-09" } } };
const CARTAS = [{ id: "base1-4", name: "Charizard", number: "4", setTotal: 102, set: "Base Set", setId: "base1", language: "en" }];
const base = (extra = {}) => ({
  "/detail.html": CASCA, "/sets.html": CASCA, "/404.html": "não achou",
  "/data/game-pages/pokemon.json": MAPA, "/data/pokemon/sets/base1.json": CARTAS, ...extra
});
const pede = (caminho, rotas) => {
  const request = new Request(`https://sleevu.app${caminho}`);
  const path = new URL(request.url).pathname.split("/").slice(2);
  return onRequestGet({ request, env: env(rotas), params: { path }, waitUntil() {}, next: async () => new Response("estatica") });
};
const provisoria = (r) => {
  assert.equal(r.status, 503);
  assert.equal(r.headers.get("retry-after"), "3600");
  assert.equal(r.headers.get("cache-control"), "no-store");
};

test("jsonDoSiteOuFalha: 404 é \"não existe\" (null); o resto da falha lança", async () => {
  const req = new Request("https://sleevu.app/");
  assert.deepEqual(await jsonDoSiteOuFalha(env({ "/a.json": { ok: 1 } }), req, "/a.json"), { ok: 1 });
  assert.equal(await jsonDoSiteOuFalha(env({}), req, "/a.json"), null);
  await assert.rejects(jsonDoSiteOuFalha(env({ "/a.json": 500 }), req, "/a.json"), /500/);
  await assert.rejects(jsonDoSiteOuFalha(env({ "/a.json": () => new Response("{quebrado") }), req, "/a.json"));
  await assert.rejects(jsonDoSiteOuFalha(env({ "/a.json": () => { throw new Error("rede"); } }), req, "/a.json"), /rede/);
});

test("controle: com tudo no lugar, set e carta saem 200", async () => {
  assert.equal((await pede("/games/pokemon/base-set", base())).status, 200);
  assert.equal((await pede("/games/pokemon/base-set/charizard-4-102", base())).status, 200);
});

test("chunk de cartas que falhou: set e carta 503, não \"0 cartas\" nem 404", async () => {
  for (const falha of [500, () => new Response("{quebrado"), undefined]) {
    const rotas = base({ "/data/pokemon/sets/base1.json": falha });
    provisoria(await pede("/games/pokemon/base-set", rotas));
    provisoria(await pede("/games/pokemon/base-set/charizard-4-102", rotas));
  }
});

test("mapa do jogo que falhou: 503 no set, na carta e na tela do jogo; o que não existe segue como era", async () => {
  const rotas = base({ "/data/game-pages/pokemon.json": 502 });
  provisoria(await pede("/games/pokemon/base-set", rotas));
  provisoria(await pede("/games/pokemon/base-set/charizard-4-102", rotas));
  provisoria(await pede("/games/pokemon", rotas));
  // Jogo sem mapa (sem sets): a tela do jogo sai 200 e o set, 404.
  const semMapa = base({ "/data/game-pages/pokemon.json": undefined });
  assert.equal((await pede("/games/pokemon", semMapa)).status, 200);
  assert.equal((await pede("/games/pokemon/base-set", semMapa)).status, 404);
  // Set que não está no mapa: 404, como sempre.
  assert.equal((await pede("/games/pokemon/set-inventado", base())).status, 404);
});

test("link de compartilhar com o chunk fora do ar leva pro jogo (302), sem derrubar a Function", async () => {
  const r = await pede("/games/pokemon/_id/base1-4?setName=Base%20Set", base({ "/data/pokemon/sets/base1.json": 500 }));
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "https://sleevu.app/games/pokemon");
  const ok = await pede("/games/pokemon/_id/base1-4?setName=Base%20Set", base());
  assert.equal(ok.status, 301);
  assert.equal(ok.headers.get("location"), "https://sleevu.app/games/pokemon/base-set/charizard-4-102");
});

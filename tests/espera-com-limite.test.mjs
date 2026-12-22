// Fase 3 do plano de robustez (21/12/2026):
//   1. /api/search e /api/collection têm limite de espera: banco pendurado
//      responde 503 (sem `off`), e o cliente segue pelo caminho estático;
//   2. a página de set ou de carta que já está no cache da borda sai sem ler o
//      mapa do jogo.
// Roda com: node --test tests/
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { comPrazo, bancoLento, ESPERA_MS } from "../functions/_lib/prazo.js";
import { onRequestGet as busca } from "../functions/api/search.js";
import { onRequestPost as colecao } from "../functions/api/collection.js";
import { onRequestGet as pagina } from "../functions/games/[[path]].js";

test("comPrazo: a resposta no prazo passa igual; fora dele, o trabalho segue no waitUntil", async () => {
  const boa = new Response("ok");
  assert.equal(await comPrazo({ waitUntil() { assert.fail("no prazo não precisa"); } }, Promise.resolve(boa), bancoLento, 1000), boa);

  let solta; const segurados = [];
  const trabalho = new Promise((fim) => { solta = fim; });
  const r = await comPrazo({ waitUntil: (p) => segurados.push(p) }, trabalho, bancoLento, 5);
  assert.equal(r.status, 503);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(segurados.length, 1);
  solta(boa);
  assert.equal(await segurados[0], boa);
});

test("comPrazo: erro do trabalho sobe como antes, e depois do prazo não vira rejeição solta", async () => {
  await assert.rejects(comPrazo({ waitUntil() {} }, Promise.reject(new Error("x")), bancoLento, 1000), /x/);
  const segurados = [];
  const tarde = new Promise((_, falha) => setTimeout(() => falha(new Error("tarde")), 20));
  assert.equal((await comPrazo({ waitUntil: (p) => segurados.push(p) }, tarde, bancoLento, 5)).status, 503);
  await segurados[0];
});

// Um D1 que nunca responde.
const pendurado = () => {
  const nunca = () => new Promise(() => {});
  const stmt = { bind: () => stmt, all: nunca };
  return { prepare: () => stmt, batch: nunca };
};
const semResposta = async (chama) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const p = chama();
    // O relógio só nasce depois de o handler rodar: dá a volta na fila antes.
    // (setImmediate, que o relógio falso não segura: ler o corpo é E/S).
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    mock.timers.tick(ESPERA_MS);
    return await p;
  } finally { mock.timers.reset(); }
};

test("banco pendurado: a busca e a coleção respondem 503 sem `off`", async () => {
  const waitUntil = () => {};
  globalThis.caches ||= { default: { match: async () => undefined, put: async () => {} } };
  const respostas = [
    await semResposta(() => busca({ env: { DB: pendurado() }, request: new Request("https://x/api/search?game=all&q=mew&full=1"), waitUntil })),
    await semResposta(() => colecao({ env: { DB: pendurado() }, waitUntil, request: new Request("https://x/api/collection", { method: "POST", body: JSON.stringify({ pokemon: ["base1-4"] }) }) }))
  ];
  for (const r of respostas) {
    assert.equal(r.status, 503);
    const j = await r.json();
    // `off` = API desligada: o cliente pararia de tentar por 5 minutos.
    assert.equal(j.off, undefined);
    assert.equal(j.erro, "lento");
  }
});

test("página guardada na borda sai sem ler o mapa do jogo; sem ela, o mapa decide", async () => {
  const antes = { caches: globalThis.caches, HTMLRewriter: globalThis.HTMLRewriter };
  const guardadas = new Map([["https://sleevu.app/games/pokemon/base-set?b=abc12345", "GUARDADA"]]);
  globalThis.caches = { default: { match: async (r) => (guardadas.has(r.url) ? new Response(guardadas.get(r.url), { headers: { "content-type": "text/html" } }) : undefined), put: async () => {} } };
  globalThis.HTMLRewriter = class { on() { return this; } transform(r) { return r; } };
  const pedidos = [];
  const env = { ASSETS: { fetch: async (req) => {
    const p = new URL(req instanceof Request ? req.url : String(req)).pathname;
    pedidos.push(p);
    if (p === "/data/game-pages/pokemon.json") return Response.json({ s: { "base-set": { n: "Base Set", f: [] } }, r: { "nome-antigo": "base-set" } });
    if (p === "/detail.html") return new Response('<meta name="sleevu-build" content="abc12345">', { headers: { "content-type": "text/html" } });
    return new Response("nada", { status: 404, headers: { "content-type": "text/html" } });
  } } };
  const abre = (caminho) => { pedidos.length = 0; return pagina({ request: new Request(`https://sleevu.app${caminho}`), env, params: { path: caminho.split("?")[0].split("/").slice(2) }, waitUntil() {}, next: async () => new Response("next") }); };
  try {
    const r = await abre("/games/pokemon/base-set");
    assert.equal(await r.text(), "GUARDADA");
    assert.deepEqual(pedidos, ["/detail.html"]);
    // Uma edição só (?setId=) não usa a cópia guardada.
    await abre("/games/pokemon/base-set?setId=base1");
    assert.ok(pedidos.includes("/data/game-pages/pokemon.json"));
    // Endereço antigo e endereço que não existe seguem no 301 e no 404.
    const antigo = await abre("/games/pokemon/nome-antigo");
    assert.equal(antigo.status, 301);
    assert.equal(new URL(antigo.headers.get("location")).pathname, "/games/pokemon/base-set");
    assert.equal((await abre("/games/pokemon/nao-existe")).status, 404);
  } finally { Object.assign(globalThis, antes); }
});

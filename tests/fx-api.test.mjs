import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/fx.js";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";

const r = { USD: 5.1, EUR: 6.3 };
const request = new Request("https://sleevu.app/api/fx?variacao=1", { headers: { cookie: "teste" } });
const fonte = { USDBRL: { bid: "5.10" }, EURBRL: { bid: "6.30" } };

test("a borda consulta só o par fixo, sem dados do visitante, e compartilha a cotação", async (t) => {
  const cache = new Map();
  const antes = globalThis.caches;
  t.after(() => { if (antes) globalThis.caches = antes; else delete globalThis.caches; });
  globalThis.caches = { default: {
    match: async (k) => cache.get(k.url)?.clone(),
    put: async (k, v) => { cache.set(k.url, v); },
  } };
  const busca = t.mock.method(globalThis, "fetch", async () => Response.json(fonte));
  const chamadas = [];
  const resposta = await onRequestGet({ request, waitUntil: (p) => chamadas.push(p) });
  await Promise.all(chamadas);
  assert.equal(resposta.status, 200);
  assert.ok(!resposta.headers.has("access-control-allow-origin"));
  assert.match(resposta.headers.get("cache-control"), /max-age=300/);
  const json = await resposta.json();
  assert.deepEqual(json.r, r);
  assert.ok(json.t > 0);
  const outra = await onRequestGet({ request: new Request("https://sleevu.app/api/fx") });
  assert.deepEqual(await outra.json(), json);
  assert.equal(busca.mock.callCount(), 1);
  const [url, opts] = busca.mock.calls[0].arguments;
  assert.equal(url, "https://economia.awesomeapi.com.br/last/USD-BRL,EUR-BRL");
  assert.equal(opts.headers, undefined);
});

test("429, rede fora, JSON quebrado, taxa absurda ou parcial acionam a reserva", async (t) => {
  const busca = t.mock.method(globalThis, "fetch");
  for (const caso of [
    () => new Response(null, { status: 429 }), () => { throw new Error("rede"); },
    () => new Response("inválido"), () => Response.json({ ...fonte, EURBRL: { bid: "600" } }),
    () => Response.json({ USDBRL: fonte.USDBRL }),
  ]) {
    busca.mock.mockImplementation(async () => caso());
    const resposta = await onRequestGet({ request });
    assert.equal(resposta.status, 204);
    assert.equal(resposta.body, null);
  }
});

function cliente() {
  const localStorage = makeLocalStorage({});
  const sb = loadShared("window.__test = { loadFxRates, fxIdade };", { localStorage });
  sb.location.hostname = "sleevu.app";
  return { sb, localStorage, ...sb.__test };
}

test("site usa a mesma origem, aceita a cotação ao vivo e conserva o cache por 24h", async () => {
  const { sb, loadFxRates, localStorage } = cliente();
  const urls = [];
  const t = Date.now() - 5000;
  sb.fetch = async (url) => { urls.push(url); return Response.json({ t, r }); };
  assert.deepEqual(await loadFxRates(), r);
  assert.deepEqual(await loadFxRates(), r);
  assert.deepEqual(urls, ["/api/fx"]);
  assert.deepEqual(JSON.parse(localStorage.getItem("tcg-fx-brl-v1")), { t, r });
});

test("uma reserva antiga fica disponível sem virar cotação de hoje, mesmo offline", async () => {
  for (const offline of [true, false]) {
    const { sb, loadFxRates, fxIdade, localStorage } = cliente();
    const urls = [];
    const idade = 30 * 3600000;
    const t = Date.now() - idade;
    sb.fetch = async (url) => {
      urls.push(url);
      if (url === "data/fx.generated.json") return Response.json({ t, r });
      if (offline) throw new Error("offline");
      return new Response(null, { status: 204 });
    };
    assert.deepEqual({ ...await loadFxRates() }, r);
    assert.deepEqual(urls, ["/api/fx", "data/fx.generated.json"]);
    assert.equal(JSON.parse(localStorage.getItem("tcg-fx-brl-v1")).t, t);
    assert.ok(fxIdade() >= idade);
  }
});

test("a consulta direta é exclusiva do servidor estático de desenvolvimento", async () => {
  for (const modo of ["site", "app", "dev"]) {
    const { sb, loadFxRates } = cliente();
    sb.SLEEVU = { manifest: modo === "site" };
    if (modo === "app") sb.SLEEVU_APP = { origem: "https://sleevu.app" };
    const urls = [];
    sb.fetch = async (url) => {
      urls.push(url);
      return Response.json(modo === "dev" ? fonte : { t: Date.now(), r });
    };
    assert.deepEqual({ ...await loadFxRates() }, r);
    assert.deepEqual(urls, [modo === "dev" ? "https://economia.awesomeapi.com.br/last/USD-BRL,EUR-BRL" : "/api/fx"]);
  }
});

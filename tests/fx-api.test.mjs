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
  assert.equal(json.fonte, "awesomeapi");
  assert.ok(json.t > 0);
  const outra = await onRequestGet({ request: new Request("https://sleevu.app/api/fx") });
  assert.deepEqual(await outra.json(), json);
  assert.equal(busca.mock.callCount(), 1);
  const [url, opts] = busca.mock.calls[0].arguments;
  assert.equal(url, "https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL");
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

test("site usa a mesma origem, aceita a cotação ao vivo e reaproveita a cotação recente", async () => {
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

const segunda = (rates = { BRL: "5.4", EUR: "0.9" }) => Response.json({ data: { currency: "USD", rates } });

test("429 na principal: usa uma cotação cruzada consistente sem repassar a chave", async (t) => {
  const busca = t.mock.method(globalThis, "fetch", async (url) => url.includes("awesomeapi")
    ? new Response(null, { status: 429 }) : segunda());
  const res = await onRequestGet({ request, env: { AWESOMEAPI_KEY: "chave-ficticia" } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-fx-awesome"), "http-429");
  assert.match(res.headers.get("cache-control"), /max-age=300/);
  const json = await res.json();
  assert.equal(json.fonte, "coinbase");
  assert.deepEqual(json.r, { USD: 5.4, EUR: 6 });
  assert.equal(busca.mock.callCount(), 2);
  const [a, b] = busca.mock.calls.map((c) => c.arguments);
  assert.deepEqual(a[1].headers, { "x-api-key": "chave-ficticia" });
  assert.equal(a[1].redirect, "manual");
  assert.equal(b[0], "https://api.coinbase.com/v2/exchange-rates?currency=USD");
  assert.equal(b[1].headers, undefined);
  assert.equal(b[1].redirect, "manual");
  assert.ok(!JSON.stringify(json).includes("chave-ficticia"));
});

test("o Pages rejeita redirecionamentos sem seguir o destino ou transmitir a chave", async (t) => {
  const busca = t.mock.method(globalThis, "fetch", async (_, opts) => {
    // Workers com a compatibilidade do site rejeitam "error" antes da rede.
    if (opts.redirect !== "manual") throw new TypeError("redirect");
    return Response.redirect("https://exemplo.invalid/destino", 302);
  });
  const res = await onRequestGet({ request, env: { AWESOMEAPI_KEY: "chave-ficticia" } });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("x-fx-awesome"), "http-302");
  assert.equal(res.headers.get("x-fx-coinbase"), "http-302");
  assert.deepEqual(busca.mock.calls.map(({ arguments: [url] }) => new URL(url).hostname),
    ["economia.awesomeapi.com.br", "api.coinbase.com"]);
});

test("rede, JSON inválido e resposta parcial não misturam valores entre as fontes", async (t) => {
  const busca = t.mock.method(globalThis, "fetch");
  for (const falha of [
    () => { throw new Error("indisponível"); }, () => new Response("não é JSON"),
    () => Response.json({ USDBRL: { bid: "6.99" } }),
  ]) {
    busca.mock.mockImplementation(async (url) => url.includes("awesomeapi") ? falha() : segunda());
    const res = await onRequestGet({ request });
    assert.deepEqual((await res.json()).r, { USD: 5.4, EUR: 6 });
  }
});

test("se falta uma moeda, a base é outra ou a taxa é absurda, conserva a reserva offline", async (t) => {
  const busca = t.mock.method(globalThis, "fetch");
  for (const alt of [
    () => segunda({ BRL: 5.4 }), () => segunda({ BRL: 5.4, EUR: 0 }), () => segunda({ BRL: 5.4, EUR: 20 }),
    () => Response.json({ data: { currency: "BRL", rates: { BRL: 5.4, EUR: 0.9 } } }),
  ]) {
    busca.mock.mockImplementation(async (url) => url.includes("awesomeapi") ? new Response(null, { status: 500 }) : alt());
    const res = await onRequestGet({ request });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("x-fx-coinbase"), "invalida");
    assert.match(res.headers.get("cache-control"), /max-age=60/);
  }
});

test("timeout real da primeira fonte deixa tempo para a segunda", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    if (!url.includes("awesomeapi")) return segunda();
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  });
  const res = await onRequestGet({ request });
  assert.equal(res.headers.get("x-fx-awesome"), "timeout");
  assert.equal((await res.json()).fonte, "coinbase");
});

test("após cinco minutos a tela abre do cache e atualiza a taxa sem duplicar o pedido do preview", async () => {
  const t = Date.now() - 6 * 60000;
  const localStorage = makeLocalStorage({ "tcg-fx-brl-v1": JSON.stringify({ t, r: { USD: 4, EUR: 5 } }) });
  const sb = loadShared("window.__test = { loadFxRates, fetchFxRatesBRL, convertMoney };", { localStorage });
  let responde, pedidos = 0, eventos = 0;
  sb.fetch = () => new Promise((resolve) => { pedidos++; responde = resolve; });
  sb.document.dispatchEvent = () => eventos++;
  const api = sb.__test;
  assert.equal((await api.loadFxRates()).USD, 4);
  const detalhe = api.fetchFxRatesBRL();
  assert.equal(pedidos, 1);
  responde(Response.json({ t: Date.now(), r, fonte: "coinbase" }));
  await detalhe;
  assert.equal(api.convertMoney(1, "USD", "BRL"), r.USD);
  assert.equal(api.convertMoney(1, "EUR", "BRL"), r.EUR);
  assert.equal(eventos, 1);
  assert.equal((await api.loadFxRates()).USD, r.USD);
  assert.equal(pedidos, 1);
});

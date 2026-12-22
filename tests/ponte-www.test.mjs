// Fase 4A: o que ficou no www.sleevu.app vem pro sleevu.app uma vez, sem
// perder nem duplicar carta. Roda o src/junta-www.js de verdade em cima do
// shared.js inteiro (a bancada do sync), com a ponte falsa: o teste responde
// como o functions/ponte.js responderia. A ponte em si, num navegador com dois
// endereços, foi conferida à mão no ensaio da PR.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { montaApp, comSessao, PENDENCIA, UID } from "./lib/app-sync.mjs";
import { onRequestGet } from "../functions/ponte.js";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const JUNTA = ler("src/junta-www.js");
const FEITO = "sleevu-www-v1", VISTO = "tcg-sync-visto-v1";
const WWW = "http://www.localhost";
const COL = "tcg-collector-pokemon-collection-v3", META = "tcg-collector-pokemon-collection-meta-v1";
const j = (v) => JSON.stringify(v);
const le = (app, k) => JSON.parse(app.ls.getItem(k) || "null");

// Abre a página e responde como a ponte. `la` = o localStorage do www.
async function abre(app, la, { fotos = [], origem = WWW } = {}) {
  const pedidos = [];
  let quadro = null;
  const criar = app.sandbox.document.createElement;
  const doBody = app.sandbox.document.body.appendChild;
  app.sandbox.document.createElement = (tag) => {
    if (tag !== "iframe") return criar(tag);
    quadro = { ouve: {}, setAttribute() {}, addEventListener(t, f) { this.ouve[t] = f; }, remove() { this.saiu = true; }, contentWindow: { postMessage: (m, destino) => pedidos.push({ m, destino }) } };
    return quadro;
  };
  app.sandbox.document.body.appendChild = (el) => (el === quadro ? el : doBody(el));
  vm.runInContext(JUNTA, app.sandbox, { filename: "junta-www.js" });
  if (!quadro) return { quadro, pedidos };
  quadro.ouve.load();
  const chaves = {};
  for (const k of pedidos[0].m.sleevuPede) if (k in la) chaves[k] = la[k];
  app.dispara("message", { origin: origem, source: quadro.contentWindow, data: { sleevuPonte: chaves, fotos } });
  await app.espera();
  return { quadro, pedidos };
}

test("coleção sem conta do www aparece aqui, e a marca impede a segunda vez", async () => {
  const app = montaApp({});
  const { quadro, pedidos } = await abre(app, { [COL]: j({ "base1-4": { Holo: { NM: 2 } } }), [META]: j({ mod: { "base1-4": 1000 }, del: {} }) });
  assert.equal(quadro.src, WWW + "/ponte");
  assert.equal(pedidos[0].destino, WWW, "o pedido só vai pro www");
  assert.deepEqual(le(app, COL), { "base1-4": { Holo: { NM: 2 } } });
  assert.ok(app.ls.getItem(FEITO));
  assert.ok(quadro.saiu, "o iframe sai da página");
  assert.equal((await abre(app, {})).quadro, null, "com a marca, nem abre a ponte");
});

test("carta nos dois lados: fica a maior quantidade, e repetir não duplica", async () => {
  const la = {
    [COL]: j({ a: { Normal: { NM: 1 } }, b: { Foil: { NM: 1 } } }),
    [META]: j({ mod: { a: 9e12, b: 9e12 }, del: { c: 9e12 } }) // tudo "mais novo" que aqui
  };
  const app = montaApp({ seed: {
    [COL]: j({ a: { Normal: { NM: 3 } }, b: { Normal: { NM: 1 } }, c: { Normal: { NM: 1 } } }),
    [META]: j({ mod: { a: 5, b: 5, c: 5 }, del: {} })
  } });
  await abre(app, la);
  const certo = { a: { Normal: { NM: 3 } }, b: { Normal: { NM: 1 }, Foil: { NM: 1 } }, c: { Normal: { NM: 1 } } };
  assert.deepEqual(le(app, COL), certo, "nem a data nem o apagado de lá mandam aqui");
  app.ls.removeItem(FEITO);
  await abre(app, la);
  assert.deepEqual(le(app, COL), certo);
});

test("pastas, vendas, slabs, itens manuais e favoritos somam em vez de o mais novo vencer", async () => {
  const P = "tcg-collector-collection-folders-v1", V = "tcg-collector-collection-sales-v1", G = "tcg-collector-collection-graded-v1", M = "tcg-collector-manual-items-v1", F = "tcg-collector-favorites-v1";
  const app = montaApp({ seed: {
    [P]: j({ folders: [{ id: "f1", name: "Aqui" }], assign: { a: "f1" }, order: { __none__: ["x"] }, updatedAt: 9 }),
    [G]: j({ items: { g1: { n: 1 } }, order: ["g1"], updatedAt: 9 }),
    [M]: j({ items: { m1: { n: "caixa" } }, order: ["m1"], updatedAt: 9 }),
    [F]: j([25]), "tcg-collector-favorites-meta-v1": j({ updatedAt: 9 })
  } });
  await abre(app, {
    [P]: j({ folders: [{ id: "f2", name: "La" }], assign: { a: "f2", b: "f2" }, order: { __none__: ["x", "y"] }, updatedAt: 99 }),
    [V]: j({ sales: { s1: { p: 1 } }, order: ["s1"], groups: [], updatedAt: 99 }),
    [G]: j({ items: { g2: { n: 2 } }, order: ["g2"], updatedAt: 1 }),
    [M]: j({ items: { m2: { n: "lata" } }, order: ["m2"], updatedAt: 99 }),
    [F]: j([6, 25]), "tcg-collector-favorites-meta-v1": j({ updatedAt: 99 })
  });
  const p = le(app, P);
  assert.deepEqual(p.folders.map((f) => f.id), ["f1", "f2"]);
  assert.deepEqual(p.assign, { a: "f1", b: "f2" });
  assert.deepEqual(p.order.__none__, ["x", "y"]);
  assert.deepEqual(Object.keys(le(app, V).sales), ["s1"]);
  assert.deepEqual(le(app, G).order, ["g1", "g2"]);
  assert.deepEqual(le(app, M).order, ["m1", "m2"]);
  assert.deepEqual(le(app, F), [25, 6]);
});

test("com conta aqui, as cartas do www sobem pra ela", async () => {
  const app = montaApp({ seed: comSessao() });
  await app.espera();
  await abre(app, { [COL]: j({ "base1-4": { Holo: { NM: 1 } } }), "tcg-collector-onepiece-collection-v3": j({ "op-1": { Normal: { NM: 1 } } }) });
  assert.equal(app.pendencia().u, UID);
  assert.ok(app.pendencia().g.includes("onepiece"));
});

test("cartas de uma conta: em dia não remescla; devendo só entra na mesma conta", async () => {
  const daConta = { [COL]: j({ velha: { Normal: { NM: 1 } } }), [META]: j({ mod: { velha: 5 }, del: {} }), [VISTO]: j({ u: "u-www", g: {} }) };
  const emDia = montaApp({});
  await abre(emDia, daConta);
  assert.equal(emDia.ls.getItem(COL), null, "a nuvem já tem: chega pelo sync");
  assert.ok(emDia.ls.getItem(FEITO));

  const deve = { ...daConta, [PENDENCIA]: j({ u: "u-www", g: ["pokemon"] }) };
  const semConta = montaApp({});
  await abre(semConta, deve);
  assert.ok(le(semConta, COL).velha);
  assert.equal(le(semConta, VISTO).u, "u-www", "o aparelho passa a ser da dona das cartas");

  const outra = montaApp({ seed: { [VISTO]: j({ u: "u-outra", g: {} }) } });
  await abre(outra, deve);
  assert.equal(outra.ls.getItem(COL), null, "cartas de uma conta não entram na outra");
  assert.equal(outra.ls.getItem(FEITO), null, "e fica pra quando for a conta certa");
});

test("o que falhou não ganha a marca: sem espaço, sem as fotos, ou de outra origem", async () => {
  const la = { [COL]: j({ "base1-4": { Holo: { NM: 2 } } }) };
  const cheio = montaApp({ cota: 10 });
  await abre(cheio, la);
  assert.equal(cheio.ls.getItem(FEITO), null);
  const semFoto = montaApp({});
  await abre(semFoto, la, { fotos: null });
  assert.equal(semFoto.ls.getItem(FEITO), null);
  const estranho = montaApp({});
  await abre(estranho, la, { origem: "https://outro.example" });
  assert.equal(estranho.ls.getItem(COL), null);
  assert.equal(estranho.ls.getItem(FEITO), null);
});

test("ajustes do www só valem onde aqui não há escolha (e o consentimento vem)", async () => {
  const app = montaApp({ seed: { "tcg-collector-theme-v1": "dark" } });
  await abre(app, { "tcg-collector-theme-v1": "light", "sleevu-consent-v1": j({ analytics: false }) });
  assert.equal(app.ls.getItem("tcg-collector-theme-v1"), "dark");
  assert.deepEqual(le(app, "sleevu-consent-v1"), { analytics: false });
});

test("a ponte: só no www, só pro sleevu.app, sem sessão e fora do índice", async () => {
  const r = onRequestGet({ request: new Request("https://www.sleevu.app/ponte") });
  const html = await r.text();
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy"), /frame-ancestors https:\/\/sleevu\.app;/);
  assert.equal(r.headers.get("x-frame-options"), null, "X-Frame-Options barraria o iframe");
  assert.equal(r.headers.get("x-robots-tag"), "noindex");
  const apex = onRequestGet({ request: new Request("https://sleevu.app/ponte") });
  assert.equal(apex.status, 302);
  assert.equal(apex.headers.get("location"), "https://sleevu.app/");
  // As chaves que a ponte entrega cobrem as que o outro lado pede.
  const pode = new RegExp(html.match(/PODE = \/(.+)\/;/)[1]);
  const { pedidos } = await abre(montaApp({}), {});
  for (const k of pedidos[0].m.sleevuPede) assert.match(k, pode);
  for (const k of ["tcg-supabase-session-v1", "sleevu-ultima-conta-v1"]) assert.doesNotMatch(k, pode);
  assert.ok(!html.includes("__name"), "script como texto: o empacotador não mexe nele");
});

test("a CSP do site deixa abrir a ponte, e o shared.js só a pede no sleevu.app", () => {
  assert.match(ler("_headers"), /frame-src[^;]* https:\/\/www\.sleevu\.app/);
  assert.match(ler("src/shared.js"), /location\.hostname === "sleevu\.app" && !localStorage\.getItem\("sleevu-www-v1"\)/);
});

// De quem a carta herda a cotação (25/12/2026). A em português herda da inglesa
// de propósito: é a mesma carta, com o mesmo set e o mesmo número. A japonesa
// herdava também, e no Neo 4 isso dava o preço de OUTRA carta: o set japonês
// divide o setId com o Neo Destiny e tem numeração própria, e da 100 em diante
// (sem zero à esquerda) os ids coincidem. A neo4-107-ja (ロケット団の暗躍, comum)
// aparecia por US$ 4.899,98, que é o Shining Charizard.
//
// A régua mora em três cópias (cliente, borda, build). Aqui se trava que as três
// dizem o mesmo e que cada lugar que mostra preço obedece: a tela, a coleção e a
// busca (borda), a soma do set no manifest, os chunks de preço e o histórico.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";
import { basePricingId as daBorda, idsComBase } from "../functions/api/_search-sql.js";
import { basePricingId as doBuild, setManifestMeta } from "../scripts/lib/sync-common.mjs";
import { montaFragmentos } from "../scripts/lib/history-shards.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const chunk = (lang, setId) => JSON.parse(readFileSync(join(raiz, "data", "sets", lang, `${setId}.json`), "utf8"));

function cliente(pricing) {
  const ls = makeLocalStorage({ "tcg-collector-currency-v1": "USD" });
  const sb = loadShared("window.__test = { basePricingId, cardValue, gradedValue, fillPrints };", { localStorage: ls });
  sb.window.TCG_PRICING = pricing;
  return { sb, api: sb.window.__test };
}

// O preço da inglesa, como estava em produção no dia do conserto.
const SHINING = { u: 4899.98, v: { "1st Edition": 6750.49, Holo: 4899.98 }, g: { 10: { s: 22156, n: 29 } } };

test("as três cópias da régua: a -pt cai na inglesa, a japonesa e a chinesa ficam nelas mesmas", () => {
  const { api } = cliente({});
  const esperado = {
    "sv03.5-198-pt": "sv03.5-198",
    "sv03.5-198": "sv03.5-198",
    "neo4-107-ja": "neo4-107-ja",
    "MBG-003-ja": "MBG-003-ja",
    "SV1S-001-zh-tw": "SV1S-001-zh-tw",
    "SV1S-001-zh-cn": "SV1S-001-zh-cn",
    "op-544523": "op-544523",
    "": ""
  };
  for (const [id, base] of Object.entries(esperado)) {
    assert.equal(api.basePricingId(id), base, `cliente em "${id}"`);
    assert.equal(daBorda(id), base, `borda em "${id}"`);
    assert.equal(doBuild(id), base, `build em "${id}"`);
  }
});

test("a colisão existe no catálogo, e nenhuma japonesa do Neo 4 herda da inglesa", () => {
  const en = new Map(chunk("en", "neo4").map((c) => [c.id, c.name]));
  const ja = chunk("ja", "neo4");
  const colidem = ja.filter((c) => en.has(c.id.replace(/-ja$/, "")));
  // Se um dia a TCGdex renumerar o set e a lista zerar, este teste perde o sentido.
  assert.ok(colidem.some((c) => c.id === "neo4-107-ja"), "a 107 japonesa divide o número com a inglesa");
  assert.equal(en.get("neo4-107"), "Shining Charizard");
  for (const c of ja) assert.equal(en.has(doBuild(c.id)), false, `${c.id} herdaria de "${en.get(doBuild(c.id))}"`);
  // E toda carta em português do catálogo continua achando a inglesa dela.
  const pt = chunk("pt", "sv03.5"), en151 = new Set(chunk("en", "sv03.5").map((c) => c.id));
  assert.ok(pt.length > 150);
  for (const c of pt) assert.ok(en151.has(doBuild(c.id)), `${c.id} ficou sem a inglesa`);
});

test("tela: a japonesa sem cotação fica sem preço; a portuguesa segue com o da inglesa", () => {
  const { api } = cliente({ "neo4-107": SHINING, "sv03.5-198": { u: 12.5 } });
  const ja = { id: "neo4-107-ja", variants: ["Normal"], game: "pokemon" };
  const pt = { id: "sv03.5-198-pt", variants: ["Normal"], game: "pokemon" };
  assert.equal(api.cardValue(ja, "Normal", null).value, 0);
  assert.equal(api.cardValue(ja, "Normal", null).source, null);
  assert.equal(api.gradedValue(ja, "psa", "10").value, 0, "nem a cotação graduada");
  assert.equal(api.cardValue(pt, "Normal", null).value, 12.5);
  assert.equal(api.gradedValue({ id: "neo4-107-pt" }, "psa", "10").value, 22156, "a -pt herda a graduada também");
  // Com cotação própria, a japonesa mostra a dela mesmo com a inglesa carregada.
  const { api: comPropria } = cliente({ "neo4-107": SHINING, "neo4-107-ja": { u: 4.4 } });
  assert.equal(comPropria.cardValue(ja, "Normal", null).value, 4.4);
});

test("coleção e busca: a borda não busca a cotação da inglesa pra japonesa", () => {
  assert.deepEqual(idsComBase(["neo4-107-ja"]), ["neo4-107-ja"]);
  assert.deepEqual(idsComBase(["sv03.5-198-pt"]), ["sv03.5-198-pt", "sv03.5-198"]);
});

test("build: a soma do set e o fragmento do histórico", () => {
  const pricing = { "neo4-107": SHINING, "sv03.5-198": { u: 12.5 } };
  const set = (id, language) => [{ id, setId: id.split("-")[0], set: "X", number: "1", language, variants: ["Normal"] }];
  const ja = setManifestMeta(set("neo4-107-ja", "ja"), pricing);
  assert.equal(ja.vu, undefined, "o valor do set japonês não soma o Shining Charizard");
  assert.equal(ja.vn, 1);
  assert.equal(setManifestMeta(set("sv03.5-198-pt", "pt"), pricing).vu, 12.5);

  // Set japonês sozinho: em produção o en/neo4 cai no mesmo fragmento (o setId é
  // o mesmo) e leva a série dela, mas pela carta inglesa.
  const r = montaFragmentos({
    hist: { d: ["2026-12-25"], c: { "neo4-107": { s: "u", p: [4899.98] }, "sv03.5-198": { s: "u", p: [12.5] } } },
    deltas: null, graded: null, basePricingId: doBuild,
    idsPorSet: new Map([["neo4", new Set(["neo4-107-ja"])], ["sv03.5", new Set(["sv03.5-198-pt"])]])
  });
  assert.deepEqual(Object.keys(Object.assign({}, ...r.fragmentos.map((f) => f.c))), ["sv03.5-198"]);
});

test("outras impressões: a -pt some na linha da inglesa; a japonesa de mesmo número tem a dela", async () => {
  const { sb, api } = cliente({});
  const lista = { innerHTML: "" };
  const box = { isConnected: true, hidden: true, querySelector: () => lista };
  sb.document.querySelector = (s) => (s === "#cardPreviewModal [data-preview-prints]" ? box : null);
  const linha = (i, s) => ({ i, n: "Miracle", s, u: "107", g: "pokemon", d: "2001-04-20" });
  sb.fetch = async () => ({ ok: true, json: async () => ({ c: [
    linha("neo4-107-pt", "Neo PT"), linha("neo4-107", "Neo EN"), linha("neo4-107-ja", "Neo JA")
  ] }) });
  const linhas = async (id) => {
    await api.fillPrints({ id, name: "Miracle", game: "pokemon" });
    return [...lista.innerHTML.matchAll(/<(a|span) class="preview-print( is-current)?".*?<span class="print-set">([^<]*)</g)]
      .map((m) => m[3] + (m[2] ? " (aberta)" : ""));
  };
  assert.deepEqual((await linhas("neo4-107-pt")).sort(), ["Neo EN (aberta)", "Neo JA"]);
  assert.deepEqual((await linhas("neo4-107-ja")).sort(), ["Neo EN", "Neo JA (aberta)"]);
  // Sem scan, só EN e PT têm espelho na pokemontcg.io: arte inglesa na japonesa é a carta errada.
  assert.equal(box.hidden, false);
});

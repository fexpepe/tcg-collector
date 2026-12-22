// Perfil público com logo do set e número da Pokédex (2026-12-22).
//
// Coleção e Vendas montam o perfil com as cartas da borda (/api/collection), e
// essas linhas não trazem setLogo, setSymbol, dexId nem pokemonName. O perfil
// saía com a inicial do nome no lugar do logo, e a carta japonesa ou chinesa
// virava um grupo só dela na aba Pokémon, sem número nem total.
//
// O que este arquivo guarda:
//  - o payload ENVIADO leva logo, símbolo, número e espécie (EN, JA e zh-tw);
//  - a edição do idioma manda: a PT não herda o logo da EN de mesmo id;
//  - quem tem o perfil privado não baixa nada;
//  - manifesto fora do ar não impede a publicação, e a próxima tenta de novo;
//  - carta que já vem completa (arquivos de set) não gera pedido e não muda.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";

const MANIFESTO = { sets: [
  { id: "xy8", language: "en", name: "BREAKthrough", total: 162, logo: "logo-en.png", symbol: "simb-en.png", release: "2015-11-04" },
  { id: "xy8", language: "pt", name: "Turbo Revolução", total: 162, symbol: "simb-pt.png" }
] };
const POKEDEX = [
  { dexId: 46, name: "Paras", cardIds: ["xy8-1", "xy8-1-pt"] },
  { dexId: 10, name: "Caterpie", cardIds: ["SV9-001-zh-tw"] },
  { dexId: 272, name: "Ludicolo", cardIds: ["ADV-10-ja"] }
];
const daBorda = (id, name, set, setId, language) => ({ id, name, set, setId, language, number: "1", game: "pokemon", variants: ["Normal"], image: "https://x/y.png" });
const EN = () => daBorda("xy8-1", "Paras", "BREAKthrough", "xy8", "en");
const PT = () => daBorda("xy8-1-pt", "Paras", "Turbo Revolução", "xy8", "pt");
const ZH = () => daBorda("SV9-001-zh-tw", "綠毛蟲", "對戰搭檔", "SV9", "zh-tw");
const JA = () => daBorda("ADV-10-ja", "ルンパッパ", "ADV", "ADV", "ja");

const dono = (cartas) => {
  const ids = new Set(cartas.map((c) => c.id));
  return { has: (id) => ids.has(id), variantTotal: (id, v) => (ids.has(id) && v === "Normal" ? 1 : 0), conditionBreakdown: () => [] };
};

function pagina({ isPublic = true, manifestoFora = () => false } = {}) {
  const sb = loadShared("", { publicacao: true, localStorage: makeLocalStorage({
    "tcg-supabase-session-v1": JSON.stringify({ access_token: "teste", ts: Date.now(), user: { id: "u" } }),
    "tcg-collector-profile-v1": JSON.stringify({ handle: "teste", isPublic })
  }) });
  sb.window.SLEEVU = { manifest: true };
  const pedidos = [], enviados = [];
  sb.fetch = async (url, req) => {
    url = String(url);
    if (url.includes("public_profiles")) {
      if (req.method === "POST") enviados.push(JSON.parse(req.body).data);
      return new Response(null, { status: 204 });
    }
    pedidos.push(url);
    if (url.endsWith("manifest.generated.js")) {
      return manifestoFora() ? new Response("", { status: 503 }) : new Response(`window.TCG_MANIFEST = ${JSON.stringify(MANIFESTO)};`);
    }
    if (url.endsWith("indexes-pokedex.generated.json")) return new Response(JSON.stringify(POKEDEX));
    return new Response("", { status: 404 });
  };
  return { pedidos, enviados, publica: (cartas) => sb.TCGShared.publishProfile(cartas, dono(cartas), {}, true) };
}

test("o perfil enviado leva logo, símbolo, número da Pokédex e espécie", async () => {
  const p = pagina();
  await p.publica([EN(), PT(), ZH(), JA()]);
  assert.equal(p.enviados.length, 1);
  const { setsMeta, collection } = p.enviados[0];
  assert.equal(setsMeta.BREAKthrough.lg, "logo-en.png");
  assert.equal(setsMeta.BREAKthrough.sy, "simb-en.png");
  assert.equal(setsMeta.BREAKthrough.rd, "2015-11-04");
  const porId = Object.fromEntries(collection.items.map((it) => [it.id, [it.dx, it.pk]]));
  assert.deepEqual(porId, {
    "xy8-1": [46, "Paras"], "xy8-1-pt": [46, "Paras"], "SV9-001-zh-tw": [10, "Caterpie"], "ADV-10-ja": [272, "Ludicolo"]
  });
  assert.deepEqual(p.pedidos.map((u) => u.split("/").pop()).sort(), ["indexes-pokedex.generated.json", "manifest.generated.js"]);
  // Na mesma visita a segunda publicação não pede os arquivos de novo.
  await p.publica([EN()]);
  assert.equal(p.enviados.length, 2);
  assert.equal(p.pedidos.length, 2);
});

test("a edição PT fica com o que é dela, sem herdar o logo da EN", async () => {
  const p = pagina();
  await p.publica([PT()]);
  const meta = p.enviados[0].setsMeta["Turbo Revolução"];
  assert.equal(meta.sy, "simb-pt.png");
  assert.equal(meta.lg, "");
});

test("perfil privado não baixa manifesto nem índice", async () => {
  const p = pagina({ isPublic: false });
  await p.publica([EN(), JA()]);
  assert.deepEqual(p.pedidos, []);
  assert.deepEqual(p.enviados, []);
});

test("manifesto fora do ar: publica mesmo assim, e a próxima tenta de novo", async () => {
  let fora = true;
  const p = pagina({ manifestoFora: () => fora });
  await p.publica([EN()]);
  assert.equal(p.enviados[0].setsMeta.BREAKthrough.lg, "");
  assert.equal(p.enviados[0].collection.items[0].dx, 46);
  fora = false;
  await p.publica([EN()]);
  assert.equal(p.enviados[1].setsMeta.BREAKthrough.lg, "logo-en.png");
});

test("carta completa dos arquivos de set não gera pedido e fica como veio", async () => {
  const p = pagina();
  await p.publica([{ ...EN(), setLogo: "a.png", setSymbol: "b.png", dexId: 46, pokemonName: "Paras" }]);
  assert.deepEqual(p.pedidos, []);
  assert.equal(p.enviados[0].setsMeta.BREAKthrough.lg, "a.png");
  assert.equal(p.enviados[0].collection.items[0].dx, 46);
});

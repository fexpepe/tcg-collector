// Imagem curada do Pokémon (assets/cards/pokemon/) e a imagem que cada carta
// leva no merge (scripts/lib/imagem-curada-pokemon.mjs).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PASTA_CURADAS, imagemDoMerge } from "../scripts/lib/imagem-curada-pokemon.mjs";
import { indiceDeCuradas } from "../scripts/lib/naruto-vintage-fontes.mjs";
import { confereReceita, medidaWebp } from "../scripts/lib/imagens-lojas.mjs";

const raiz = new URL("../", import.meta.url);
const ler = (p) => JSON.parse(readFileSync(new URL(p, raiz), "utf8"));
const TCGDEX_JA = "https://assets.tcgdex.net/ja/neo/neo4/001/high.png";
const TCGDEX_EN = "https://assets.tcgdex.net/en/neo/neo4/107/high.png";
const TCGPLAYER = "https://tcgplayer-cdn.tcgplayer.com/product/1_in_400x400.jpg";

test("a curada só preenche carta que a fonte deixa sem imagem", () => {
  const curada = "neo4-001-ja.webp";
  assert.equal(imagemDoMerge(TCGDEX_JA, { lang: "ja", curada, outra: TCGPLAYER }), TCGDEX_JA, "scan da fonte manda");
  assert.equal(imagemDoMerge("", { lang: "ja", curada, outra: TCGPLAYER }), PASTA_CURADAS + curada, "passa na frente do TCGplayer");
  assert.equal(imagemDoMerge(TCGDEX_JA, { lang: "ja", curada, semArte: new Set([TCGDEX_JA]) }), PASTA_CURADAS + curada, "URL que responde 404 é vazia");
});

test("a curada passa na frente do endereço do TCGplayer gravado no chunk", () => {
  // Set importado de lá (SVM): o endereço vem na carta, mas a foto não existe.
  assert.equal(imagemDoMerge(TCGPLAYER, { lang: "ja", curada: "SVM-001-ja.webp" }), PASTA_CURADAS + "SVM-001-ja.webp");
  assert.equal(imagemDoMerge(TCGPLAYER, { lang: "ja" }), TCGPLAYER, "sem curada, fica o que estava");
  assert.equal(imagemDoMerge(TCGPLAYER, { lang: "en", outra: TCGPLAYER }), TCGPLAYER);
});

test("SVM: cada carta com o nome impresso no número dela", () => {
  const por = new Map(ler("data/sets/ja/SVM.json").map((c) => [c.id, c]));
  const v = por.get("SVM-042-ja"), e = por.get("SVM-043-ja");
  assert.deepEqual([v.name, v.pokemonName, v.dexId, v.stage], ["Voltorb", "Voltorb", 100, "Basic"]);
  assert.deepEqual([e.name, e.pokemonName, e.dexId, e.stage], ["Electrode", "Electrode", 101, "Stage1"]);
  assert.equal(por.get("SVM-001-ja").image, PASTA_CURADAS + "SVM-001-ja.webp");
});

test("sem curada, a régua de antes: TCGplayer só no vazio, e a URL quebrada fica se não há outra", () => {
  assert.equal(imagemDoMerge("", { lang: "en", outra: TCGPLAYER }), TCGPLAYER);
  assert.equal(imagemDoMerge(TCGDEX_EN, { lang: "en", outra: TCGPLAYER }), TCGDEX_EN);
  assert.equal(imagemDoMerge(undefined, { lang: "en" }), "");
  assert.equal(imagemDoMerge(TCGDEX_EN, { lang: "en", semArte: new Set([TCGDEX_EN]) }), TCGDEX_EN);
});

test("o que um merge anterior gravou no chunk não conta como imagem da fonte", () => {
  assert.equal(imagemDoMerge(PASTA_CURADAS + "a-ja.webp", { lang: "ja", curada: "a-ja-v2.webp" }), PASTA_CURADAS + "a-ja-v2.webp");
  assert.equal(imagemDoMerge(PASTA_CURADAS + "a-ja.webp", { lang: "ja" }), "", "arquivo que saiu do repositório não deixa endereço quebrado");
});

test("carta japonesa não fica com a arte inglesa do mesmo número", () => {
  // neo4-107: ロケット団の暗躍 no Japão, Shining Charizard em inglês.
  assert.equal(imagemDoMerge(TCGDEX_EN, { lang: "ja", curada: "neo4-107-ja.webp" }), PASTA_CURADAS + "neo4-107-ja.webp");
  assert.equal(imagemDoMerge(TCGDEX_EN, { lang: "ja" }), "");
  assert.equal(imagemDoMerge(TCGDEX_EN, { lang: "pt" }), TCGDEX_EN, "em português a herança do inglês segue valendo");
  const merge = readFileSync(new URL("scripts/merge-catalogs.mjs", raiz), "utf8");
  assert.match(merge, /if \(lang === "en" \|\| lang === "ja"\) continue;/, "o fallback por idioma pula o japonês");
});

test("assets/cards/pokemon: todo arquivo é de uma carta do catálogo, na receita, com procedência", () => {
  const pasta = new URL("assets/cards/pokemon/", raiz);
  const idx = indiceDeCuradas(readdirSync(pasta));
  const lojas = ler("data/vintage/imagens-lojas.json");
  const porSet = new Map();
  const fotos = new Map();
  for (const [id, nome] of idx) {
    const set = id.slice(0, id.indexOf("-"));
    if (!porSet.has(set)) porSet.set(set, new Map(ler(`data/sets/ja/${set}.json`).map((c) => [c.id, c])));
    assert.ok(porSet.get(set).has(id), `${nome}: carta não existe`);
    assert.equal(confereReceita(medidaWebp(readFileSync(new URL(nome, pasta)))), "", nome);
    const p = lojas[id];
    assert.ok(p && p.loja === "suruga-ya" && p.titulo, `${id} sem procedência`);
    assert.ok(!fotos.has(p.foto), `${id} e ${fotos.get(p.foto)} com a mesma foto`);
    fotos.set(p.foto, id);
  }
  // Só as 8 que a loja não tem com foto ficam de fora dos sete sets.
  const faltam = [];
  for (const set of ["PMCG1", "PMCG3", "PMCG4", "neo1", "neo2", "neo4", "SVM"]) {
    for (const c of ler(`data/sets/ja/${set}.json`)) if (!idx.has(c.id)) faltam.push(c.id);
  }
  assert.deepEqual(faltam.sort(), ["PMCG1-097-ja", "PMCG1-098-ja", "PMCG1-099-ja", "PMCG1-100-ja", "PMCG1-101-ja", "PMCG1-102-ja", "PMCG4-063-ja", "SVM-066-ja"]);
});

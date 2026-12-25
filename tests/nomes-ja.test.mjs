// Nome IMPRESSO das cartas japonesas de 1996 a 2001 (scripts/lib/nomes-ja.mjs,
// tabela em scripts/data/pokemon-ja-nomes.json). A TCGdex traduziu esses nomes
// por máquina ("奇妙な" no lugar de ナゾノクサ) e o sync regrava o chunk com o
// nome dela em todo build completo: se a correção sair do caminho, o nome
// traduzido volta pro ar calado. É isso que está travado aqui.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { aplicaNomeImpresso } from "../scripts/lib/nomes-ja.mjs";
import { cacheCabeNoChunk } from "../scripts/lib/enrich-ja.mjs";
import { enderecosARegistrar } from "../scripts/lib/cartas-movidas.mjs";
import { agrupaPorSet, paginasDoJogo } from "../scripts/lib/paginas-de-set.mjs";
import { preparaParecida } from "../functions/_lib/slug-carta.js";
import { cardRows, palavras } from "../functions/api/_search-sql.js";

const raiz = new URL("../", import.meta.url);
const ler = (p) => JSON.parse(readFileSync(new URL(p, raiz), "utf8"));
const tabela = ler("scripts/data/pokemon-ja-nomes.json");
const cartas = Object.entries(tabela).filter(([id]) => id !== "_");
const NEO = { neo1: 96, neo2: 57, neo3: 57, neo4: 113 };

// Como a TCGdex manda (25/12/2026), só com os campos que o enriquecimento lê.
const crua = (id, name, number, extra) => ({
  id, name, pokemonName: name, category: "Pokemon", dexId: "", number, set: "S", setId: id.split("-")[0],
  setTotal: NEO[id.split("-")[0]] || 102, setSerieId: "neo", artist: "", rarity: "Common", language: "ja", image: "", variants: ["Normal"], ...extra
});
const CRUAS = () => [
  crua("neo1-001-ja", "奇妙な", "001", { dexId: 43 }),
  crua("neo1-005-ja", "ホッピップ", "005", { dexId: 187 }),
  crua("neo1-080-ja", "カードフリップゲーム", "080", { category: "Trainer" }),
  crua("neo2-025-ja", "d", "025", { dexId: 201 }),
  crua("neo4-005-ja", "Pineco", "005", { dexId: 204 }),
  crua("neo4-229-ja", "暗い猟犬", "229", { dexId: 229 }),
  crua("PMCG1-069-ja", "ハクリュー", "069", { dexId: 148 })
];
const IMPRESSOS = {
  "neo1-001-ja": ["ナゾノクサ", "001"], "neo1-005-ja": ["ハネッコ", "005"], "neo1-080-ja": ["カードめくりゲーム", "080"],
  "neo2-025-ja": ["アンノーンD", "025"], "neo4-005-ja": ["クヌギダマ", "005"], "neo4-229-ja": ["わるいヘルガー", "024"],
  "PMCG1-069-ja": ["ハクリュウ", "069"]
};

test("o enrich-ja troca o nome traduzido pelo impresso, com o chunk como a TCGdex manda", () => {
  // O script de verdade, numa cópia: é ele que o deploy roda depois do sync.
  const dir = mkdtempSync(join(tmpdir(), "nomes-ja-"));
  try {
    for (const p of ["scripts/enrich-ja.mjs", "scripts/lib", "functions/_lib", "scripts/data", "data/ja-enrich"]) {
      cpSync(fileURLToPath(new URL(p, raiz)), join(dir, p), { recursive: true });
    }
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    for (const l of ["en", "ja"]) mkdirSync(join(dir, "data/sets", l), { recursive: true });
    const porSet = new Map();
    for (const c of CRUAS()) porSet.set(c.setId, [...(porSet.get(c.setId) || []), c]);
    for (const [set, cs] of porSet) writeFileSync(join(dir, `data/sets/ja/${set}.json`), JSON.stringify(cs));
    execFileSync(process.execPath, [join(dir, "scripts/enrich-ja.mjs")], { stdio: "pipe" });
    const saida = new Map([...porSet.keys()].flatMap((s) => JSON.parse(readFileSync(join(dir, `data/sets/ja/${s}.json`), "utf8"))).map((c) => [c.id, c]));
    for (const [id, [nome, numero]] of Object.entries(IMPRESSOS)) {
      assert.equal(saida.get(id).name, nome, id);
      assert.equal(saida.get(id).number, numero, id);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("no deploy, o enrich-ja roda depois do sync da TCGdex e antes do merge", () => {
  const yml = readFileSync(new URL(".github/workflows/deploy.yml", raiz), "utf8");
  const [sync, nomes, merge] = ["node scripts/sync-tcgdex.mjs ja", "run: node scripts/enrich-ja.mjs", "run: node scripts/merge-catalogs.mjs"].map((s) => yml.indexOf(s));
  assert.ok(sync > 0 && nomes > sync && merge > nomes, `${sync} ${nomes} ${merge}`);
});

test("espécie: a cópia do nome vai junto, a já canonizada em inglês não se toca", () => {
  const [oddish] = CRUAS();
  assert.deepEqual(aplicaNomeImpresso(oddish, tabela), ["name", "pokemonName", "nameEn"]);
  assert.equal(oddish.pokemonName, "ナゾノクサ"); assert.equal(oddish.nameEn, "Oddish");
  assert.deepEqual(aplicaNomeImpresso(oddish, tabela), [], "idempotente");
  const publicada = crua("neo1-001-ja", "奇妙な", "001", { dexId: 43, pokemonName: "Oddish" });
  assert.deepEqual(aplicaNomeImpresso(publicada, tabela), ["name", "nameEn"]);
  assert.equal(publicada.pokemonName, "Oddish");
  // treinador: o merge não mexe no pokemonName dele, e a busca lê esse campo
  const treinador = CRUAS()[2];
  aplicaNomeImpresso(treinador, tabela);
  assert.equal(treinador.pokemonName, "カードめくりゲーム"); assert.equal(treinador.nameEn, "Card-Flip Game");
  // o "Nome em inglês" do Unown era a letra que a fonte deixou no nome
  const unown = Object.assign(CRUAS()[3], { nameEn: "d" });
  aplicaNomeImpresso(unown, tabela);
  assert.equal(unown.nameEn, "Unown [D]");
});

test("carta que a fonte trocou (Pokédex não bate) e carta fora da tabela ficam como vieram", () => {
  const trocada = crua("neo1-001-ja", "ピカチュウ", "001", { dexId: 25 });
  assert.equal(aplicaNomeImpresso(trocada, tabela), null);
  assert.equal(trocada.name, "ピカチュウ");
  const fora = crua("SV2a-001-ja", "フシギダネ", "001", { dexId: 1 });
  assert.deepEqual(aplicaNomeImpresso(fora, tabela), []);
});

test("a tabela cobre os quatro Neo inteiros, sem nome traduzido nem número repetido", () => {
  for (const [set, total] of Object.entries(NEO)) {
    const doSet = cartas.filter(([id]) => id.startsWith(set + "-"));
    assert.equal(doSet.length, total, set);
    const numeros = doSet.map(([id, c]) => c.numero || id.split("-")[1]);
    assert.equal(new Set(numeros).size, total, `${set}: número repetido`);
    assert.ok(doSet.every(([, c]) => c.en), `${set}: carta sem nome em inglês`);
  }
  // Só treinador e Unown levam letra latina na carta impressa.
  for (const [id, c] of cartas) {
    assert.match(c.ja, /[\u3041-\u30ff\u4e00-\u9fff]/, `${id}: ${c.ja}`);
    if (c.dex) assert.doesNotMatch(c.ja.replace(/^アンノーン[A-Z]$/, ""), /[A-Za-z]/, `${id}: ${c.ja}`);
  }
});

test("o nome da tabela é o do anúncio da foto, menos onde a carta impressa diz outra coisa", () => {
  const lojas = ler("data/vintage/imagens-lojas.json");
  // A foto manda sobre o título: espaço impresso, anotação do lojista, e as
  // duas 石版, que a loja separa pelo Pokémon e a carta não.
  const IMPRESSO = {
    "ポケモン図鑑HANDY505": "ポケモン図鑑 HANDY505", "新ポケモン図鑑HANDY808": "新ポケモン図鑑 HANDY808", "退化スプレーHYPER": "退化スプレー HYPER",
    "ラッキースタジアム(イマクニ)": "ラッキースタジアム", "遺跡の石版(カブトの石版)": "遺跡の石版 [カブト]", "遺跡の石版(プテラの石版)": "遺跡の石版 [プテラ]"
  };
  const doTitulo = (t) => {
    const n = t.replace(/^.*?：/, "").replace(/\((キラ|修正版|エラー版)\)/g, "").replace(/\s*LV\.\s*\d+\s*$/i, "").trim();
    return IMPRESSO[n] || n;
  };
  let conferidas = 0;
  for (const [id, c] of cartas) {
    if (!lojas[id] || lojas[id].lista !== "pokemon-ja-1996-2001") continue;
    assert.equal(c.ja, doTitulo(lojas[id].titulo), id);
    conferidas++;
  }
  assert.ok(conferidas >= 270, `só ${conferidas} conferidas`);
});

test("no catálogo versionado a tabela pega, e a página do wiki do Neo inglês segue recusada", () => {
  let aplicadas = 0;
  for (const set of new Set(cartas.map(([id]) => id.split("-")[0]))) {
    const chunk = ler(`data/sets/ja/${set}.json`);
    for (const c of chunk) if (tabela[c.id] && aplicaNomeImpresso(c, tabela)) aplicadas++;
    // A tabela põe nome inglês certo na carta: não pode bastar pra a Bulbapedia do
    // Neo Genesis (numeração inglesa) passar a caber e trocar artista e raridade.
    const cache = `data/ja-enrich/${set}.json`;
    if (set in NEO && existsSync(new URL(cache, raiz))) assert.equal(cacheCabeNoChunk(chunk, ler(cache)).cabe, false, set);
  }
  // Folga de propósito: carta que a TCGdex aposente ou renumere não pode deixar
  // o CI vermelho em toda PR (aconteceu com o Riftbound em 12/2026). Quem avisa
  // carta por carta é o log do enrich-ja.
  assert.ok(aplicadas >= cartas.length - 10, `só ${aplicadas} de ${cartas.length} cartas batem com o catálogo`);
});

test("endereço publicado com o nome antigo continua chegando na mesma carta", () => {
  // Como estão no ar em 25/12/2026: espécie em inglês, sem nameEn, e o
  // Houndoom com o nº 229 (o da Pokédex), que é o caso do registro.
  const noAr = [
    crua("neo4-229-ja", "暗い猟犬", "229", { dexId: 229, pokemonName: "Houndoom" }),
    crua("neo4-005-ja", "Pineco", "005", { dexId: 204, pokemonName: "Pineco" }),
    crua("neo4-023-ja", "ダークマグカルゴ", "023", { dexId: 219, pokemonName: "Magcargo" }),
    crua("neo4-104-ja", "拡大鏡", "104", { category: "Trainer" })
  ];
  const depois = noAr.map((c) => ({ ...c }));
  for (const c of depois) assert.ok(aplicaNomeImpresso(c, tabela).length, c.id);
  const [antes] = paginasDoJogo("pokemon", agrupaPorSet(noAr));
  const [hoje] = paginasDoJogo("pokemon", agrupaPorSet(depois));
  const r = enderecosARegistrar("pokemon", noAr, depois);
  const registro = { ...r.movidas, ...r.erradas };
  const parecida = preparaParecida(hoje.cards, hoje.slugsCartas);
  const slugDe = (p, id) => p.slugsCartas.get(id);
  assert.deepEqual(Object.values(registro), ["neo4-229-ja"]);
  let mudaram = 0;
  for (const c of noAr) {
    const antigo = slugDe(antes, c.id), novo = slugDe(hoje, c.id);
    assert.ok(antigo && novo, c.id);
    if (antigo === novo) continue;
    mudaram++;
    const registrado = registro[`${antes.url}/${antes.slug}/${antigo}`];
    assert.ok(registrado ? registrado === c.id : parecida(antigo) === novo, `${antigo} não chega em ${novo}`);
  }
  assert.equal(mudaram, 3, "Pineco fica; os outros três trocam de endereço");
  assert.equal(slugDe(hoje, "neo4-229-ja"), "dark-houndoom-024-113-jp");
});

test("a busca acha pelo nome impresso e pelo inglês, e não mais pelo traduzido", () => {
  const acha = (id, busca) => {
    const c = CRUAS().find((x) => x.id === id);
    aplicaNomeImpresso(c, tabela);
    const daCarta = new Set(cardRows("pokemon", c).words.map((w) => w.word));
    return palavras(busca).every((p) => daCarta.has(p));
  };
  for (const q of ["ナゾノクサ", "Oddish"]) assert.ok(acha("neo1-001-ja", q), q);
  assert.ok(!acha("neo1-001-ja", "奇妙な"));
  for (const q of ["わるいヘルガー", "Dark Houndoom", "024"]) assert.ok(acha("neo4-229-ja", q), q);
  assert.ok(!acha("neo4-229-ja", "暗い猟犬"));
});

// O `svpj` saiu do catálogo em 25/12/2026: era o `SV-P` japonês da TCGdex,
// importado da PokemonPriceTracker com id nosso em 30/06, dois meses antes de ela
// publicar o dela. Cada carta aparecia duas vezes na busca e nos sets, e a pessoa
// pode ter marcado qualquer uma das duas.
//
// Aqui é o catálogo e o de-para DE VERDADE: os 217 ids antigos levam à carta
// certa, e coleção, desejos, pastas, listas e decks continuam nela. A régua que
// achou os pares (foto e número) está no tests/set-supersede.test.mjs, e os
// links que levam o id, no tests/aposentados-borda.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";
import { jaImports, resolveMergedId } from "../scripts/lib/set-supersede.mjs";

const url = (f) => new URL(`../${f}`, import.meta.url);
const ler = (f) => JSON.parse(readFileSync(url(f), "utf8"));
const json = (x) => JSON.parse(JSON.stringify(x)); // objeto do sandbox é de outro realm
const MERGES = ler("data/card-id-merges.json");
const JA = new Map(ler("data/sets/ja/SV-P.json").map((c) => [c.id, c]));
const ZH = new Map(ler("data/sets/zh-tw/SV-P.json").map((c) => [c.id, c]));

// Os 217 números que o svpj tinha no dia em que saiu (o arquivo não existe mais).
const NUMEROS = "1-141 143 147-171 173-174 183-184 192-194 196-199 201-211 213-219 227 232 239 241-243 250 255 258-265 270-271 279 288-289"
  .split(" ").flatMap((f) => { const [a, b = a] = f.split("-").map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
const idVelho = (n) => `svpj-${String(n).padStart(3, "0")}-ja`;
const TAIPEI = "SV-P-057-zh-tw", PENNY = "SV-P-057-ja";

const EXPOR = "window.__test = { mergedCardId, mergedSetId, mergeData, remapIdsDeep };";

test("os 217 ids antigos levam cada um a uma carta que existe, de mesmo número", () => {
  assert.equal(NUMEROS.length, 217);
  const { __test: t } = loadShared(EXPOR);
  const destinos = new Set();
  for (const n of NUMEROS) {
    const velho = idVelho(n), novo = t.mergedCardId(velho);
    const carta = JA.get(novo) || ZH.get(novo);
    assert.ok(carta, `${velho} -> ${novo || "nada"}: não está no catálogo`);
    assert.equal(Number(String(carta.number).split("/")[0]), n, `${velho} -> ${novo}`);
    // O nome que só o svpj tinha: sem ele a busca por "Pikachu" perdia a carta.
    assert.match(carta.nameEn || "", /[a-z]/i, `${novo} sem nome em inglês`);
    assert.equal(resolveMergedId(velho, MERGES), novo, "a borda e os scripts dizem o mesmo que o app");
    destinos.add(novo);
  }
  assert.equal(destinos.size, 217, "duas antigas na mesma carta");
  assert.equal(t.mergedSetId("svpj"), "SV-P");
});

// A única que não é a do mesmo número no SV-P japonês: o TCGplayer guarda a promo
// em chinês da Pokémon Center de Taipei no grupo japonês, com o 057 da Penny.
test("a 057 era a Taipei's Pikachu, que é a carta em chinês, e não a Penny", () => {
  assert.equal(MERGES.cards["svpj-057-ja"], TAIPEI);
  assert.match(ZH.get(TAIPEI).nameEn, /Pikachu/);
  assert.doesNotMatch(JA.get(PENNY).nameEn || "", /Pikachu/);
  // O preço e a nota do produto dela seguem o mesmo caminho (TCGCSV e PPT).
  assert.equal(ler("data/tcgcsv-set-map.json").ja.produtos["587815"], TAIPEI);
});

test("o set saiu do catálogo e nenhum sync o traz de volta", () => {
  assert.equal(existsSync(url("data/sets/ja/svpj.json")), false);
  const { ativos, herdados } = jaImports(ler("data/tcgcsv-set-map.json"), MERGES);
  assert.equal(ativos.some((e) => e.setId === "svpj"), false, "o sync-ppt não o importa mais");
  assert.ok(herdados.some((e) => e.setId === "SV-P" && e.grupo === 23779), "e o grupo dele dá preço ao SV-P");
});

// O sync regrava o chunk com o que a TCGdex diz, em todo build completo: a promo
// em japonês e sempre como Normal. E o cache da PPT ainda traz o svpj inteiro. É
// o merge que devolve o nome e a versão, e que não deixa o set renascer.
test("o build seguinte: nome em inglês e versão voltam pra carta, e o svpj não", () => {
  const dir = mkdtempSync(join(tmpdir(), "set-repetido-"));
  const grava = (f, corpo) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), JSON.stringify(corpo)); };
  try {
    for (const f of ["scripts/merge-catalogs.mjs", "scripts/lib", "functions/_lib", "src/shared.js", "data/card-id-merges.json", "data/tcgcsv-set-map.json"]) {
      cpSync(fileURLToPath(url(f)), join(dir, f), { recursive: true });
    }
    grava("package.json", { type: "module" });
    const crua = (id, name) => ({ id, name, pokemonName: name, category: "Pokemon", dexId: "", number: id.slice(5, 8), set: "SV-P", setId: "SV-P", language: "ja", image: "", variants: ["Normal"] });
    grava("data/sets/ja/SV-P.json", [crua("SV-P-003-ja", "ウインディ"), { ...crua("SV-P-004-ja", "ヘイラッシャ"), nameEn: "Dondozo da fonte" }, crua("SV-P-239-ja", "ポケモンセンターのお姉さん")]);
    grava("data/ppt-newcards.generated.json", NUMEROS.map((n) => ({ id: idVelho(n), name: "x", number: String(n), set: "SV-P Promotional Cards", setId: "svpj", language: "ja", image: "x", variants: ["Holo"], _new: true })));
    execFileSync(process.execPath, [join(dir, "scripts/merge-catalogs.mjs"), "ja"], { cwd: dir, stdio: "pipe" });
    assert.deepEqual(readdirSync(join(dir, "data/sets/ja")), ["SV-P.json"]);
    const saiu = JSON.parse(readFileSync(join(dir, "data/sets/ja/SV-P.json"), "utf8")).map((c) => [c.id, c.nameEn, c.variants]);
    assert.deepEqual(saiu, [
      ["SV-P-003-ja", "Arcanine", ["Holo"]],
      ["SV-P-004-ja", "Dondozo da fonte", ["Holo"]], // nome que a fonte já dá não se troca
      ["SV-P-239-ja", "Pokemon Center Lady", ["Normal"]]
    ]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("o endereço antigo das 217 está no registro do 301, cada um na carta certa", () => {
  const registro = ler("data/cartas-movidas.json");
  const doSet = Object.entries(registro).filter(([k]) => /^pokemon\/sv-p-promotional-cards\/.+-jp$/.test(k)).map(([, id]) => id);
  assert.deepEqual([...new Set(doSet)].sort(), NUMEROS.map((n) => resolveMergedId(idVelho(n), MERGES)).sort());
});

// ── O que a pessoa vê ───────────────────────────────────────────────────────
// SV-P-003 é das 64 que a TCGdex lista como Normal e só existem em Holo; a versão
// da SV-P-239 é a mesma nos dois. Conferido no de-para, que é nosso, e não no
// catálogo: a TCGdex pode mudar uma versão num dia qualquer.
const HOLO = ["svpj-003-ja", "SV-P-003-ja"], NORMAL = ["svpj-239-ja", "SV-P-239-ja"];

test("aparelho: tudo o que estava no id antigo segue na carta certa, em toda tela", () => {
  assert.deepEqual(MERGES.variants[HOLO[1]], ["Holo"]);
  assert.equal(MERGES.variants[NORMAL[1]], undefined);
  const localStorage = makeLocalStorage({
    "tcg-collector-pokemon-collection-v3": JSON.stringify({ [HOLO[0]]: { Holo: { NM: 2, SP: 1 } }, [NORMAL[0]]: { Normal: { NM: 4 } }, "svpj-057-ja": { Holo: { NM: 1 } } }),
    "tcg-collector-pokemon-collection-meta-v1": JSON.stringify({ mod: { [HOLO[0]]: 11, [NORMAL[0]]: 12, "svpj-057-ja": 13 }, del: {} }),
    "tcg-collector-pokemon-wishlist-v1": JSON.stringify({ "svpj-004-ja": ["Holo"] }),
    "tcg-collector-collection-costs-v1": JSON.stringify({ costs: { "svpj-003-ja|Holo": { v: 30, cur: "BRL" }, "svpj-057-ja|Holo": { v: 600, cur: "BRL" } } }),
    "tcg-collector-binders-all-v1": JSON.stringify({ binders: [{ id: "b1", slots: [{ cardId: "svpj-003-ja", variant: "Holo" }, { cardId: "svpj-057-ja", variant: "Holo" }] }] }),
    "tcg-collector-lists-all-v1": JSON.stringify({ lists: [{ id: "l1", game: "pokemon", entries: [{ id: "svpj-005-ja", v: "Holo", q: 2 }] }], deleted: {} }),
    // Graduada entra como Normal quando a versão não foi dita: a versão muda ANTES
    // do id, então a troca precisa valer também pelo id que saiu.
    "tcg-collector-collection-graded-v1": JSON.stringify({ order: ["g1"], items: { g1: { cardId: "svpj-005-ja", variant: "Normal", company: "PSA", grade: 10 } } }),
    "tcg-collector-decks-all-v1": JSON.stringify({ d1: { game: "pokemon", cards: [{ id: "svpj-006-ja", qty: 4 }] } }),
    "tcg-scan-lista-v1": JSON.stringify({ itens: [{ g: "pokemon", id: "svpj-001-ja", v: "Holo", q: 1, a: 0 }] })
  });
  const store = loadShared(EXPOR, { localStorage }).window.TCGShared.createCollectionStore("pokemon");
  assert.equal(store.getQuantity("SV-P-003-ja", "Holo", "NM"), 2);
  assert.equal(store.getQuantity("SV-P-003-ja", "Holo", "SP"), 1);
  assert.equal(store.getQuantity("SV-P-239-ja", "Normal", "NM"), 4);
  assert.equal(store.getQuantity(TAIPEI, "Holo", "NM"), 1);
  assert.equal(store.has(PENNY), false, "quem tinha a Taipei's Pikachu não ganha a Penny");
  assert.equal(store.totalQuantity(), 8);
  const d = localStorage._dump(), le = (k) => JSON.parse(d[k]);
  assert.deepEqual(le("tcg-collector-pokemon-collection-meta-v1"), { mod: { "SV-P-003-ja": 11, "SV-P-239-ja": 12, [TAIPEI]: 13 }, del: {} });
  assert.deepEqual(le("tcg-collector-pokemon-wishlist-v1"), { "SV-P-004-ja": ["Holo"] });
  // A chave de custo é "id|versão": a da 057 tem de achar a exceção, não o prefixo.
  assert.deepEqual(le("tcg-collector-collection-costs-v1"), { costs: { "SV-P-003-ja|Holo": { v: 30, cur: "BRL" }, [`${TAIPEI}|Holo`]: { v: 600, cur: "BRL" } } });
  assert.deepEqual(le("tcg-collector-binders-all-v1").binders[0].slots, [{ cardId: "SV-P-003-ja", variant: "Holo" }, { cardId: TAIPEI, variant: "Holo" }]);
  assert.deepEqual(le("tcg-collector-lists-all-v1").lists[0].entries, [{ id: "SV-P-005-ja", v: "Holo", q: 2 }]);
  assert.deepEqual(le("tcg-collector-collection-graded-v1").items.g1, { cardId: "SV-P-005-ja", variant: "Holo", company: "PSA", grade: 10 });
  assert.deepEqual(le("tcg-collector-decks-all-v1").d1.cards, [{ id: "SV-P-006-ja", qty: 4 }]);
  assert.equal(le("tcg-scan-lista-v1").itens[0].id, "SV-P-001-ja");
  const sobrou = Object.entries(d).filter(([k, v]) => k !== "tcg-collector-id-merges-v1" && v.includes("svpj-"));
  assert.deepEqual(sobrou, []);
});

// A condição do Fernando de 28/11/2026: "fica a maior quantidade, não soma". Os
// dois ids eram a mesma carta na tela, uma como Holo e a outra como Normal.
test("marcou a mesma carta nos dois: fica a maior quantidade de cada condição, sem somar", () => {
  const colecao = {
    "svpj-003-ja": { Holo: { NM: 2, SP: 1 } }, "SV-P-003-ja": { Normal: { NM: 3 } },
    "SV-P-239-ja": { Normal: { NM: 1 } }, "svpj-239-ja": { Normal: { NM: 1 } },
    "svpj-057-ja": { Holo: { NM: 1 } }, [TAIPEI]: { Normal: { NM: 1 } }, [PENNY]: { Normal: { NM: 5 } }
  };
  const quer = {
    "SV-P-003-ja": { Holo: { NM: 3, SP: 1 } }, "SV-P-239-ja": { Normal: { NM: 1 } },
    [TAIPEI]: { Holo: { NM: 1 } }, [PENNY]: { Normal: { NM: 5 } }
  };
  const localStorage = makeLocalStorage({
    "tcg-collector-pokemon-collection-v3": JSON.stringify(colecao),
    "tcg-collector-collection-costs-v1": JSON.stringify({ costs: { "SV-P-239-ja|Normal": { v: 5 }, "svpj-239-ja|Normal": { v: 9 } } })
  });
  const { __test: t } = loadShared(EXPOR, { localStorage });
  const d = localStorage._dump();
  assert.deepEqual(JSON.parse(d["tcg-collector-pokemon-collection-v3"]), quer);
  assert.deepEqual(JSON.parse(d["tcg-collector-collection-costs-v1"]), { costs: { "SV-P-239-ja|Normal": { v: 5 } } }, "custo não muda de valor");
  // O blob da nuvem que outro aparelho subiu com os dois ids dá a mesma conta.
  const mod = Object.fromEntries(Object.keys(colecao).map((id) => [id, 900]));
  assert.deepEqual(json(t.mergeData({}, { collection: colecao, collectionMeta: { mod, del: {} } })).collection, quer);
  // E nos sets que nunca conviveram a coleção segue somando.
  assert.deepEqual(json(t.remapIdsDeep({ "30th-001": { Holo: { NM: 2 } }, "cel30-001": { Holo: { NM: 1 } } }, { somar: true }).v), { "30th-001": { Holo: { NM: 3 } } });
});

// Quem viu a carta em dobro e tirou UMA tem o carimbo de remoção num id só. Com
// os dois virando um, o carimbo cairia em cima da carta que ficou.
test("tirou uma das duas cópias da tela: a outra não some junto, no aparelho nem na nuvem", () => {
  for (const [viva, tirada] of [[NORMAL[0], NORMAL[1]], [NORMAL[1], NORMAL[0]]]) {
    const colecao = { [viva]: { Normal: { NM: 2 } } }, meta = { mod: { [viva]: 100 }, del: { [tirada]: 900 } };
    const localStorage = makeLocalStorage({
      "tcg-collector-pokemon-collection-v3": JSON.stringify(colecao),
      "tcg-collector-pokemon-collection-meta-v1": JSON.stringify(meta),
      "tcg-collector-pokemon-wishlist-v1": JSON.stringify({ [viva]: ["Normal"] }),
      "tcg-collector-pokemon-wishlist-meta-v1": JSON.stringify(meta)
    });
    const { __test: t } = loadShared(EXPOR, { localStorage });
    const d = localStorage._dump(), le = (k) => JSON.parse(d[k]);
    assert.deepEqual(le("tcg-collector-pokemon-collection-v3"), { [NORMAL[1]]: { Normal: { NM: 2 } } });
    assert.deepEqual(le("tcg-collector-pokemon-collection-meta-v1").del, {}, `aparelho, viva ${viva}`);
    assert.deepEqual(le("tcg-collector-pokemon-wishlist-meta-v1").del, {}, `desejos, viva ${viva}`);
    const blob = { collection: colecao, collectionMeta: meta, wishlist: { [viva]: ["Normal"] }, wishlistMeta: meta };
    const m = json(t.mergeData({}, blob));
    assert.deepEqual(m.collection, { [NORMAL[1]]: { Normal: { NM: 2 } } }, `nuvem, viva ${viva}`);
    assert.deepEqual(m.wishlist, { [NORMAL[1]]: ["Normal"] }, `desejos na nuvem, viva ${viva}`);
  }
});

test("tirou as duas: segue tirada, e a remoção mais nova é a que vale", () => {
  const { __test: t } = loadShared(EXPOR);
  const remoto = { collection: {}, collectionMeta: { mod: {}, del: { [NORMAL[0]]: 500, [NORMAL[1]]: 900 } } };
  const local = { collection: { [NORMAL[1]]: { Normal: { NM: 1 } } }, collectionMeta: { mod: { [NORMAL[1]]: 700 }, del: {} } };
  assert.deepEqual(json(t.mergeData(local, remoto)).collection, {});
});

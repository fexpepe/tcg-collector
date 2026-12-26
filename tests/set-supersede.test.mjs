// Régua da aposentadoria de set importado (scripts/lib/set-supersede.mjs). O
// caso real está congelado aqui: o "30th Celebration" entrou em 16/09/2026 pelo
// pin `enImport` como cel30/cel30cc e a TCGdex publicou como 30th/30th-c dois
// dias depois — 4 coleções de 30 anos na tela de Sets onde existem 2.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cardNameKey, chunkSimilarity, pairCards, isPrefixSwap, findSupersededImports, isRetiredChunk, importedSetIds,
  productSimilarity, pairByProduct, jaImports, idMergesPayload
} from "../scripts/lib/set-supersede.mjs";

const c = (id, number, name, extra) => Object.assign({ id, number, name }, extra || {});
// Set principal: a TCGdex usou a MESMA numeração, só o id do set difere.
const CEL30 = [c("cel30-001", "001", "Exeggcute", { image: "T1" }), c("cel30-002", "002", "Exeggutor", { image: "T2" }),
  c("cel30-087", "087", "Nidoran F", { image: "T3" }), c("cel30-100", "100", "Poke Pad", { image: "T4" }),
  c("cel30-101", "101", "Pikachu", { image: "T5" }), c("cel30-102", "102", "Raichu", { image: "T6" })];
const TCGDEX30 = [c("30th-001", "001", "Exeggcute", { image: "D1" }), c("30th-002", "002", "Exeggutor", { image: "D2" }),
  c("30th-087", "087", "Nidoran♀", { image: "D3" }), c("30th-100", "100", "Poké Pad", { image: "D4" }),
  c("30th-101", "101", "Pikachu", { image: "D5" }), c("30th-102", "102", "Raichu", { image: "D6" })];
// Classic Collection: o TCGplayer usa o número ORIGINAL da carta reimpressa e a
// TCGdex numera em sequência — nenhum número bate, e o nome vem decorado com a
// mecânica num lado só. O LEGEND é uma carta em duas metades.
const CEL30CC = [c("cel30cc-4", "4", "Charizard", { image: "T1" }), c("cel30cc-94", "94", "Gengar (Prime)", { image: "T2" }),
  c("cel30cc-99", "99", "Darkrai & Cresselia Legend (Top)", { image: "T3" }),
  c("cel30cc-100", "100", "Darkrai & Cresselia Legend (Bottom)", { image: "T4" }),
  c("cel30cc-106-106", "106", "Palkia LV.X", { image: "T5" }), c("cel30cc-203", "203", "Magikarp", { image: "T6" })];
const TCGDEX30CC = [c("30th-c-001", "001", "Charizard"), c("30th-c-018", "018", "Gengar"),
  c("30th-c-019", "019", "Darkrai & Cresselia LEGEND"), c("30th-c-020", "020", "Darkrai & Cresselia LEGEND"),
  c("30th-c-022", "022", "Palkia"), c("30th-c-030", "030", "Magikarp")];

test("nome de carta casa entre as duas fontes apesar da decoração", () => {
  assert.equal(cardNameKey("Gengar (Prime)"), cardNameKey("Gengar"));
  assert.equal(cardNameKey("Genesect ex (Team Plasma)"), cardNameKey("Genesect EX"));
  assert.equal(cardNameKey("Palkia LV.X"), cardNameKey("Palkia"));
  assert.equal(cardNameKey("Nidoran F"), cardNameKey("Nidoran♀"));     // símbolo de gênero
  assert.equal(cardNameKey("Nidoran M"), cardNameKey("Nidoran♂"));
  assert.equal(cardNameKey("Poke Pad"), cardNameKey("Poké Pad"));       // acento
  assert.notEqual(cardNameKey("Pikachu"), cardNameKey("Raichu"));
});

test("semelhança é em MÃO DUPLA: reimpressão não casa com o set original", () => {
  assert.equal(chunkSimilarity(CEL30, TCGDEX30), 1);
  // Todas as 6 da "Classic Collection" existem no set de 60 cartas, mas o set
  // de 60 não tem metade dos nomes dela — não é duplicata (é o caso cel25cc × base1).
  const grande = Array.from({ length: 60 }, (_, i) => c(`g-${i}`, String(i), i < 6 ? TCGDEX30CC[i].name : `Filler ${i}`));
  assert.equal(chunkSimilarity(TCGDEX30CC, grande), 0.1);
  // Chunk pequeno demais pra a conta dizer algo.
  assert.equal(chunkSimilarity(CEL30.slice(0, 3), TCGDEX30.slice(0, 3)), 0);
});

test("de-para carta a carta pelo nome, desempatando pela ordem do número", () => {
  const r = pairCards(CEL30CC, TCGDEX30CC);
  assert.equal(Object.keys(r.cards).length, 6);
  assert.deepEqual(r.unmatched, []);
  assert.equal(r.cards["cel30cc-4"], "30th-c-001");
  assert.equal(r.cards["cel30cc-94"], "30th-c-018");
  assert.equal(r.cards["cel30cc-106-106"], "30th-c-022");
  // Nome repetido (as duas metades do LEGEND): Top antes de Bottom nas duas fontes.
  assert.equal(r.cards["cel30cc-99"], "30th-c-019");
  assert.equal(r.cards["cel30cc-100"], "30th-c-020");
  // A TCGdex publicou este set sem arte: a do TCGplayer vem junto no de-para.
  assert.equal(Object.keys(r.images).length, 6);
  assert.equal(r.images["30th-c-019"], "T3");
});

test("imagem só viaja quando a TCGdex não tem a dela", () => {
  const r = pairCards(CEL30, TCGDEX30);
  assert.equal(Object.keys(r.cards).length, 6);
  assert.deepEqual(r.images, {});
});

test("troca de prefixo é reconhecida (e não é quando a numeração muda)", () => {
  assert.equal(isPrefixSwap(pairCards(CEL30, TCGDEX30).cards, "cel30", "30th"), true);
  assert.equal(isPrefixSwap(pairCards(CEL30CC, TCGDEX30CC).cards, "cel30cc", "30th-c"), false);
  assert.equal(isPrefixSwap({}, "cel30", "30th"), false);
});

test("só set IMPORTADO é aposentado, e só com um vencedor único", () => {
  const chunks = [
    { lang: "en", setId: "cel30", cards: CEL30 }, { lang: "en", setId: "30th", cards: TCGDEX30 },
    { lang: "en", setId: "cel30cc", cards: CEL30CC }, { lang: "en", setId: "30th-c", cards: TCGDEX30CC },
    // Mesmo nome de carta, outro IDIOMA: nunca casa (ids e contas são por idioma).
    { lang: "pt", setId: "30th", cards: TCGDEX30 }
  ];
  const r = findSupersededImports(chunks, new Set(["cel30", "cel30cc"]));
  assert.deepEqual(r.map((x) => `${x.lang}/${x.from}->${x.to}`), ["en/cel30->30th", "en/cel30cc->30th-c"]);
  // Sem pin de import, nada é apagado — nem o par cel30/30th, que é idêntico.
  assert.deepEqual(findSupersededImports(chunks, new Set()), []);
  // Dois candidatos empatados no topo: aviso, nunca exclusão.
  const empate = findSupersededImports(
    [{ lang: "en", setId: "cel30", cards: CEL30 }, { lang: "en", setId: "30th", cards: TCGDEX30 }, { lang: "en", setId: "me06", cards: TCGDEX30 }],
    new Set(["cel30"])
  );
  assert.equal(empate.length, 1);
  assert.deepEqual(empate[0].ambiguous, ["30th", "me06"]);
  assert.equal(empate[0].to, undefined);
});

// ── Carta sem par: 2º passo pelo número, e o que sobrar congela (20/09/2026) ──
test("2º passo pelo número: nome que a régua não previu casa quando a numeração se preservou", () => {
  const velho = CEL30.concat([c("cel30-103", "103", "Team Rocket's Mewtwo ex", { image: "T7" })]);
  const novo = TCGDEX30.concat([c("30th-103", "103", "Mewtwo ex")]);
  const r = pairCards(velho, novo);
  assert.equal(r.cards["cel30-103"], "30th-103");
  assert.deepEqual(r.unmatched, []);
  assert.equal(r.images["30th-103"], "T7");
  assert.equal(isPrefixSwap(r.cards, "cel30", "30th"), true);
  // Número já tomado por um par de nome não é reaproveitado.
  const disputa = pairCards(CEL30.concat([c("cel30-999", "101", "Outro Pikachu")]), TCGDEX30);
  assert.deepEqual(disputa.unmatched, ["cel30-999"]);
});

test("numeração diferente (Classic Collection): número igual seria OUTRA carta, então segue sem par", () => {
  const velho = CEL30CC.concat([c("cel30cc-58", "58", "Umbreon Star")]);
  const novo = TCGDEX30CC.concat([c("30th-c-058", "058", "Blastoise")]);
  const r = pairCards(velho, novo);
  assert.deepEqual(r.unmatched, ["cel30cc-58"]);
  assert.equal(r.cards["cel30cc-58"], undefined);
});

test("chunk congelado (sobra de aposentadoria) não é aposentado de novo nem serve de alvo", () => {
  const congelado = [c("cel30-200", "200", "Sobra", { retired: "30th" })];
  assert.equal(isRetiredChunk(congelado), true);
  assert.equal(isRetiredChunk(CEL30), false);
  assert.equal(isRetiredChunk(CEL30.concat(congelado)), false); // metade carimbada não é chunk congelado
  assert.equal(isRetiredChunk([]), false);
  assert.deepEqual(findSupersededImports(
    [{ lang: "en", setId: "cel30", cards: congelado }, { lang: "en", setId: "30th", cards: TCGDEX30 }],
    new Set(["cel30"])
  ), []);
  // Como candidato: um import novo idêntico a um chunk congelado não casa com ele.
  const congeladoGrande = TCGDEX30.map((x) => ({ ...x, id: `velho-${x.number}`, retired: "30th" }));
  const r = findSupersededImports(
    [{ lang: "en", setId: "cel30", cards: CEL30 }, { lang: "en", setId: "velho", cards: congeladoGrande }, { lang: "en", setId: "30th", cards: TCGDEX30 }],
    new Set(["cel30"])
  );
  assert.deepEqual(r.map((x) => x.to), ["30th"]);
});

// ── Janela de lançamento: set que entrou SEM pin também é importado (09/11/2026) ──
// O "Delta Reign" entrou em 27/10 sozinho (autoImportGroups) como `delta-reign`,
// a TCGdex publicou em 08/11 como `me06`, e como a régua só olhava o pin
// `enImport`, os dois ficaram lado a lado na tela de Sets.
const tcgcsv = (cards) => cards.map((x) => ({ ...x, prov: "tcgcsv" }));
const DELTA = tcgcsv(TCGDEX30.map((x) => ({ ...x, id: `delta-reign-${x.number}` })));
const ME06 = TCGDEX30.map((x) => ({ ...x, id: `me06-${x.number}` }));

test("set da janela de lançamento (chunk EN todo `prov: tcgcsv`) conta como importado, sem pin", () => {
  const chunks = [{ lang: "en", setId: "delta-reign", cards: DELTA }, { lang: "en", setId: "me06", cards: ME06 }];
  const ids = importedSetIds(chunks, {});
  assert.deepEqual([...ids], ["delta-reign"]);
  const r = findSupersededImports(chunks, ids);
  assert.deepEqual(r.map((x) => `${x.from}->${x.to}`), ["delta-reign->me06"]);
  assert.equal(isPrefixSwap(r[0].cards, "delta-reign", "me06"), true);
});

test("importedSetIds: pin segue valendo; chunk da TCGdex com add-on-miss e import JP não entram", () => {
  const pins = { enImport: [{ group: "ME: 30th Celebration", setId: "cel30" }, { group: "x" }] };
  const chunks = [
    { lang: "en", setId: "cel30", cards: CEL30 },                                   // pin, mesmo sem carimbo
    { lang: "en", setId: "me06", cards: ME06.concat(tcgcsv([c("me06-150", "150", "Promo")])) }, // add-on-miss num chunk da TCGdex
    { lang: "ja", setId: "M6a", cards: tcgcsv(TCGDEX30) },                          // import JP: código = id da TCGdex
    { lang: "en", setId: "vazio", cards: [] }
  ];
  assert.deepEqual([...importedSetIds(chunks, pins)].sort(), ["cel30"]);
  assert.deepEqual([...importedSetIds([], null)], []);
});

// ── Import JAPONÊS: o par sai da foto, não do nome (25/12/2026) ─────────────
// O `svpj` entrou em 30/06/2026 pela PokemonPriceTracker, com nome em inglês, e
// a TCGdex publicou o mesmo set em 25/08 como `SV-P`, com o nome impresso. Nome
// com nome não casa nenhum, e os dois ficaram quatro meses lado a lado.
const foto = (p) => `https://tcgplayer-cdn.tcgplayer.com/product/${p}_in_400x400.jpg`;
const svpj = (n, name, produto, variants) => c(`svpj-${n}-ja`, n, name, { image: produto ? foto(produto) : "", variants });
const svp = (n, name, produto) => c(`SV-P-${n}-ja`, n, name, { image: produto ? foto(produto) : "", variants: ["Normal"] });
const SVPJ = [
  svpj("001", "Pikachu", 587758, ["Holo"]), svpj("003", "Arcanine", 587760, ["Holo"]), svpj("004", "Dondozo", 587761, ["Normal"]),
  svpj("005", "Miraidon", 587762, ["Holo"]), svpj("006", "Koraidon", 587763, ["Normal"]), svpj("032", "Pawmot", null, ["Normal"]),
  // A promo em chinês da Pokémon Center de Taipei: o TCGplayer a guarda no grupo
  // japonês com o mesmo 057 da Penny.
  svpj("057", "Taipei's Pikachu", 587815, ["Holo"])
];
const SVP = [
  svp("001", "ピカチュウ", 587758), svp("003", "ウインディ", 587760), svp("004", "ヘイラッシャ", 587761),
  svp("005", "ミライドン", 587762), svp("006", "コライドン", 587763), svp("032", "パーモット", null), svp("057", "ボタン", 587814)
];
const TAIPEI = c("SV-P-057-zh-tw", "057", "臺北的皮卡丘", { image: "https://assets.tcgdex.net/zh-tw/x.png", variants: ["Normal"] });
const PRODUTOS = { 587815: "SV-P-057-zh-tw" };
const CHUNKS_JA = [
  { lang: "ja", setId: "svpj", cards: SVPJ }, { lang: "ja", setId: "SV-P", cards: SVP },
  { lang: "zh-tw", setId: "SV-P", cards: [TAIPEI] },
  { lang: "ja", setId: "SV1a", cards: SVP.map((x, i) => ({ ...x, id: `SV1a-${i}`, image: foto(900 + i) })) }
];

test("set japonês: a semelhança e o par saem do produto da foto, com o nome em outra língua", () => {
  assert.equal(chunkSimilarity(SVPJ, SVP), 0, "é por isso que a régua do nome não pegava");
  assert.equal(productSimilarity(SVPJ, SVP), 5 / 7);
  assert.equal(productSimilarity(SVPJ, CHUNKS_JA[3].cards), 0);
  const r = findSupersededImports(CHUNKS_JA, new Set(["svpj"]), { produtos: PRODUTOS });
  assert.deepEqual(r.map((x) => `${x.lang}/${x.from}->${x.to}`), ["ja/svpj->SV-P"]);
  assert.deepEqual(r[0].unmatched, []);
  // O set inteiro vai numa regra de prefixo, e a exceção num par próprio.
  assert.equal(Object.keys(r[0].cards).length, 6);
  assert.equal(isPrefixSwap(r[0].cards, "svpj", "SV-P"), true);
  assert.equal(r[0].cards["svpj-032-ja"], "SV-P-032-ja", "sem foto dos dois lados, vai pelo número");
  assert.deepEqual(r[0].others, { "svpj-057-ja": "SV-P-057-zh-tw" });
});

test("o que só o import sabia vai pra carta que fica: nome em inglês e versão; foto, não", () => {
  const jaTem = SVP.map((x) => (x.id === "SV-P-001-ja" ? { ...x, nameEn: "Pikachu (promo)", variants: ["Reverse"] } : x));
  const r = pairByProduct(SVPJ, jaTem, { produtos: PRODUTOS, cardById: new Map([[TAIPEI.id, TAIPEI]]) });
  assert.equal(r.names["SV-P-001-ja"], undefined, "a que fica já tem nome em inglês: vale o dela");
  assert.equal(r.variants["SV-P-001-ja"], undefined, "e já tem versão que não é a Normal de praxe");
  assert.equal(r.names["SV-P-003-ja"], "Arcanine");
  assert.equal(r.names["SV-P-057-zh-tw"], "Taipei's Pikachu");
  assert.deepEqual(r.variants, { "SV-P-003-ja": ["Holo"], "SV-P-005-ja": ["Holo"], "SV-P-057-zh-tw": ["Holo"] });
  assert.deepEqual(r.images, {});
});

test("foto de produtos diferentes no mesmo número é OUTRA carta: sem a exceção escrita, congela", () => {
  const r = pairByProduct(SVPJ, SVP);
  assert.deepEqual(r.unmatched, ["svpj-057-ja"]);
  assert.equal(r.cards["svpj-057-ja"], undefined, "a Taipei's Pikachu não vira a Penny");
  // Exceção que aponta pra carta fora do catálogo também congela: de-para pra id
  // que não existe tiraria a carta da coleção.
  const orfa = pairByProduct(SVPJ, SVP, { produtos: PRODUTOS, cardById: new Map() });
  assert.deepEqual(orfa.unmatched, ["svpj-057-ja"]);
  assert.deepEqual(orfa.others, {});
});

test("sem foto, o número só vale quando a numeração se preservou; foto repetida não prova nada", () => {
  const outraNumeracao = SVP.map((x, i) => ({ ...x, number: String(200 + i) })).concat([svp("032", "Outra", null)]);
  assert.ok(pairByProduct(SVPJ, outraNumeracao).unmatched.includes("svpj-032-ja"));
  // A mesma foto em duas cartas do import (as duas caem pro número).
  const repetida = SVPJ.map((x) => (x.id === "svpj-004-ja" ? { ...x, image: foto(587758) } : x));
  const r = pairByProduct(repetida, SVP);
  assert.equal(r.cards["svpj-001-ja"], "SV-P-001-ja");
  assert.equal(r.cards["svpj-004-ja"], undefined, "a foto dela diz 001 e a do número 004 é outra");
});

test("pin jaImport: conta como importado, e depois de aposentado o grupo da PPT passa pro set que ficou", () => {
  const pins = { jaImport: [{ setId: "svpj", grupo: 23779 }, { setId: "sem-grupo" }] };
  assert.ok(importedSetIds(CHUNKS_JA, pins).has("svpj"));
  assert.equal(importedSetIds(CHUNKS_JA, {}).has("svpj"), false);
  assert.deepEqual(jaImports(pins, null), { ativos: [{ setId: "svpj", grupo: 23779 }], herdados: [] });
  assert.deepEqual(jaImports(pins, { sets: [{ from: "svpj", to: "SV-P", lang: "ja" }] }),
    { ativos: [], herdados: [{ setId: "SV-P", grupo: 23779 }] });
  assert.deepEqual(jaImports(null, null), { ativos: [], herdados: [] });
});

test("carimbo do núcleo: set repetido e versão corrigida viajam enxutos", () => {
  const p = idMergesPayload({
    sets: [{ from: "cel30", to: "30th" }, { from: "svpj", to: "SV-P", repetido: true }],
    prefixes: { svpj: "SV-P" }, cards: {},
    variants: { a: ["Holo"], b: ["Holo"], c: ["Holo", "Reverse"], d: ["Reverse"], e: ["Normal"] }
  });
  assert.deepEqual(p.m, ["SV-P"]);
  // Com duas versões na lista não dá pra saber qual é a cópia marcada como Normal.
  assert.deepEqual(p.v, { Holo: "a b", Reverse: "d" });
  assert.deepEqual(idMergesPayload(null), { s: {}, p: {}, c: {}, m: [], v: {} });
});

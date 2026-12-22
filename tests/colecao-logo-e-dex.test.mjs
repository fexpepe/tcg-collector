// Abas Sets e Pokémon da Coleção do próprio dono (2026-12-22).
//
// As cartas vêm da borda (/api/collection), sem setLogo, setSymbol, dexId nem
// pokemonName. Medido em produção: 0 de 9 sets com logo, 0 de 86 linhas da aba
// Pokémon com imagem, e a carta japonesa ou chinesa num grupo só dela.
//
// O que este arquivo guarda (com o renderGroups de verdade do collection.js):
//  - a aba desenha antes e completa depois, com EN, PT, JA e chinês certos;
//  - cada aba baixa só o arquivo dela, uma vez, e as outras não baixam nada;
//  - a segunda passada (cópia guardada, depois rede) já desenha completa;
//  - arquivo fora do ar não derruba a aba nem entra em laço, e a próxima tenta;
//  - quem trocou de aba no meio não vê a aba antiga redesenhada por cima.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadShared } from "./lib/shared-sandbox.mjs";

const MANIFESTOS = {
  "data/manifest.generated.js": [
    { id: "xy8", language: "en", name: "BREAKthrough", logo: "logo-en.png", symbol: "simb-en.png" },
    { id: "xy8", language: "pt", name: "Turbo Revolução", symbol: "simb-pt.png" },
    { id: "SV9", language: "zh-tw", name: "對戰搭檔", logo: "logo-tw.png" },
    { id: "ADV", language: "ja", name: "ADV", logo: "logo-ja.png", symbol: "simb-ja.png" }
  ],
  "data/lorcana/manifest.generated.js": [{ id: "1", language: "en", name: "The First Chapter", logo: "logo-lorcana.png" }]
};
const POKEDEX = [
  { dexId: 46, name: "Paras", cardIds: ["xy8-1", "xy8-1-pt", "ADV-9-ja"] },
  { dexId: 10, name: "Caterpie", cardIds: ["SV9-001-zh-tw"] }
];
const carta = (id, name, set, setId, language, game = "pokemon") => ({ id, name, set, setId, language, game });
const CARTAS = () => [
  carta("xy8-1", "Paras", "BREAKthrough", "xy8", "en"),
  carta("xy8-1-pt", "Paras", "Turbo Revolução", "xy8", "pt"),
  carta("SV9-001-zh-tw", "綠毛蟲", "對戰搭檔", "SV9", "zh-tw"),
  carta("ADV-9-ja", "パラス", "ADV", "ADV", "ja"),
  carta("lor-1", "Ariel", "The First Chapter", "1", "en", "lorcana")
];

// O trecho das abas de grupo é o do arquivo; só o que ele usa de fora é simulado.
const fonte = readFileSync(new URL("../src/collection.js", import.meta.url), "utf8");
const corta = (de, ate) => {
  const i = fonte.indexOf(de), f = fonte.indexOf(ate, i);
  assert.ok(i > 0 && f > i, `collection.js sem o trecho ${de}`);
  return fonte.slice(i, f);
};
const TRECHO = corta("  const GROUP_TABS = {", "  // Visualização das abas de progresso")
  + corta("  function renderGroups() {", "  // ------");

function pagina({ fora = () => false } = {}) {
  const sb = loadShared("", { publicacao: true });
  sb.window.SLEEVU = { manifest: true };
  const pedidos = [], pinturas = [];
  sb.fetch = async (url) => {
    url = String(url);
    pedidos.push(url);
    if (fora()) return new Response("", { status: 503 });
    if (MANIFESTOS[url]) return new Response(`window.TCG_MANIFEST = ${JSON.stringify({ sets: MANIFESTOS[url] })};`);
    if (url === "data/indexes-pokedex.generated.json") return new Response(JSON.stringify(POKEDEX));
    return new Response("", { status: 404 });
  };
  const shared = Object.assign({}, sb.TCGShared, {
    localizedImg: (u) => `<img src="${u}">`, spriteUrl: (n) => `sprite-${n}`, setDisplayName: (_id, nome) => nome
  });
  const elements = {
    sortChips: { appendChild() {} }, groupsEmpty: {},
    groupList: { classList: { toggle() {} }, set innerHTML(v) { pinturas.push(v); } }
  };
  const { completaAba, arteDoSet, especieDa } = sb.TCGPublicacao;
  const tela = new Function("shared", "elements", "completaAba", "arteDoSet", "especieDa", "document", `
    const { speciesName, escapeHtml, escapeAttribute, detailUrl } = shared;
    const t = (k) => k, tn = (k, n) => k + n;
    let cards = [], activeTab = "cards", sortMode = "name", groupsView = "grid", gameFilter = "all";
    const indexes = null, ownedCards = () => cards, inGameFilter = () => true;
    ${TRECHO}
    return {
      recebe: (c) => { cards = c; if (GROUP_TABS[activeTab]) renderGroups(); },
      abre: (aba, vista) => { activeTab = aba; groupsView = vista || "grid"; if (GROUP_TABS[aba]) { sortMode = GROUP_TABS[aba].defaultSort; renderGroups(); } }
    };`)(shared, elements, completaAba, arteDoSet, especieDa, { createElement: () => ({ dataset: {}, setAttribute() {} }) });
  return { tela, pedidos, pinturas, assenta: () => new Promise((ok) => setTimeout(ok, 20)) };
}
// Cada linha vira [nome, arte, número, contagem].
const linhas = (html) => html.split("progress-row-art").slice(1).map((l) => [
  l.match(/<strong>(.*?)<\/strong>/)[1],
  l.match(/src="(.*?)"/)?.[1] || l.match(/initial">(.*?)</)[1],
  l.match(/dex-tag">#(\d+)/)?.[1] || "",
  l.match(/row-count">(\d+)\//)[1]
]);

test("aba Sets: desenha na hora e ganha o logo da edição certa, por idioma e por jogo", async () => {
  const p = pagina();
  p.tela.recebe(CARTAS());
  p.tela.abre("sets");
  assert.equal(p.pinturas.length, 1, "a primeira pintura não espera o manifesto");
  await p.assenta();
  assert.equal(p.pinturas.length, 2);
  assert.deepEqual(Object.fromEntries(linhas(p.pinturas[1]).map(([n, a]) => [n, a])), {
    BREAKthrough: "logo-en.png", "Turbo Revolução": "simb-pt.png", "對戰搭檔": "logo-tw.png",
    ADV: "logo-ja.png", "The First Chapter": "logo-lorcana.png"
  });
  assert.deepEqual(p.pedidos.slice().sort(), Object.keys(MANIFESTOS).sort());
  // Na lista a arte é o símbolo, e nada é pedido de novo.
  p.tela.abre("sets", "list");
  await p.assenta();
  assert.equal(linhas(p.pinturas.at(-1)).find(([n]) => n === "BREAKthrough")[1], "simb-en.png");
  assert.equal(p.pedidos.length, 2);
});

test("aba Pokémon: número, imagem e um grupo só por espécie, em ordem da Pokédex", async () => {
  const p = pagina();
  p.tela.recebe(CARTAS());
  p.tela.abre("pokemon");
  await p.assenta();
  assert.deepEqual(linhas(p.pinturas.at(-1)), [
    ["Caterpie", "sprite-10", "10", "1"], ["Paras", "sprite-46", "46", "3"], ["Ariel", "A", "", "1"]
  ]);
  assert.deepEqual(p.pedidos, ["data/indexes-pokedex.generated.json"]);
});

test("Cartas e Artistas não baixam nada", async () => {
  const p = pagina();
  p.tela.recebe(CARTAS());
  p.tela.abre("artists");
  p.tela.abre("cards");
  await p.assenta();
  assert.deepEqual(p.pedidos, []);
});

test("a passada da rede desenha completa de primeira, sem pedir de novo", async () => {
  const p = pagina();
  p.tela.recebe(CARTAS());
  p.tela.abre("sets");
  await p.assenta();
  const antes = p.pinturas.length;
  p.tela.recebe(CARTAS()); // objetos novos, como os da resposta da rede
  await p.assenta();
  assert.equal(p.pinturas.length, antes + 1);
  assert.ok(p.pinturas.at(-1).includes("logo-en.png"));
  assert.equal(p.pedidos.length, 2);
});

test("as duas passadas com o arquivo ainda a caminho dividem o mesmo pedido", async () => {
  const p = pagina();
  p.tela.abre("pokemon");
  p.tela.recebe(CARTAS());
  p.tela.recebe(CARTAS());
  await p.assenta();
  assert.equal(p.pedidos.length, 1);
  assert.ok(p.pinturas.at(-1).includes("sprite-46"));
});

test("arquivo fora do ar: a aba fica como estava, sem laço, e a próxima abertura tenta de novo", async () => {
  let fora = true;
  const p = pagina({ fora: () => fora });
  p.tela.recebe(CARTAS());
  for (const [aba, certo] of [["sets", "logo-en.png"], ["pokemon", "sprite-46"]]) {
    fora = true;
    const antes = p.pinturas.length;
    p.tela.abre(aba);
    await p.assenta();
    assert.equal(p.pinturas.length, antes + 1);
    fora = false;
    p.tela.abre(aba);
    await p.assenta();
    assert.ok(p.pinturas.at(-1).includes(certo));
  }
});

test("quem saiu da aba antes de o arquivo chegar não a vê redesenhada", async () => {
  const p = pagina();
  p.tela.recebe(CARTAS());
  p.tela.abre("sets");
  p.tela.abre("cards");
  await p.assenta();
  assert.equal(p.pinturas.length, 1);
});

test("carta dos arquivos de set já vem completa: nenhum pedido", async () => {
  const p = pagina();
  p.tela.recebe([{ ...CARTAS()[0], setLogo: "a.png", setSymbol: "b.png", dexId: 46, pokemonName: "Paras" }]);
  p.tela.abre("sets");
  p.tela.abre("pokemon");
  await p.assenta();
  assert.deepEqual(p.pedidos, []);
  assert.deepEqual(linhas(p.pinturas.at(-1)), [["Paras", "sprite-46", "46", "1"]]);
});

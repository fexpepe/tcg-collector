// Catálogo do Digimon Card Game (Bandai, 2020+) a partir da TCGCSV (tcgcsv.com),
// espelho público diário do TCGplayer — categoria 63 (o jogo MODERNO; o Digimon
// vintage dos anos 2000 é outra listagem). Mesmo padrão do One Piece/FAB:
// catálogo inteiro em data/digimon/ (cards.js versionado; ~100 sets / ~9k cartas).
//
// Identidade: id = "dgm-<productId>". Imagens: CDN do TCGplayer (_in_1000x1000).
// Acabamentos: Normal / Foil (u/uf).
// Produto sem foto no TCGplayer (imageCount 0) usa a da carta-irmã: só a
// Release Event/Celebration/Pre-Release com a carta do mesmo set, porque o
// número se repete na alt-art e nas promos (scripts/lib/imagem-da-irma.mjs). As
// do Demo Deck e dos packs de torneio de loja, que são a carta do set com outro
// acabamento, vêm par a par de scripts/data/digimon-foto-de-outra-tiragem.json,
// junto com as oito do Revision Pack em que o TCGplayer mostra o cartaz "Image
// Coming Soon" no lugar da foto (27/12/2026).
//
//   node scripts/sync-digimon.mjs
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dataDoGrupo, writeGameCatalog, readGlobalVar, preserveMissingCards } from "./lib/sync-common.mjs";
import { desempataSetIds } from "./lib/setid-unico.mjs";
import { nomeDoSet } from "./lib/nome-do-set.mjs";
import { fotosDasIrmas, REGRAS_DIGIMON } from "./lib/imagem-da-irma.mjs";

// setIds FIXOS por groupId (vencem o desempate do scripts/lib/setid-unico.mjs).
// 24824 = "Timeless Bonds Release Event Cards": o TCGplayer deu a ele a mesma
// abreviação do booster (BT-26). Sem isto ele viraria "BT-26-24824" e perderia o
// selo do código; "_PR" é como a fonte escreve os outros eventos de lançamento
// (BT-25_PR), e o código do cartão segue saindo BT26.
const SETID_FIXO = { 24824: "BT-26_PR" };

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/digimon/", ROOT);
const API = "https://tcgcsv.com/tcgplayer/63";
const UA = "Sleevu (sleevu.app) catalog sync";

const { pares } = JSON.parse(await readFile(new URL("scripts/data/digimon-foto-de-outra-tiragem.json", ROOT), "utf8"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const imagemDoProduto = (productId) => `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_in_1000x1000.jpg`;

async function api(path) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(`${API}${path}`, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (r.status === 429 || r.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status} em ${path}`);
    return r.json();
  }
  throw new Error(`retries esgotados em ${path}`);
}
const listOf = (j) => (j && Array.isArray(j.results)) ? j.results : [];

const r2 = (x) => Math.round(x * 100) / 100;
const ext = (p, key) => {
  const d = (p.extendedData || []).find((e) => e.name === key);
  return d ? String(d.value) : "";
};

const VARIANT_ORDER = ["Normal", "Foil"];
const pick = (map, names) => { for (const n of names) { if (map.get(n) > 0) return map.get(n); } return 0; };

async function run() {
  console.log("Digimon: buscando sets (TCGCSV cat. 63)…");
  const groups = listOf(await api("/groups"));
  console.log(`  ${groups.length} sets.`);

  const cards = [];
  const marcas = []; // onde começam as cartas de cada grupo (desempate de setId, depois do laço)
  const pricing = {};
  // Produtos de TODOS os grupos: a irmã com foto pode estar em outro set.
  const irmas = fotosDasIrmas({ ...REGRAS_DIGIMON, pares });

  for (const g of groups) {
    await sleep(120);
    let products, prices;
    try {
      products = listOf(await api(`/${g.groupId}/products`));
      prices = listOf(await api(`/${g.groupId}/prices`));
    } catch (e) {
      console.warn(`  ${g.abbreviation || g.groupId} ${g.name}: erro ${e.message} (pulado)`);
      continue;
    }
    const priceBy = new Map();
    for (const p of prices) {
      const v = Number(p.marketPrice) > 0 ? p.marketPrice : (Number(p.midPrice) > 0 ? p.midPrice : 0);
      if (v <= 0) continue;
      if (!priceBy.has(p.productId)) priceBy.set(p.productId, new Map());
      priceBy.get(p.productId).set(p.subTypeName, r2(v));
    }

    const setCards = products.filter((p) => ext(p, "Number"));
    if (!setCards.length) { console.log(`  ${g.abbreviation || g.groupId} ${g.name}: 0 cartas (só selados)`); continue; }

    const setId = g.abbreviation || String(g.groupId);
    marcas.push({ groupId: g.groupId, setId, de: cards.length });
    const release = dataDoGrupo(g);
    for (const p of setCards) {
      const id = `dgm-${p.productId}`;
      const by = priceBy.get(p.productId) || new Map();
      const pr = {};
      const u = pick(by, ["Normal", "Foil"]);
      const uf = pick(by, ["Foil"]);
      if (u) pr.u = u;
      if (uf) pr.uf = uf;
      if (!pr.u && pr.uf) pr.u = pr.uf;
      if (Object.keys(pr).length) pricing[id] = pr;

      const present = new Set(by.keys());
      const variants = VARIANT_ORDER.filter((v) => present.has(v));
      const card = {
        id,
        name: p.name,
        // Nome do grupo do TCGplayer sem o jogo na frente (2026-11-02):
        // contrato 7 do docs/CATALOGO.md, regra em scripts/lib/nome-do-set.mjs.
        set: nomeDoSet("digimon", g.name),
        setId,
        number: ext(p, "Number"),
        setTotal: setCards.length,
        setReleaseDate: release,
        rarity: ext(p, "Rarity"),
        artist: "",
        language: "en", // TCGplayer cataloga a linha EN (existe JP, fora do TCGCSV)
        image: imagemDoProduto(p.productId),
        variants: variants.length ? variants : ["Normal"],
        cardType: ext(p, "CardType") || null,
        color: ext(p, "Color") || null,
        level: ext(p, "LevelLv") || null,
        cost: ext(p, "PlayCost") || null
      };
      cards.push(card);
      irmas.anota(p, g, ext(p, "Number"), card);
    }
    console.log(`  ${setId} ${g.name}: ${setCards.length} cartas`);
  }
  console.log((await irmas.aplica(imagemDoProduto)).resumo);

  const prev = (await readGlobalVar(new URL("cards.js", OUT), "TCG_CARDS")) || [];
  // Dois grupos com a mesma abreviação não podem dividir um setId: um dos
  // sets some da tela de Sets (ver scripts/lib/setid-unico.mjs). Tem de rodar
  // aqui, com `cards` ainda na ordem em que os grupos entraram.
  desempataSetIds(cards, marcas, SETID_FIXO);

  const merged = cards.concat(preserveMissingCards(prev, cards));

  merged.sort((a, b) =>
    String(a.setReleaseDate).localeCompare(String(b.setReleaseDate))
    || a.setId.localeCompare(b.setId)
    || a.number.localeCompare(b.number, undefined, { numeric: true })
    || a.id.localeCompare(b.id));
  console.log(`Total: ${merged.length} cartas, ${Object.keys(pricing).length} com preço.`);

  // setLogo: VAZIO quando o set nao tem logo proprio. Antes caia na arte da
  // 1a carta, o que dava um "logo" arbitrario (Freedom Ascension aparecia como
  // uma carta de token) e enganava mais do que ajudava. Sem logo, o site desenha
  // o NOME do set como titulo (.set-logo-placeholder no app.js).
  for (const c of merged) { c.setLogo = ""; }

  const bySet = new Map();
  for (const c of merged) { if (!bySet.has(c.set)) bySet.set(c.set, []); bySet.get(c.set).push(c.id); }
  const indexes = {
    sets: [...bySet.entries()].map(([name, cardIds]) => ({ name, cardIds })).sort((a, b) => a.name.localeCompare(b.name)),
    artists: []
  };

  await writeGameCatalog(OUT, { cards: merged, indexes, pricing, webDir: "data/digimon/" });
  console.log(`Gravado em ${fileURLToPath(OUT)} (cards/indexes/pricing + manifest/chunks).`);
}

await run();

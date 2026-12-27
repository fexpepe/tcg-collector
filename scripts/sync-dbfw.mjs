// Catálogo do Dragon Ball Super Card Game FUSION WORLD (Bandai) a partir da
// TCGCSV (tcgcsv.com), espelho público diário do TCGplayer — categoria 80.
// ATENÇÃO: 80 é o Fusion World (2024+), distinto do clássico "Masters" (cat 27)
// e do DBZ TCG (cat 23). Mesmo padrão do One Piece/FAB: catálogo inteiro em
// data/dbfw/ (cards.js versionado = durabilidade).
//
// Identidade: id = "dbfw-<productId>" (estável e único; o "Number" FB01-066
// repete entre a arte base e as reprints/alt-art, que a TCGCSV traz em grupos
// próprios "…Alternate Art Reprints"/"…Release Event Cards" — cada uma vira
// carta própria pelo productId). Imagens: CDN do TCGplayer (_in_1000x1000).
// Produto sem foto no TCGplayer (imageCount 0) usa a da carta-irmã: só a
// Release Event/Pre-Release com a carta do mesmo set, porque o número se repete
// na alt-art e no Manga Booster (scripts/lib/imagem-da-irma.mjs). Oito promos de
// juiz vêm da tabela scripts/data/dbfw-foto-de-outra-tiragem.json.
//
// ACABAMENTOS: Normal / Holofoil (2 slots do schema): u = Normal (ou Holofoil
// se só houver foil — comum nas alt-art), uf = Holofoil.
//
//   node scripts/sync-dbfw.mjs
import { fileURLToPath } from "node:url";
import { dataDoGrupo, writeGameCatalog, readGlobalVar, preserveMissingCards } from "./lib/sync-common.mjs";
import { desempataSetIds } from "./lib/setid-unico.mjs";
import { nomeDoSet } from "./lib/nome-do-set.mjs";
import { fotosDasIrmas, paresConferidos, REGRAS_BANDAI } from "./lib/imagem-da-irma.mjs";

// setIds FIXOS por groupId (vencem o desempate do scripts/lib/setid-unico.mjs).
// 24311 = "New Adventure Alternate Art Reprints": a fonte repetiu a abreviação
// do Raging Roar (FB03_AR), mas o New Adventure é o FB05 (a carta dele é a
// FB05-115). Sem isto o código do cartão sairia FB03.
const SETID_FIXO = { 24311: "FB05_AR" };

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/dbfw/", ROOT);
const API = "https://tcgcsv.com/tcgplayer/80";
const UA = "Sleevu (sleevu.app) catalog sync";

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

const VARIANT_ORDER = ["Normal", "Holofoil"];
const pick = (map, names) => { for (const n of names) { if (map.get(n) > 0) return map.get(n); } return 0; };

async function run() {
  console.log("DBFW: buscando sets (TCGCSV cat. 80)…");
  const groups = listOf(await api("/groups"));
  console.log(`  ${groups.length} sets.`);

  const cards = [];
  const marcas = []; // onde começam as cartas de cada grupo (desempate de setId, depois do laço)
  const pricing = {}; // { id: { u, uf } } — USD market do TCGplayer
  // Produtos de TODOS os grupos: a irmã com foto pode estar em outro set.
  const irmas = fotosDasIrmas({ ...REGRAS_BANDAI, pares: await paresConferidos("dbfw") });

  for (const g of groups) {
    await sleep(120); // educado com o espelho comunitário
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

    // Cartas = produtos com "Number" (o resto é selado: boosters, starters, boxes).
    const setCards = products.filter((p) => ext(p, "Number"));
    if (!setCards.length) { console.log(`  ${g.abbreviation || g.groupId} ${g.name}: 0 cartas (só selados)`); continue; }

    const setId = g.abbreviation || String(g.groupId);
    marcas.push({ groupId: g.groupId, setId, de: cards.length });
    const release = dataDoGrupo(g);
    for (const p of setCards) {
      const id = `dbfw-${p.productId}`;
      const by = priceBy.get(p.productId) || new Map();
      const pr = {};
      const u = pick(by, ["Normal", "Holofoil"]);
      const uf = pick(by, ["Holofoil"]);
      if (u) pr.u = u;
      if (uf) pr.uf = uf;
      if (Object.keys(pr).length) pricing[id] = pr;

      const present = new Set(by.keys());
      const variants = VARIANT_ORDER.filter((v) => present.has(v));
      const card = {
        id,
        name: p.name,
        // Nome do grupo do TCGplayer sem o jogo na frente (2026-11-02):
        // contrato 7 do docs/CATALOGO.md, regra em scripts/lib/nome-do-set.mjs.
        set: nomeDoSet("dbfw", g.name),
        setId,
        number: ext(p, "Number"),
        setTotal: setCards.length,
        setReleaseDate: release,
        rarity: ext(p, "Rarity"),
        artist: "", // o TCGplayer não expõe ilustrador do Fusion World
        language: "en", // o TCGplayer cataloga a linha EN (existe JP, fora do TCGCSV)
        image: imagemDoProduto(p.productId),
        variants: variants.length ? variants : ["Normal"],
        cardType: ext(p, "CardType") || null,
        color: ext(p, "Color") || null,
        cost: ext(p, "Cost") || null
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

  await writeGameCatalog(OUT, { cards: merged, indexes, pricing, webDir: "data/dbfw/" });
  console.log(`Gravado em ${fileURLToPath(OUT)} (cards/indexes/pricing + manifest/chunks).`);
}

await run();

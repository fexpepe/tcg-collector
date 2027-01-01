// Catálogo do Riftbound (Riot Games — o TCG de League of Legends, 2025) a partir
// da TCGCSV (tcgcsv.com), espelho público diário do TCGplayer — categoria 89.
// Mesmo padrão do One Piece/FAB: catálogo inteiro em data/riftbound/ (cards.js
// versionado = durabilidade; ~9 sets, escala pequena).
//
// Identidade: id = "rb-<productId>". Imagens: CDN do TCGplayer (_in_1000x1000),
// host já liberado na CSP e no SW. Acabamentos: Normal / Foil (u/uf).
// Produto que o TCGplayer cadastrou sem foto (imageCount 0) usa a foto da
// carta-irmã com a mesma arte (scripts/lib/imagem-da-irma.mjs). Fichas de duas
// faces e runas com letra vêm da tabela scripts/data/riftbound-foto-de-outra-tiragem.json.
//
//   node scripts/sync-riftbound.mjs
import { fileURLToPath } from "node:url";
import { dataDoGrupo, writeGameCatalog, readGlobalVar, preserveMissingCards } from "./lib/sync-common.mjs";
import { desempataSetIds } from "./lib/setid-unico.mjs";
import { nomeDoSet } from "./lib/nome-do-set.mjs";
import { fotosDasIrmas, paresConferidos } from "./lib/imagem-da-irma.mjs";

const imagemDoProduto = (productId) => `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_in_1000x1000.jpg`;

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/riftbound/", ROOT);
const API = "https://tcgcsv.com/tcgplayer/89";
const UA = "Sleevu (sleevu.app) catalog sync";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  console.log("Riftbound: buscando sets (TCGCSV cat. 89)…");
  const groups = listOf(await api("/groups"));
  console.log(`  ${groups.length} sets.`);

  const cards = [];
  const marcas = []; // onde começam as cartas de cada grupo (desempate de setId, depois do laço)
  const pricing = {}; // { id: { u, uf } } — USD market do TCGplayer
  // Produtos de TODOS os grupos, pra achar a irmã com foto depois do laço: a
  // da promo de evento (OPP) está no set de origem.
  const irmas = fotosDasIrmas({ pares: await paresConferidos("riftbound") });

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
      const id = `rb-${p.productId}`;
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
        set: nomeDoSet("riftbound", g.name),
        setId,
        number: ext(p, "Number"),
        setTotal: setCards.length,
        setReleaseDate: release,
        rarity: ext(p, "Rarity"),
        artist: "",
        language: "en",
        image: imagemDoProduto(p.productId),
        variants: variants.length ? variants : ["Normal"],
        cardType: ext(p, "Card Type") || null,
        domain: ext(p, "Domain") || null,
        tag: ext(p, "Tag") || null
      };
      cards.push(card);
      irmas.anota(p, g, card.number, card);
    }
    console.log(`  ${setId} ${g.name}: ${setCards.length} cartas`);
  }

  console.log((await irmas.aplica(imagemDoProduto)).resumo);

  const prev = (await readGlobalVar(new URL("cards.js", OUT), "TCG_CARDS")) || [];
  // Dois grupos com a mesma abreviação não podem dividir um setId: um dos
  // sets some da tela de Sets (ver scripts/lib/setid-unico.mjs). Tem de rodar
  // aqui, com `cards` ainda na ordem em que os grupos entraram.
  desempataSetIds(cards, marcas);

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

  await writeGameCatalog(OUT, { cards: merged, indexes, pricing, webDir: "data/riftbound/" });
  console.log(`Gravado em ${fileURLToPath(OUT)} (cards/indexes/pricing + manifest/chunks).`);
}

await run();

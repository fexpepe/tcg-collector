// Catálogo do Gundam Card Game (Bandai) a partir da TCGCSV (tcgcsv.com),
// espelho público diário do TCGplayer — categoria 86: sets ("groups"), cartas
// ("products") e preços de mercado em USD. Sem API key. Mesmo padrão do One
// Piece/FAB: catálogo inteiro em data/gundam/ (cards.js versionado = durabilidade;
// ~22 sets, escala pequena).
//
// Identidade da carta: id = "gcg-<productId>" (estável e único; o "Number"
// oficial tipo GD01-001 pode repetir entre arte base e reprint/promo). Imagens:
// CDN do TCGplayer (_in_1000x1000), host já liberado na CSP e no SW.
//
// ACABAMENTOS: o Gundam tem preço em Normal / Holofoil (o par que o schema de
// preço do site já trata em 2 slots): u = Normal (ou Holofoil se só houver
// foil), uf = Holofoil. As variantes preservam o subTypeName, então a coleção
// distingue Normal de Holofoil.
//
// Produto sem foto no TCGplayer usa a de outra tiragem com o mesmo desenho só
// nos pares conferidos de scripts/data/gundam-foto-de-outra-tiragem.json.
//
//   node scripts/sync-gundam.mjs
import { fileURLToPath } from "node:url";
import { dataDoGrupo, writeGameCatalog, readGlobalVar, preserveMissingCards } from "./lib/sync-common.mjs";
import { desempataSetIds } from "./lib/setid-unico.mjs";
import { nomeDoSet } from "./lib/nome-do-set.mjs";
import { fotosDasIrmas, paresConferidos } from "./lib/imagem-da-irma.mjs";

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/gundam/", ROOT);
const API = "https://tcgcsv.com/tcgplayer/86";
const UA = "Sleevu (sleevu.app) catalog sync";

const imagemDoProduto = (productId) => `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_in_1000x1000.jpg`;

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

const VARIANT_ORDER = ["Normal", "Holofoil"];
const pick = (map, names) => { for (const n of names) { if (map.get(n) > 0) return map.get(n); } return 0; };

async function run() {
  console.log("Gundam: buscando sets (TCGCSV cat. 86)…");
  const groups = listOf(await api("/groups"));
  console.log(`  ${groups.length} sets.`);

  const cards = [];
  const marcas = []; // onde começam as cartas de cada grupo (desempate de setId, depois do laço)
  const pricing = {}; // { id: { u, uf } } — USD market do TCGplayer
  // Só os pares conferidos: aqui nome e número não dizem a arte.
  const irmas = fotosDasIrmas({ soPares: true, pares: await paresConferidos("gundam") });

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
    const priceBy = new Map(); // productId -> Map(subType -> USD)
    for (const p of prices) {
      const v = Number(p.marketPrice) > 0 ? p.marketPrice : (Number(p.midPrice) > 0 ? p.midPrice : 0);
      if (v <= 0) continue;
      if (!priceBy.has(p.productId)) priceBy.set(p.productId, new Map());
      priceBy.get(p.productId).set(p.subTypeName, r2(v));
    }

    // Cartas = produtos com "Number" (o resto é selado: decks, boxes, boosters).
    const setCards = products.filter((p) => ext(p, "Number"));
    if (!setCards.length) { console.log(`  ${g.abbreviation || g.groupId} ${g.name}: 0 cartas (só selados)`); continue; }

    const setId = g.abbreviation || String(g.groupId);
    marcas.push({ groupId: g.groupId, setId, de: cards.length });
    const release = dataDoGrupo(g);
    for (const p of setCards) {
      const id = `gcg-${p.productId}`;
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
        set: nomeDoSet("gundam", g.name),
        setId,
        number: ext(p, "Number"),
        setTotal: setCards.length,
        setReleaseDate: release,
        rarity: ext(p, "Rarity"),
        artist: "", // o TCGplayer não expõe ilustrador do Gundam
        language: "en", // o TCGplayer cataloga a linha EN
        image: imagemDoProduto(p.productId),
        variants: variants.length ? variants : ["Normal"],
        // extras do Gundam (detalhe/busca futura; pequenos):
        cardType: ext(p, "CardType") || null,
        color: ext(p, "Color") || null,
        level: ext(p, "Level") || null,
        cost: ext(p, "Cost") || null
      };
      cards.push(card);
      irmas.anota(p, g, card.number, card);
    }
    console.log(`  ${setId} ${g.name}: ${setCards.length} cartas`);
  }

  console.log((await irmas.aplica(imagemDoProduto)).resumo);

  // União preservadora: carta que sumiu do espelho fica (do cards.js anterior).
  const prev = (await readGlobalVar(new URL("cards.js", OUT), "TCG_CARDS")) || [];
  // Dois grupos com a mesma abreviação não podem dividir um setId: um dos
  // sets some da tela de Sets (ver scripts/lib/setid-unico.mjs). Tem de rodar
  // aqui, com `cards` ainda na ordem em que os grupos entraram.
  desempataSetIds(cards, marcas);

  // Menos as gcd-: o Gundam Carddass morou aqui como linha por algumas horas
  // (10/11/2026) e virou o jogo gcd; preservá-las devolveria os 37 sets.
  const merged = cards.concat(preserveMissingCards(prev, cards).filter((c) => !String(c.id).startsWith("gcd-")));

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

  await writeGameCatalog(OUT, { cards: merged, indexes, pricing, webDir: "data/gundam/" });
  console.log(`Gravado em ${fileURLToPath(OUT)} (cards/indexes/pricing + manifest/chunks).`);
}

await run();

// Catálogo do One Piece Card Game (Bandai) a partir da TCGCSV (tcgcsv.com),
// que republica diariamente os dados públicos do TCGplayer (categoria 68):
// sets ("groups"), cartas ("products") e preços de mercado em USD. Arquivos
// estáticos, sem API key. Roda no BUILD (e dá pra rodar local).
//
// Como o Lorcana, o One Piece é pequeno o bastante (~8k cartas) pra gerar o
// catálogo INTEIRO (sem chunks/manifest): um window.TCG_CARDS completo em
// data/onepiece/, que o loadCatalog do shared.js consome direto.
//
// Identidade da carta: o TCGplayer repete o "Number" (OP01-001) entre a arte
// base e as alt-arts (produtos separados), então o id do catálogo é o
// productId (estável e único): "op-<productId>". O campo `number` guarda o
// código oficial pra exibição/checklist.
//
// Imagens: CDN do TCGplayer (tcgplayer-cdn.tcgplayer.com, já liberado na CSP
// e no SW por causa das cartas JP da PPT). _in_1000x1000 = alta resolução.
// Produto sem foto no TCGplayer (imageCount 0) usa a da carta-irmã: pela regra,
// só a Release Event/Pre-Release com a carta do mesmo set, porque o One Piece
// repete o número na arte alternativa e nas promos (scripts/lib/imagem-da-irma.mjs).
// As dos decks prontos e as promos que só ganharam selo vêm conferidas uma a uma
// em scripts/data/onepiece-foto-de-outra-tiragem.json, junto com as 22 em que o
// TCGplayer mostra o cartaz "Image Coming Soon" no lugar da foto (27/12/2026).
//
//   node scripts/sync-onepiece.mjs
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dataDoGrupo, writeGameCatalog } from "./lib/sync-common.mjs";
import { desempataSetIds } from "./lib/setid-unico.mjs";
import { nomeDoSet } from "./lib/nome-do-set.mjs";
import { fotosDasIrmas, REGRAS_ONEPIECE } from "./lib/imagem-da-irma.mjs";

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/onepiece/", ROOT);
const API = "https://tcgcsv.com/tcgplayer/68";
const UA = "Sleevu (sleevu.app) catalog sync";
// Mesma arte em outra tiragem, conferida na imagem (ver o "_" do arquivo).
const { pares } = JSON.parse(await readFile(new URL("scripts/data/onepiece-foto-de-outra-tiragem.json", ROOT), "utf8"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const imagemDoProduto = (productId) => `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_in_1000x1000.jpg`;

// ── Logos de set (sites oficiais da Bandai) ────────────────────────────────
// O TCGplayer não tem logo de set. As páginas de produto da Bandai têm o LOGO
// TRANSPARENTE do set (tipo "ROMANCE DAWN" estilizado) — mas só nas gerações
// mais novas de página (OP05/09/13/14/15/16, EB03/04, PRB02, ST23-30…); os sets
// antigos não têm logo público em site nenhum (auditado: EN, JP, Asia-EN, wiki,
// Limitless, agregadores). Modelo IGUAL ao do Lorcana: logo próprio quando
// existe; sem ele o setLogo fica vazio e o site desenha o nome do set. Tudo
// hospedado local em set-logos/.
//
// Logo que JÁ está em set-logos/ vence e não é rebaixado (2026-10-17). Antes o
// sync caçava na Bandai a cada build e, sem achar, zerava o setLogo — um logo
// recortado à mão nunca chegava à produção. Caso que motivou: o OP-17 (The
// World's Strongest Warriors) ganhou uma página especial de 4º aniversário; o
// products/op17.html é só um <meta refresh> pra ela, e lá os candidatos a
// "logo" são o selo do aniversário e o logo da marca, não o título do set.
const LOGOS_DIR = new URL("set-logos/", OUT);
async function localLogo(code) {
  for (const ext of ["webp", "png"]) {
    try {
      await access(new URL(`${code}.${ext}`, LOGOS_DIR));
      return `data/onepiece/set-logos/${code}.${ext}`;
    } catch { /* tenta a próxima extensão */ }
  }
  return null;
}
const UA_HEADERS = { "User-Agent": "Mozilla/5.0 (Sleevu catalog sync; sleevu.app)" };
const normCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// "OP04 PRE"/"OP15 RE"/"ST-30" -> código base do produto ("op04"/"op15"/"st30").
const baseCode = (setId) => {
  const m = normCode(setId).match(/^(OP|EB|PRB|ST)(\d+)/);
  return m ? (m[1] + m[2]).toLowerCase() : null;
};

// Candidato a logo de set numa página de produto: "logo.webp"/"mv_logo.png"/
// "sp_logo.webp"/"mv/logo.webp"… excluindo os logos do SITE (menu, marca, rodapé).
const LOGO_CAND = /(?:mv[\/_]|sp_|pc_)?logo[^"']*\.(?:webp|png)/i;
const LOGO_EXCL = /\/common\/|menulogo|logo_op[._]|logo_bcg|logo_tcg|bandai|metaverse|footer|anniv|enquete|logo_dash|noimage/i;
async function pageLogo(url) {
  try {
    const r = await fetch(url, { headers: UA_HEADERS });
    if (!r.ok) return null;
    const html = await r.text();
    const srcs = [...html.matchAll(/src="([^"]+\.(?:webp|png)[^"]*)"/g)].map((m) => m[1]);
    const hits = srcs.filter((s) => LOGO_CAND.test(s) && !LOGO_EXCL.test(s));
    if (!hits.length) return null;
    hits.sort((a, b) => (/sp_/.test(a) ? 1 : 0) - (/sp_/.test(b) ? 1 : 0)); // pc/mv > sp
    return new URL(hits[0], r.url).href; // resolve contra a URL FINAL (redirects)
  } catch (e) { return null; }
}

// Caça o logo de um código de produto nos 3 sites oficiais (EN -> JP -> Asia-EN;
// os logos trazem o título em inglês mesmo no site JP).
async function fetchSetLogo(code) {
  const dir = code.startsWith("st") ? "decks" : "boosters";
  const urls = [
    `https://en.onepiece-cardgame.com/products/${dir}/${code}.php`,
    `https://en.onepiece-cardgame.com/products/${code}.html`,
    `https://www.onepiece-cardgame.com/products/${dir}/${code}.php`,
    `https://asia-en.onepiece-cardgame.com/products/${dir}/${code}.php`
  ];
  for (const u of urls) {
    const hit = await pageLogo(u);
    if (hit) return hit;
    await sleep(60);
  }
  return null;
}


// Baixa o logo 1x por código base e devolve o caminho local no site.
const downloadedLogos = new Map(); // baseCode -> caminho relativo (ou null)
async function downloadSetLogo(code) {
  if (downloadedLogos.has(code)) return downloadedLogos.get(code);
  const local = await localLogo(code);
  if (local) { downloadedLogos.set(code, local); return local; }
  const url = await fetchSetLogo(code);
  let rel = null;
  if (url) {
    try {
      const r = await fetch(url, { headers: UA_HEADERS });
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length >= 500) {
          const ext = /\.png(\?|$)/i.test(url) ? "png" : "webp";
          await mkdir(LOGOS_DIR, { recursive: true });
          await writeFile(new URL(`${code}.${ext}`, LOGOS_DIR), buf);
          rel = `data/onepiece/set-logos/${code}.${ext}`;
        }
      }
    } catch (e) { /* fica no genérico */ }
  }
  downloadedLogos.set(code, rel);
  return rel;
}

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
// "Portgas.D.Ace (001)" -> "Portgas.D.Ace" (o número já vai no campo number;
// sufixos informativos tipo "(Alternate Art)"/"(Manga)" ficam no nome).
const cleanName = (name) => String(name).replace(/\s*\(\d{2,4}\)\s*/g, " ").replace(/\s{2,}/g, " ").trim();

// A ABREVIAÇÃO do grupo não é estável na fonte: em 18/08/2026 a TCGplayer
// trocou "EB-03" por "EB-03-04" no groupId 24545 — mesmas 94 cartas, mesmo
// nome — e o build parou na régua de estabilidade de id (lint-catalog), certo
// em parar: setId é slug de URL (o link de set carrega setId=) e é a chave do
// logo local (set-logos/eb03.webp). Rename da fonte não pode reescrever o que
// já foi publicado, então o setId é fixado pelo groupId, que é o que de fato
// não muda. Entrada nova aqui só quando a fonte renomear um set JÁ publicado.
const ABREV_FIXA = { 24545: "EB-03" };

async function run() {
  console.log("One Piece: buscando sets (TCGCSV cat. 68)…");
  const groups = listOf(await api("/groups"));
  console.log(`  ${groups.length} sets.`);

  const cards = [];
  const marcas = []; // onde começam as cartas de cada grupo (desempate de setId, depois do laço)
  const pricing = {}; // { id: { u, uf } } — USD market do TCGplayer
  // Produtos de TODOS os grupos: a irmã da Release Event está no set base.
  const irmas = fotosDasIrmas({ ...REGRAS_ONEPIECE, pares });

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
    // Preço por produto e acabamento (subTypeName: Normal | Foil).
    const priceBy = new Map();
    for (const p of prices) {
      const v = Number(p.marketPrice) > 0 ? p.marketPrice : (Number(p.midPrice) > 0 ? p.midPrice : 0);
      if (v > 0) priceBy.set(`${p.productId}|${p.subTypeName}`, r2(v));
    }

    // Cartas = produtos com "Number" no extendedData (o resto é selado: caixas,
    // packs, decks — não entram no catálogo de colecionáveis).
    const setCards = products.filter((p) => ext(p, "Number"));
    if (!setCards.length) { console.log(`  ${g.abbreviation || g.groupId} ${g.name}: 0 cartas (só selados)`); continue; }

    const setId = ABREV_FIXA[g.groupId] || g.abbreviation || String(g.groupId);
    marcas.push({ groupId: g.groupId, setId, de: cards.length });
    const release = dataDoGrupo(g);
    for (const p of setCards) {
      const id = `op-${p.productId}`;
      const normal = priceBy.get(`${p.productId}|Normal`);
      const foil = priceBy.get(`${p.productId}|Foil`);
      const pr = {};
      if (normal) pr.u = normal;
      if (foil) pr.uf = foil;
      if (!pr.u && pr.uf) pr.u = pr.uf; // só-foil: foil vira a referência
      if (Object.keys(pr).length) pricing[id] = pr;

      const card = {
        id,
        name: cleanName(p.name),
        // Nome do grupo do TCGplayer sem o jogo na frente (2026-11-02):
        // contrato 7 do docs/CATALOGO.md, regra em scripts/lib/nome-do-set.mjs.
        set: nomeDoSet("onepiece", g.name),
        setId,
        number: ext(p, "Number"),
        setTotal: setCards.length,
        setReleaseDate: release,
        rarity: ext(p, "Rarity"),
        artist: "", // o TCGplayer não expõe ilustrador do One Piece
        language: "en",
        image: imagemDoProduto(p.productId),
        variants: foil && normal ? ["Normal", "Foil"] : (foil && !normal ? ["Foil"] : ["Normal"]),
        // extras do One Piece (detalhe/busca futura; pequenos):
        opColor: ext(p, "Color") || null,
        cardType: ext(p, "CardType") || null,
        cost: ext(p, "Cost") || null,
        power: ext(p, "Power") || null
      };
      cards.push(card);
      irmas.anota(p, g, ext(p, "Number"), card);
    }
    console.log(`  ${setId} ${g.name}: ${setCards.length} cartas`);
  }
  console.log((await irmas.aplica(imagemDoProduto)).resumo);

  // Dois grupos com a mesma abreviação não podem dividir um setId: um dos
  // sets some da tela de Sets (ver scripts/lib/setid-unico.mjs). Tem de rodar
  // aqui, com `cards` ainda na ordem em que os grupos entraram.
  desempataSetIds(cards, marcas);

  // Ordena por set e número oficial (OP16-001 < OP16-002 < ... < OP16-118).
  cards.sort((a, b) => a.setId.localeCompare(b.setId) || a.number.localeCompare(b.number, undefined, { numeric: true }) || a.id.localeCompare(b.id));
  console.log(`Total: ${cards.length} cartas, ${Object.keys(pricing).length} com preço.`);

  // setLogo: logo TRANSPARENTE do set (Bandai) quando existe; sem logo próprio
  // o site desenha o NOME do set como título.
  console.log("One Piece: buscando logos de set (Bandai EN/JP/Asia)…");
  const logoBySet = {};
  const setIds = [...new Set(cards.map((c) => c.setId))];
  for (const setId of setIds) {
    const code = baseCode(setId);
    if (!code) continue;
    const rel = await downloadSetLogo(code);
    if (rel) { logoBySet[setId] = rel; console.log(`  ${setId}: logo ✓`); }
    await sleep(80);
  }
  console.log(`  ${Object.keys(logoBySet).length}/${setIds.length} sets com logo próprio (resto: nome do set).`);
  // Sem logo PRÓPRIO do set -> vazio, e o site desenha o nome do set como
  // título (ver .set-logo-placeholder no app.js). Saíram a marca genérica e a
  // arte da 1ª carta: nenhuma das duas identifica O SET.
  for (const c of cards) { c.setLogo = logoBySet[c.setId] || ""; }

  // Índices no formato { name, cardIds } (páginas Sets/Artistas). Sem artistas:
  // o TCGplayer não expõe ilustrador, então o índice fica vazio e a página de
  // Artistas não lista nada pro One Piece.
  const bySet = new Map();
  for (const c of cards) { if (!bySet.has(c.set)) bySet.set(c.set, []); bySet.get(c.set).push(c.id); }
  const indexes = {
    sets: [...bySet.entries()].map(([name, cardIds]) => ({ name, cardIds })).sort((a, b) => a.name.localeCompare(b.name)),
    artists: []
  };

  // Modo prod = manifest real + chunks por set (o front baixa sob demanda).
  await writeGameCatalog(OUT, { cards, indexes, pricing, webDir: "data/onepiece/" });
  console.log(`Gravado em ${fileURLToPath(OUT)} (cards/indexes/pricing + manifest/chunks).`);
}

await run();

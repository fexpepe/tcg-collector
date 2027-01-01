// Pré-renderização de SEO do catálogo (páginas de set de TODOS os jogos).
//
// O app é uma SPA/MPA: /sets e detail.html montam tudo no cliente, então o
// Googlebot vê uma casca vazia e não indexa "Base Set", "OP-01" etc. Este script
// gera, no build (CI, depois dos syncs), UMA página HTML ESTÁTICA por set
// em /games/<jogo>/<set>.html — com <title>, meta description, Open Graph, JSON-LD e a
// lista de cartas (nome, número, imagem) já no HTML. É a "porta do Google": a
// pessoa cai numa página real e legível e clica pra abrir o app interativo
// (detail.html?game=<slug>, que grava a sessão do jogo). Também (re)gera o
// sitemap.xml com todas essas URLs, a página /games (todos os jogos), a casca
// da página de carta (montada na borda, ver functions/games/) e os mapas que a
// borda lê (data/game-pages/).
//
// Fontes de dados:
//   pokemon  -> chunks por set gerados pelo sync: data/sets/<lang>/<id>.json
//   lorcana  -> data/lorcana/cards.js  (window.TCG_CARDS)
//   onepiece -> data/onepiece/cards.js (window.TCG_CARDS, inclui os vintage)
//
// Roda com: node scripts/prerender-catalog.mjs
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { readGlobalVar, slug as slugDoChunk, winSafeName } from "./lib/sync-common.mjs";
// Código IMPRESSO da carta ("009/094", "4/102"), a mesma régua do cardCode do
// site. É o que vai pro <title>/description/JSON-LD: quem procura no Google
// digita "nome + código impresso", e o número cru do catálogo ("9") não casa.
import { cardCode } from "./lib/card-code.mjs";
// Todo JSON-LD daqui passa por este helper, nunca pelo JSON.stringify cru: um
// nome de deck com "</script>" fechava o bloco e injetava HTML no <head> (ver
// o porquê em scripts/lib/json-ld.mjs; tests/json-ld.test.mjs confere).
import { jsonLdSeguro } from "./lib/json-ld.mjs";
import { resumos } from "../functions/blog/_guias.js";
import { catalogStats, reports, reportHtml, catalogCsv, sampleSheet } from "./lib/catalog-stats.mjs";
import { montaSitemaps, enderecosDoPost } from "./lib/sitemap.mjs";
// Endereço de cada jogo (/games/<url>) e o nome de cada carta no endereço:
// moram em functions/_lib porque a borda usa a mesma régua (ver lá).
import { JOGOS_URL, jogoDaUrl, idiomaDoJogo } from "../functions/_lib/jogos.js";
import { slugify } from "../functions/_lib/slug-carta.js";
import { fatiaDoLegado } from "../functions/_lib/borda.js";
// De-para dos sets renomeados (endereço antigo -> setId), ver o módulo.
import { enderecosRenomeados } from "./lib/sets-renomeados.mjs";
import { resolveMergedId } from "./lib/set-supersede.mjs";
// Página de set de cada jogo e o endereço de cada carta (a régua saiu daqui
// pra lib), e o registro das cartas que mudaram de set.
import { paginasDoJogo } from "./lib/paginas-de-set.mjs";
import { destinosDasMovidas } from "./lib/cartas-movidas.mjs";
// Cabeçalho das páginas estáticas (marcação + CSS do celular).
import { ESTILO_DO_CABECALHO, cabecalhoEstatico } from "../functions/_lib/cabecalho-estatico.js";
// Textos da /games, do artista e do deck nos três idiomas (2026-12-03): o
// HTML sai no idioma da página e com as marcas data-tx*, e o mesmo arquivo,
// carregado pela página, traduz pra quem lê em outro idioma. Script clássico:
// pendura globalThis.SleevuEstatica.
import "../src/estatica-textos.js";
const { tx: TX, marca: MARCA, LOCALE: LOCALE_ESTATICA } = globalThis.SleevuEstatica;
// O idioma em que estas três páginas saem: o do <html lang>, do título, da
// descrição, do og e do JSON-LD, que é o que o robô lê. Inglês desde o passo 3
// da troca de público (2026-12-04, ADR-6 do docs/seo/IMPLEMENTATION.md); até
// ali era o português. Um lugar só: o <html lang> sai daqui também.
const IDIOMA_ESTATICA = "en";
const LANG_ESTATICA = LOCALE_ESTATICA[IDIOMA_ESTATICA];
const tEst = (chave, vars) => TX(IDIOMA_ESTATICA, chave, vars);
// Script que traduz estas páginas no navegador, logo depois do theme.js.
const SCRIPT_ESTATICA = '<script defer src="/src/estatica-textos.js"></script>';
// Textos e réguas da página de set (título, data, uma carta por número): a
// página pt é a tela do app decorada NA BORDA (functions/games/) e a -en sai
// daqui, então os dois lados leem o mesmo módulo.
import { SET_L10N, cardsForLang, nomeDoSetNoTitulo } from "../functions/_lib/pagina-set.js";
import { imagemDePrevia } from "../functions/_lib/pagina-carta.js";
// Foto da grade pelo espelho de imagens, com a origem de reserva (2026-12-02).
import { fotoDaGrade, preconexaoDaGrade, SIZES_GRADE_ESTATICA } from "./lib/img-estatica.mjs";

const ORIGIN = "https://sleevu.app";
// Os hosts que o espelho (img.sleevu.app) já cobre, gravados pelo
// apply-img-mirror.mjs no passo do deploy logo antes deste. Sem o arquivo
// (rodando local, ou espelho fora do ar no deploy) a lista é vazia e a grade
// sai com a foto da origem, como antes do espelho.
const ESPELHO_IMG = (() => {
  try { return JSON.parse(readFileSync(join("out", "img-mirror.json"), "utf8")); } catch { return { hosts: [], geracoes: {}, intermediaria: [] }; }
})();
const SETS_DIR = "data/sets";
// Páginas de set em /games/<jogo>/<set> desde 2026-09-30 (antes, /set/<slug>,
// um diretório só pra todos os jogos). O endereço antigo responde 301
// (functions/set/[slug].js, com o mapa legado-sets.json daqui).
const GAMES_DIR = "games";
// Mapas que a borda lê (functions/games/, functions/set/, functions/card/).
const MAPAS_DIR = join("data", "game-pages");

// Jogos prerenderizados, na ordem (a ordem fixa mantém os slugs estáveis entre
// builds quando dois sets de jogos diferentes têm o mesmo nome).
// TODOS os jogos com catálogo entram. O app (detail.html) é `noindex` de
// propósito — quem indexa é a página estática daqui, com o conteúdo já no HTML.
// Só que ela existia para 5 jogos: pra Magic, YGO, Digimon, FAB, Gundam, DBFW,
// Riftbound e Union Arena o catálogo inteiro do site era invisível pro Google,
// justamente os jogos onde "lista de cartas do set X" é a busca mais comum.
// O loadGameSets é genérico (lê data/<slug>/cards.js), então cada linha aqui é
// literalmente o jogo ganhando SEO.
const GAMES = [
  { slug: "pokemon", label: "Pokémon TCG" },
  { slug: "magic", label: "Magic: The Gathering" },
  { slug: "lorcana", label: "Disney Lorcana" },
  { slug: "onepiece", label: "One Piece Card Game" },
  { slug: "ygo", label: "Yu-Gi-Oh!" },
  { slug: "digimon", label: "Digimon Card Game" },
  { slug: "fab", label: "Flesh and Blood" },
  { slug: "unionarena", label: "Union Arena" },
  { slug: "dbfw", label: "Dragon Ball Fusion World" },
  { slug: "dbs", label: "Dragon Ball Super Card Game Masters" },
  { slug: "gundam", label: "Gundam Card Game" },
  { slug: "swu", label: "Star Wars: Unlimited" },
  { slug: "cyberpunk", label: "Cyberpunk TCG" },
  { slug: "sorcery", label: "Sorcery: Contested Realm" },
  { slug: "riftbound", label: "Riftbound" },
  { slug: "narutocg", label: "Naruto Card Game (2027)" },
  { slug: "naruto", label: "Naruto Card Game" },
  { slug: "hxh", label: "Hunter × Hunter Carddass" },
  { slug: "dbc", label: "Dragon Ball Carddass" },
  { slug: "dbsb", label: "Dragon Ball Super Battle" },
  { slug: "dbva", label: "Dragon Ball Visual Adventure" },
  { slug: "dbbw", label: "Dragon Ball Super Barcode Wars" },
  { slug: "wow", label: "World of Warcraft TCG" },
  { slug: "lotr", label: "The Lord of the Rings TCG" },
  { slug: "dbz", label: "Dragon Ball Z CCG" },
  { slug: "harrypotter", label: "Harry Potter Trading Card Game" },
  { slug: "weiss", label: "Weiß Schwarz" },
  { slug: "godzilla", label: "Godzilla Card Game" },
  { slug: "palworld", label: "Palworld Official Card Game" },
  { slug: "fftcg", label: "Final Fantasy Trading Card Game" },
  { slug: "grandarchive", label: "Grand Archive TCG" },
  { slug: "hololive", label: "hololive Official Card Game" },
  { slug: "shadowverse", label: "Shadowverse: Evolve" },
  { slug: "vanguard", label: "Cardfight!! Vanguard" },
  { slug: "duelmasters", label: "Duel Masters" },
  { slug: "narutomythos", label: "Naruto Mythos TCG" },
  { slug: "narutokayou", label: "Naruto Kayou" },
  { slug: "herorush", label: "Marvel Hero Rush" },
  { slug: "ikorr", label: "Rush of Ikorr" },
  { slug: "mbc", label: "Miracle Battle Carddass" },
  { slug: "cdm", label: "Carddass Masters" },
  { slug: "gcd", label: "Gundam Carddass" },
  { slug: "gw", label: "Gundam War" },
  { slug: "seiya", label: "Saint Seiya Carddass" },
  { slug: "seiyatc", label: "Saint Seiya Trading Collection" },
  { slug: "seiyacr", label: "Saint Seiya Crusade" },
  { slug: "fma", label: "Fullmetal Alchemist Carddass" },
  { slug: "pcd", label: "Pokémon Carddass" },
  { slug: "pcda", label: "Pokémon Carddass Anime Collection" },
  { slug: "narutoboruto", label: "Naruto Boruto Card Game" },
  { slug: "narutotc", label: "Naruto Trading Cards" }
];

// SEM piso de cartas por set, de propósito. Um piso (mesmo baixo, tipo 3)
// tiraria a página de ~20 sets promo do Pokémon e do One Piece que já estão no
// ar há meses — URL indexada que some vira 404, e isso custa mais do que
// ganharia evitando página fina. Set de 2 cartas é conteúdo legítimo pra quem
// procura por ele pelo nome.

// A CSP vem do header em _headers (política única do site inteiro) — estas
// páginas não levam <meta> de CSP, como as demais.

// Páginas estáticas do site (base do sitemap), extensionless como o CF Pages serve.
// Só páginas PÚBLICAS e indexáveis. As telas pessoais (dashboard, collection,
// wishlist, portfolio, binders, sales, graded, my-decks…) saíram: todas exigem
// sessão e redirecionam pro login, então o buscador indexava um redirecionamento
// — página fina, zero valor de busca. Desde 2026-12-04 elas levam noindex (e
// não mais o Disallow, que impedia o robô de ler o noindex), e sitemap ×
// indexação precisam concordar: anunciar no sitemap uma URL com noindex ou
// bloqueada no robots vira erro no Search Console.
// /decks é a galeria PÚBLICA da comunidade e fica.
// /games (todos os jogos) entrou no lugar de /sets em 2026-09-30: a tela de Sets
// sem jogo abre no jogo da sessão e leva noindex (functions/sets.js); cada
// jogo tem a sua, em /games/<jogo> (sitemap-games.xml).
const STATIC_URLS = [
  "/", "/hub", "/vintage", "/explore", "/search", "/cards", "/pokedex", "/lore", "/games", "/artists", "/trainers",
  "/decks", "/blog", ...Object.values(reports),
  // Ferramentas (2026-10-01): o índice, o Guia de condição e o Centering Tool,
  // que são públicos, nos endereços em inglês (/ferramentas e /condicao são
  // 301 e não entram: sitemap só anuncia o destino). A Troca entrou em
  // 2026-10-27, quando deixou de exigir login (segue em /troca). O Sleeves
  // exige login e fica de fora, como as telas pessoais.
  "/tools", "/condition", "/centering", "/troca",
  "/about", "/whats-new", "/lancamentos", "/comparar", "/faq", "/help", "/connect-ai", "/privacy", "/terms", "/parents"
];

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, "&#39;");
}
// Imagens/logos podem ser URL absoluta (CDNs) ou caminho relativo à raiz do site
// (ex.: data/onepiece/set-logos/x.png). A página vive em /games/<jogo>/, então
// caminho relativo precisa virar absoluto pra não resolver dentro dela.
function absUrl(u) {
  const s = String(u || "");
  if (!s) return s;
  // ABSOLUTA de verdade (com origem), não só root-relative: og:image e o campo
  // `image` do JSON-LD são IGNORADOS pelos crawlers quando relativos — a prévia
  // de compartilhamento (WhatsApp/Facebook/Slack) sumia em ~685 páginas e o
  // Product perdia o rich result. Em <img src> a URL absoluta funciona igual.
  return /^https?:\/\//.test(s) ? s : `${ORIGIN}/` + s.replace(/^\/+/, "");
}
// Miniatura da GRADE (set em inglês e artista). O catálogo guarda a URL do
// scan grande — o `high.png` de 288 KB no Pokémon, o JPEG de 1000 px no
// TCGplayer —, e numa página de 200 cartas isso é dezenas de MB pra desenhar
// quadradinhos. Desde 2026-12-02 a foto sai do espelho (300/450/600 em WebP,
// as larguras da grade do app) com a origem de reserva no data-reserva, que o
// src/theme.js usa se o espelho ainda não tiver a carta; o porquê e a medição
// estão em scripts/lib/img-estatica.mjs. Sem espelho, a origem: low.webp com
// srcset pro high.webp na TCGdex, a URL do catálogo nas outras fontes.
// width/height = a proporção da carta, pra a grade não pular enquanto carrega.
function imgDaGrade(c, alt, prioridade) {
  const f = fotoDaGrade(absUrl(c.image), ESPELHO_IMG);
  const srcset = f.srcset ? ` srcset="${escapeAttr(f.srcset)}" sizes="${SIZES_GRADE_ESTATICA}"` : "";
  const reserva = f.reserva
    ? ` data-reserva="${escapeAttr(f.reserva)}"${f.reservaSrcset ? ` data-reserva-srcset="${escapeAttr(f.reservaSrcset)}"` : ""}`
    : "";
  return `<img class="pr-card-img" src="${escapeAttr(f.src)}"${srcset}${reserva} alt="${escapeAttr(alt)}"${prioridade} decoding="async" width="245" height="342">`;
}
// A tag de pré-conexão da página: o host da primeira carta com foto, que é o
// LCP (o espelho, ou a origem quando o host não está nele). Antes era a TCGdex
// fixa em toda página de set, inclusive nas do Magic e do One Piece.
function preconexaoHtml(cards) {
  const host = preconexaoDaGrade(cards.filter((c) => c.image).map((c) => absUrl(c.image)), ESPELHO_IMG, ORIGIN);
  return host ? `\n    <link rel="preconnect" href="${escapeAttr(host)}">` : "";
}
// De qual chunk (data/…/<set>.json) veio cada carta. A página da carta é
// montada na borda a partir dos MESMOS chunks que o app baixa, e o mapa de
// cada jogo (data/game-pages/<jogo>.json) diz quais chunks formam cada página
// de set. WeakMap e não um campo na carta: a carta segue igual pro resto do
// script (artistas, ranking).
const ARQUIVO_DA_CARTA = new WeakMap();

// Pokémon: lê todos os chunks data/sets/<lang>/<id>.json e agrupa as cartas por
// NOME de set (exatamente como o app: cards.filter(c => c.set === nome)).
function loadPokemonSets() {
  const byName = new Map();
  if (!existsSync(SETS_DIR)) return byName;
  for (const lang of readdirSync(SETS_DIR)) {
    const dir = join(SETS_DIR, lang);
    let files;
    try { files = readdirSync(dir).filter((f) => f.endsWith(".json")); } catch { continue; }
    for (const file of files) {
      let cards;
      try { cards = JSON.parse(readFileSync(join(dir, file), "utf8")); } catch { continue; }
      if (!Array.isArray(cards)) continue;
      for (const card of cards) {
        const name = card.set;
        if (!name) continue;
        if (card.retired) continue; // chunk congelado de set aposentado: não entra na página do set
        ARQUIVO_DA_CARTA.set(card, `${SETS_DIR}/${lang}/${file}`);
        if (!byName.has(name)) byName.set(name, []);
        byName.get(name).push(card);
      }
    }
  }
  return byName;
}

// Onde mora o chunk de cada set de um jogo: o `file` do manifest do jogo (o
// nome do chunk leva sufixo quando dois setIds dão o mesmo nome de arquivo, então
// não dá pra deduzir do setId). O manifest só existe no build; sem ele (rodando
// local) o nome é deduzido sem o sufixo, o que basta pra testar.
async function arquivosDosSets(game) {
  const manifest = await readGlobalVar(new URL(`../data/${game}/manifest.generated.js`, import.meta.url), "TCG_MANIFEST");
  const porSet = new Map();
  for (const e of (manifest && Array.isArray(manifest.sets) ? manifest.sets : [])) {
    if (e && e.id != null && e.file) porSet.set(String(e.id), e.file);
  }
  return (chave) => porSet.get(chave) || `data/${game}/sets/${winSafeName(slugDoChunk(chave) || "set")}.json`;
}

// Demais jogos: catálogo inteiro num cards.js (window.TCG_CARDS). Carta
// aposentada fica de fora, como no Pokémon: é a mesma régua que a borda usa
// pra reconstruir a página do set (functions/_lib/slug-carta.js).
async function loadGameSets(slug) {
  const byName = new Map();
  let cards = await readGlobalVar(new URL(`../data/${slug}/cards.js`, import.meta.url), "TCG_CARDS");
  // No checkout, os dois catálogos maiores só têm as fatias versionadas.
  const dir = join("data", slug, "sets");
  if (!cards && (slug === "magic" || slug === "ygo") && existsSync(dir)) {
    cards = readdirSync(dir).filter(f => f.endsWith(".json")).sort()
      .flatMap(f => JSON.parse(readFileSync(join(dir, f), "utf8")));
  }
  if (!Array.isArray(cards)) return byName;
  const arquivoDo = await arquivosDosSets(slug);
  for (const card of cards) {
    const name = card.set;
    if (!name) continue;
    if (card.retired) continue;
    // Mesma chave do chunk do writeGameCatalog (sync-common): setId, senão o nome.
    ARQUIVO_DA_CARTA.set(card, arquivoDo(String(card.setId || card.set || "sem-set")));
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(card);
  }
  return byName;
}

// CSS das páginas pré-renderizadas. Inline de propósito: são páginas de
// ENTRADA (a pessoa chega do Google), e um request bloqueante a mais antes do
// primeiro paint custa mais que os 2 KB daqui. Compartilhado entre a página de
// set e a de artista — separadas, elas divergiriam no primeiro ajuste. O
// cabeçalho do celular vem de functions/_lib/cabecalho-estatico.js, pela mesma
// razão.
const PR_STYLE = `    <style>
${ESTILO_DO_CABECALHO}
      .pr-wrap { max-width: 1100px; margin: 0 auto; padding: 0 20px 48px; }
      .pr-hero { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; margin: 24px 0 8px; }
      .pr-hero-logo { max-height: 96px; max-width: 260px; width: auto; height: auto; }
      .pr-hero-name { font-size: 1.6rem; }
      .pr-hero h1 { margin: 0 0 4px; font-size: 1.7rem; }
      .pr-sub { color: var(--muted, #9aa0aa); margin: 0; }
      /* 44px de alvo de toque no celular (era 40: 10px de padding + a linha). */
      .pr-cta { display: inline-flex; align-items: center; min-height: 44px; box-sizing: border-box; margin: 14px 0 4px; padding: 10px 18px; border-radius: 10px; background: var(--accent, #e63946); color: var(--on-accent, #fff); font-weight: 600; text-decoration: none; }
      /* minmax de 120px, não 150 nem 130. O 130 foi calculado pra 390px, mas a
         medição em 360px (iPhone SE, Galaxy A) mostrou a grade com 265px úteis:
         130+16+130 = 276 estourava por ONZE pixels e a página caía pra UMA
         carta por linha, gigante e esticada — o mesmo defeito que o 130 tinha
         vindo consertar, uma faixa de tela abaixo. Com 120 cabem duas em 265px,
         e no desktop o número de colunas não muda. */
      .pr-grid { list-style: none; padding: 0; margin: 24px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 16px; }
      /* Mesma razão do .card-tile no styles.css: são 200+ cartas numa página só
         e o navegador não precisa diagramar as que estão fora da tela. Aqui o
         palpite de altura é firme (a imagem é 245x342 numa coluna de ~150px,
         mais a linha do nome), então a rolagem não estica nem encolhe. */
      .pr-card { content-visibility: auto; contain-intrinsic-size: auto 240px; }
      .pr-card a { text-decoration: none; color: inherit; display: block; }
      /* Fundo de quem ainda está carregando: --panel, como o .prc-img da página
         de carta. Era --surface-2, que não existe no styles.css — valia sempre o
         fallback escuro, e no tema claro a grade virava uma parede de quadrados
         pretos até as imagens chegarem. Ninguém via porque o theme.js dava 404
         em produção e estas páginas nunca saíam do escuro (29/09/2026). */
      .pr-card-img { width: 100%; height: auto; border-radius: 8px; display: block; background: var(--panel, #1a1c22); }
      .pr-card-noimg { display: block; padding: 20px 8px; text-align: center; }
      .pr-card-meta { display: block; margin-top: 6px; font-size: 0.85rem; }
      .pr-card-num { color: var(--muted, #9aa0aa); }
      /* Trilha Jogos > jogo > set (páginas de set, desde 2026-09-30). */
      .pr-trilha { margin-top: 18px; font-size: 13px; color: var(--muted, #9aa0aa); }
      .pr-trilha a { color: var(--muted, #9aa0aa); text-decoration: none; }
      .pr-trilha a:hover { text-decoration: underline; }
      .pr-others { margin-top: 40px; }
      .pr-others ul { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 8px 16px; }
      .pr-others a { color: var(--accent, #e63946); text-decoration: none; }
      /* Página de ARTISTA: só o que ela tem além da de set. */
      .pr-more { margin: 20px 0 0; color: var(--muted, #9aa0aa); }
      .pr-more a { color: var(--accent, #e63946); }
      .pr-hero-meta { color: var(--muted, #9aa0aa); margin: 0; }
    </style>`;

function setPageHtml(page, canonical, otherSets, lang) {
  const L = SET_L10N[lang] || SET_L10N.pt;
  const isEn = L === SET_L10N.en;
  const { name, rep, game, gameLabel } = page;
  // A LISTA da página é uma carta por número, na língua desta variante (ver
  // cardsForLang). O page.cards cru segue intacto pro resto do script — o
  // ranking de cartas top precisa de cada impressão, que tem página própria.
  const cards = cardsForLang(page.cards, isEn ? "en" : "pt");
  const total = rep.setTotal || cards.length;
  // O total IMPRESSO, 0 quando o catálogo não o tem: é o que decide se a lista
  // é "completa" e se há "N cartas oficiais" pra dizer (ver listaCompleta).
  const impresso = Number(rep.setTotal) || 0;
  const dateHuman = L.fmtDate(rep.setReleaseDate);
  const title = L.title(nomeDoSetNoTitulo(name, rep, jogoDaUrl(page.url)), gameLabel);
  const desc = L.desc(cards.length, name, gameLabel, dateHuman, impresso);
  const ogImage = imagemDePrevia(rep.setLogo) || `${ORIGIN}/og-image.png`;
  const baseDoJogo = `/games/${page.url}`;
  const baseDoSet = `${baseDoJogo}/${page.slug}`;
  // hreflang: cada variante aponta pra si e pra irmã; en é o x-default (quem
  // busca num idioma que não temos cai no inglês, como no app — ver
  // functions/_lib/pagina-set.js, que tem que dizer o mesmo).
  const altPt = `${ORIGIN}${baseDoSet}`;
  const altEn = `${ORIGIN}${baseDoSet}-en`;
  // Cada miniatura leva pra página da CARTA (montada na borda, uma pra cada
  // carta do catálogo). Antes todas iam pro mesmo link do app, e o Google não
  // tinha caminho do set pras cartas.
  const urlDaCarta = (c) => `${baseDoSet}/${page.slugsCartas.get(String(c.id))}`;
  const hreflangs = `
    <link rel="alternate" hreflang="pt-BR" href="${escapeAttr(altPt)}">
    <link rel="alternate" hreflang="en" href="${escapeAttr(altEn)}">
    <link rel="alternate" hreflang="x-default" href="${escapeAttr(altEn)}">`;
  // O botão leva pra tela do set no app, que mora no endereço pt do set desde
  // 2026-10-01 (o jogo e o set saem do próprio endereço).
  const appUrl = baseDoSet;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${name} — ${gameLabel}`,
    url: canonical,
    description: desc,
    isPartOf: { "@type": "WebSite", "@id": ORIGIN + "/#website", name: "Sleevu", url: ORIGIN + "/" },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: cards.length,
      itemListElement: cards.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: `${c.name}${c.number ? ` ${cardCode({ id: c.id, number: c.number, setTotal: c.setTotal || total })}` : ""}`,
        url: `${ORIGIN}${urlDaCarta(c)}`,
        image: absUrl(c.image) || undefined
      }))
    }
  };
  // Trilha Jogos > jogo > set: o Google troca a URL crua do resultado por ela.
  // Na variante em inglês o 1º nível é o /hub (2026-11-22): o /games é uma
  // página estática SÓ em português (paginaDosJogos), e o "Games" em inglês
  // levava quem lê em inglês pra ela. O /hub o cliente traduz. O link visível
  // e o JSON-LD saem desta mesma lista, então dizem o mesmo.
  const trilha = [
    { nome: isEn ? "Games" : "Jogos", url: `${ORIGIN}${isEn ? "/hub" : "/games"}` },
    { nome: gameLabel, url: `${ORIGIN}${baseDoJogo}` },
    { nome: name, url: canonical }
  ];
  const trilhaLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trilha.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.nome, item: t.url }))
  };

  // As primeiras cartas são as que aparecem sem rolar — e uma delas costuma ser
  // o LCP desta página. `lazy` nelas atrasa a descoberta pro fim do parse do
  // HTML (medido: 244 ms de load delay no LCP em 4G); daqui pra frente elas
  // nascem `eager`, e a primeira ainda pede prioridade alta. O resto da grade
  // segue lazy — são 200+ imagens que ninguém vê de imediato.
  const ACIMA_DA_DOBRA = 6;
  const cardsHtml = cards.map((c, i) => {
    // Rótulo visível com o código IMPRESSO ("009/094"), não "#009": é o texto
    // que a busca do Google casa quando a carta não tem página própria (só as
    // 1.500 mais valiosas têm) — a página do set é onde "Nymble 009/094" existe.
    const code = c.number ? cardCode({ id: c.id, number: c.number, setTotal: c.setTotal || total }) : "";
    const num = code ? escapeHtml(code) : "";
    const alt = `${c.name}${code ? ` ${code}` : ""} — ${name}`;
    const prioridade = i < ACIMA_DA_DOBRA
      ? ` loading="eager"${i === 0 ? ' fetchpriority="high"' : ""}`
      : ` loading="lazy"`;
    const img = c.image
      ? imgDaGrade(c, alt, prioridade)
      : `<span class="pr-card-noimg">${escapeHtml(c.name)}</span>`;
    return `<li class="pr-card"><a href="${escapeAttr(urlDaCarta(c))}">${img}<span class="pr-card-meta"><span class="pr-card-num">${num}</span> <span class="pr-card-name">${escapeHtml(c.name)}</span></span></a></li>`;
  }).join("");

  const enSuffix = isEn ? "-en" : "";
  const othersHtml = otherSets.length
    ? `<nav class="pr-others" aria-label="${escapeAttr(L.othersAria)}"><h2>${escapeHtml(L.others(gameLabel))}</h2><ul>${otherSets.map((s) => `<li><a href="${baseDoJogo}/${escapeAttr(s.slug)}${enSuffix}">${escapeHtml(s.name)}</a></li>`).join("")}</ul></nav>`
    : "";

  const logoHtml = rep.setLogo
    ? `<img class="pr-hero-logo" src="${escapeAttr(absUrl(rep.setLogo))}" alt="${escapeAttr(name)}" loading="eager">`
    : `<strong class="pr-hero-name">${escapeHtml(name)}</strong>`;

  const cabecalho = cabecalhoEstatico([
    [baseDoJogo, "Sets"],
    game === "pokemon" ? ["/pokedex", "Pokédex"] : null,
    ["/collection", L.navCollection]
  ].filter(Boolean), L.navAria);
  const trilhaHtml = `<nav class="pr-trilha" aria-label="${escapeAttr(isEn ? "Breadcrumb" : "Trilha de navegação")}">${trilha.slice(0, -1)
    .map((t) => `<a href="${escapeAttr(t.url.replace(ORIGIN, ""))}">${escapeHtml(t.nome)}</a> <span aria-hidden="true">›</span> `).join("")}<span aria-current="page">${escapeHtml(name)}</span></nav>`;

  // data-idioma-fixo (também nas páginas de carta e de artista): nada traduz
  // este texto no cliente, então o theme.js deixa o <html lang> como está em
  // vez de trocá-lo pelo idioma do navegador. Sem isso, a página em português
  // anunciava "en" pro Googlebot (ver o theme.js).
  return `<!doctype html>
<html lang="${L.htmlLang}" data-idioma-fixo>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttr(desc)}">
    <link rel="canonical" href="${escapeAttr(canonical)}">${hreflangs}
    <meta property="og:site_name" content="Sleevu">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${escapeAttr(canonical)}">
    <meta property="og:title" content="${escapeAttr(`${name} — ${gameLabel}`)}">
    <meta property="og:description" content="${escapeAttr(desc)}">
    <meta property="og:image" content="${escapeAttr(ogImage)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeAttr(`${name} — ${gameLabel}`)}">
    <meta name="twitter:description" content="${escapeAttr(desc)}">
    <meta name="twitter:image" content="${escapeAttr(ogImage)}">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">${preconexaoHtml(cards)}
    <link rel="manifest" href="/manifest.json">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <meta name="theme-color" content="#e8ecf1" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#101218" media="(prefers-color-scheme: dark)">
    <script type="application/ld+json">${jsonLdSeguro(jsonLd)}</script>
    <script type="application/ld+json">${jsonLdSeguro(trilhaLd)}</script>
    <script src="/src/theme.js"></script>
    <link rel="stylesheet" href="/styles.css">
${PR_STYLE}
  </head>
  <body>
    ${cabecalho}
    <main class="pr-wrap">
      ${trilhaHtml}
      <div class="pr-hero">
        <div class="pr-hero-art">${logoHtml}</div>
        <div>
          <h1>${escapeHtml(name)}</h1>
          <p class="pr-sub">${escapeHtml(L.sub(gameLabel, impresso, dateHuman, cards.length))}</p>
          <a class="pr-cta" href="${escapeAttr(appUrl)}">${escapeHtml(L.cta)}</a>
        </div>
      </div>
      <ul class="pr-grid">${cardsHtml}</ul>
      ${othersHtml}
    </main>
  </body>
</html>
`;
}

// ── Páginas de ARTISTA ──────────────────────────────────────────────────────
// "Mitsuhiro Arita cards" é busca de volume real, e o site tinha a tela
// /artists sem nenhuma página indexável por trás.
//
// TETO, e a razão dele: o deploy publica 13.791 arquivos de um limite de 20.000
// no Cloudflare Pages, e a guarda do próprio workflow falha acima de 19.000
// (era 18.000 até 2026-11-14).
// Uma página por artista dos três jogos com dado (Pokémon, Magic e Lorcana —
// os demais têm indexes-artists VAZIO) seria alguns milhares de arquivos e
// comeria quase toda a folga que sobrou. O plano não tinha visto isso.
//
// Então: os ARTIST_PAGES artistas com mais cartas no catálogo. Card count é
// proxy razoável de interesse de busca — quem ilustrou 400 cartas é procurado,
// quem ilustrou 2 não é. E o número é ajustável num lugar só.
//
// Só UMA variante de idioma (pt, o padrão do site), diferente das páginas de
// set: nome de artista é nome próprio e o título casa com a busca em qualquer
// idioma, então a variante en dobraria o custo de arquivo sem dobrar o alcance.
const ARTIST_PAGES = 900;
const ARTIST_OUT_DIR = "artist";
// Grade da página: 120 cartas cobrem a obra da maioria e mantêm o HTML leve.
const ARTIST_CARDS = 120;
// Artista com uma carta só não sustenta página própria (conteúdo fino é o que o
// Google penaliza) — e são a maior parte da cauda.
const ARTIST_MIN_CARDS = 3;

function artistPageHtml(ap) {
  const { name, slug, cards, porJogo } = ap;
  const total = cards.length;
  const mostra = cards.slice(0, ARTIST_CARDS);
  const jogos = porJogo.map((x) => x.label).join(", ");
  const title = tEst("artista.titulo", { nome: name });
  const desc = tEst("artista.desc", { n: total, nome: name, jogos });
  const canonical = `${ORIGIN}/${ARTIST_OUT_DIR}/${slug}`;
  const ogImage = absUrl(mostra[0] && mostra[0].image) || `${ORIGIN}/og-image.png`;
  const appUrl = (c) => `/detail?type=artist&name=${encodeURIComponent(name)}&game=${c.game}`;
  // Cada miniatura leva pra página da CARTA (/games/…), como na página de set.
  // Até 2026-10-13 as 120 levavam pro mesmo link do app (/detail?type=artist),
  // que é noindex: a página de artista não passava autoridade pra carta
  // nenhuma. O "Ver no Sleevu" e o "ver todas" seguem na tela do artista.
  const hrefDaCarta = (c) => c.href || appUrl(c);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: tEst("artista.h1", { nome: name }),
    url: canonical,
    description: desc,
    isPartOf: { "@type": "WebSite", "@id": ORIGIN + "/#website", name: "Sleevu", url: ORIGIN + "/" },
    about: { "@type": "Person", name },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: mostra.length,
      itemListElement: mostra.map((c, i) => ({
        "@type": "ListItem", position: i + 1,
        name: `${c.name}${c.number ? ` ${cardCode(c)}` : ""}`,
        url: c.href ? `${ORIGIN}${c.href}` : undefined,
        image: absUrl(c.image) || undefined
      }))
    }
  };

  const ACIMA_DA_DOBRA = 6;
  const cardsHtml = mostra.map((c, i) => {
    const num = c.number ? escapeHtml(cardCode(c)) : "";
    const prioridade = i < ACIMA_DA_DOBRA
      ? ` loading="eager"${i === 0 ? ' fetchpriority="high"' : ""}`
      : ` loading="lazy"`;
    // O final ", arte de X" é o que o tradutor troca (data-tx-sufixo-alt na
    // grade): uma marca só pras 120 imagens.
    const alt = `${c.name}${c.set ? ` — ${c.set}` : ""}${tEst("artista.alt", { nome: name })}`;
    const img = c.image
      ? imgDaGrade(c, alt, prioridade)
      : `<span class="pr-card-noimg">${escapeHtml(c.name)}</span>`;
    return `<li class="pr-card"><a href="${escapeAttr(hrefDaCarta(c))}">${img}<span class="pr-card-meta"><span class="pr-card-num">${num}</span> <span class="pr-card-name">${escapeHtml(c.name)}</span></span></a></li>`;
  }).join("");

  const restante = total - mostra.length;
  const maisHtml = restante > 0
    ? `<p class="pr-more"><span${MARCA("artista.mais", { n: restante })}>${escapeHtml(tEst("artista.mais", { n: restante }))}</span> — <a href="${escapeAttr(appUrl(mostra[0] || { game: porJogo[0].game }))}"${MARCA("artista.verTodas")}>${escapeHtml(tEst("artista.verTodas"))}</a>.</p>`
    : "";

  const jogosHtml = porJogo
    .map((x) => {
      const v = { jogo: x.label, n: x.n };
      return `<li><a href="/artists?game=${escapeAttr(x.game)}"${MARCA("artista.noJogo", v)}>${escapeHtml(tEst("artista.noJogo", v))}</a></li>`;
    }).join("");

  return `<!doctype html>
<html lang="${LANG_ESTATICA}" data-idioma-fixo data-traduzivel>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title${MARCA("artista.titulo", { nome: name })}>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttr(desc)}">
    <link rel="canonical" href="${escapeAttr(canonical)}">
    <meta property="og:site_name" content="Sleevu">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${escapeAttr(canonical)}">
    <meta property="og:title" content="${escapeAttr(tEst("artista.h1", { nome: name }))}">
    <meta property="og:description" content="${escapeAttr(desc)}">
    <meta property="og:image" content="${escapeAttr(ogImage)}">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">${preconexaoHtml(mostra)}
    <script type="application/ld+json">${jsonLdSeguro(jsonLd)}</script>
    <script src="/src/theme.js"></script>
    ${SCRIPT_ESTATICA}
    <link rel="stylesheet" href="/styles.css">
${PR_STYLE}
  </head>
  <body>
    ${cabecalhoEstatico([["/artists", tEst("nav.artists"), "nav.artists"], ["/games", tEst("nav.sets"), "nav.sets"], ["/collection", tEst("nav.collection"), "nav.collection"]], tEst("aria.pages"))}
    <main class="pr-wrap">
      <div class="pr-hero">
        <div>
          <h1${MARCA("artista.h1", { nome: name })}>${escapeHtml(tEst("artista.h1", { nome: name }))}</h1>
          <p class="pr-hero-meta"${MARCA("artista.meta", { n: total, jogos })}>${escapeHtml(tEst("artista.meta", { n: total, jogos }))}</p>
          <a class="pr-cta" href="${escapeAttr(appUrl(mostra[0] || { game: porJogo[0].game }))}"${MARCA("artista.cta")}>${escapeHtml(tEst("artista.cta"))}</a>
        </div>
      </div>
      <ul class="pr-grid"${MARCA("artista.alt", { nome: name }, "sufixo-alt")}>${cardsHtml}</ul>
      ${maisHtml}
      <nav class="pr-others" aria-label="${escapeAttr(tEst("artista.ondeAria"))}"${MARCA("artista.ondeAria", null, "aria")}>
        <h2${MARCA("artista.onde", { nome: name })}>${escapeHtml(tEst("artista.onde", { nome: name }))}</h2>
        <ul>${jogosHtml}</ul>
      </nav>
    </main>
  </body>
</html>
`;
}

// Sitemap em ÍNDICE, um arquivo por tipo de página (2026-09-30). O Search
// Console mostra a cobertura POR SITEMAP: com tudo num arquivo só, o relatório
// dizia "7.809 enviadas, N indexadas" sem dizer QUAIS. Separado, dá pra ver se
// o que não entra é carta, set em inglês ou artista, e mexer no tipo certo. O
// endereço do robots.txt (sitemap.xml) não muda: agora ele é o índice, e quem
// já o enviou no Search Console não precisa reenviar. Tipo sem página (galeria
// de decks fora do ar, blog sem post) sai do índice em vez de virar um arquivo
// vazio. Nomes em inglês, como os endereços do site.
//
// Cartas: um arquivo por jogo, e jogo com mais de CARTAS_POR_SITEMAP cartas em
// vários (-2, -3): o protocolo aceita até 50.000 URLs por arquivo, e o Magic
// sozinho tem ~100 mil cartas.
//
// O /blog só entra com post publicado (2026-10-10): vazio, ele diz "volte em
// breve", que conta como site em construção — o AdSense reprovou o site por
// "Low value content". A Function dele põe noindex no mesmo caso.
// Devolve { nomeDoArquivo: conteúdo }, com o sitemap.xml (índice) incluído.
const CARTAS_POR_SITEMAP = 45000;
function buildSitemaps(setPages, deckPages, artistPages, blogPosts) {
  const jogos = JOGOS_URL.map((j) => j.url).filter((url) => setPages.some((p) => p.url === url));
  const cartasPorJogo = new Map();
  for (const p of setPages) {
    const lista = cartasPorJogo.get(p.url) || [];
    for (const slug of p.slugsCartas.values()) lista.push(`${ORIGIN}/games/${p.url}/${p.slug}/${slug}`);
    cartasPorJogo.set(p.url, lista);
  }
  const gruposDeCartas = [];
  for (const url of jogos) {
    const lista = cartasPorJogo.get(url) || [];
    for (let i = 0, parte = 1; i < lista.length; i += CARTAS_POR_SITEMAP, parte++) {
      gruposDeCartas.push([`sitemap-cards-${url}${parte > 1 ? `-${parte}` : ""}.xml`, lista.slice(i, i + CARTAS_POR_SITEMAP)]);
    }
  }
  return montaSitemaps(ORIGIN, [
    // Só a URL de cada página. A home ia em par com a /en/ (hreflang das duas)
    // até o passo 4 da troca de público (2026-12-04): agora a home é em inglês
    // e /en/ leva 301 pra ela (functions/en.js).
    ["sitemap-pages.xml", STATIC_URLS.filter((p) => p !== "/blog" || (blogPosts || []).length).map((p) => ORIGIN + p)],
    ["sitemap-games.xml", jogos.map((url) => `${ORIGIN}/games/${url}`)],
    ["sitemap-sets.xml", setPages.map((s) => `${ORIGIN}/games/${s.url}/${s.slug}`)],
    // Sem os jogos com o endereço da raiz em inglês (JOGOS_RAIZ_EN): neles o
    // -en é 301 pra raiz, e endereço que redireciona não entra no sitemap.
    // Com todos na lista (2026-12-04) a lista sai vazia, e o montaSitemaps
    // tira o arquivo do índice.
    ["sitemap-sets-en.xml", setPages.filter((s) => idiomaDoJogo(s.url) !== "en").map((s) => `${ORIGIN}/games/${s.url}/${s.slug}-en`)],
    ...gruposDeCartas,
    ["sitemap-artists.xml", (artistPages || []).map((a) => `${ORIGIN}/artist/${a.slug}`)],
    ["sitemap-decks.xml", (deckPages || []).map((d) => `${ORIGIN}/deck/${d.slug}`)],
    // Posts do blog levam a data da última edição: é o que diz ao Google que
    // um guia atualizado merece ser relido (as outras páginas mudam a cada build).
    // Cada versão traduzida é uma página (/blog/<idioma>/<slug>, 2026-10-06).
    ["sitemap-blog.xml", (blogPosts || []).flatMap((p) => enderecosDoPost(p).map((caminho) => ({
      loc: ORIGIN + caminho,
      lastmod: p.updated_at ? String(p.updated_at).slice(0, 10) : ""
    })))]
  ]);
}

// ── Posts do BLOG (/blog/<slug>) ─────────────────────────────────────────────
// As páginas são montadas na borda (functions/blog/[slug].js), então aqui só
// entram no sitemap. Leitura anônima: a RLS entrega só o publicado com data
// passada (agendado entra no build seguinte ao dia dele). Tabela ainda não
// criada (migração 20260930b pendente) ou Supabase fora = lista vazia; nunca
// derruba o build.
//
// As traduções (migração 20261006a) vêm do resumo leve `versoes`. Sem a
// migração, a coluna não existe e o PostgREST responde 400: aí vai de novo sem
// ela, só com as originais (um sitemap sem o blog inteiro seria pior).
async function fetchBlogPosts() {
  const pede = async (colunas) => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/posts?select=${colunas}&order=published_at.desc&limit=1000`, {
      headers: { apikey: SUPABASE_ANON }, signal: AbortSignal.timeout(15000)
    });
    return r.ok ? r.json() : null;
  };
  try {
    // title e excerpt (2026-11-19) não vão pro sitemap: são do /llms.txt, que
    // lista os posts (ver o blog.json no main).
    const lista = (await pede("slug,title,excerpt,lang,versoes,updated_at")) || (await pede("slug,title,excerpt,updated_at")) || [];
    return Array.isArray(lista) ? lista.filter((p) => p && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(p.slug || ""))) : [];
  } catch { return []; }
}

// ── Páginas de DECK da comunidade (/deck/<slug>.html) ────────────────────────
// Busca de deck ("mickey minnie deck lorcana", "dragapult ex deck list") é o
// tráfego mais recorrente de TCG — Limitless e Dreamborn vivem disso. A galeria
// da comunidade (tabela shares, kind=deck, SELECT anônimo) é dinâmica, mas o
// Google não roda a SPA: aqui viram páginas estáticas com a LISTA DE CARTAS em
// HTML (qtd × nome, o texto que as buscas casam), meta/OG e JSON-LD, apontando
// pro viewer interativo (/decks?s=<id>). Regeradas a cada build — deck novo
// entra no próximo deploy (cron 2×/semana + todo push), removido some junto.
const DECK_OUT_DIR = "deck";
const MAX_DECK_PAGES = 500;
const DECK_GAME_LABELS = {
  pokemon: "Pokémon TCG", lorcana: "Disney Lorcana", onepiece: "One Piece Card Game",
  magic: "Magic: The Gathering", fab: "Flesh and Blood", gundam: "Gundam Card Game", swu: "Star Wars: Unlimited", cyberpunk: "Cyberpunk TCG", sorcery: "Sorcery: Contested Realm",
  dbfw: "Dragon Ball Fusion World", dbs: "Dragon Ball Super Card Game Masters", ygo: "Yu-Gi-Oh!", digimon: "Digimon Card Game",
  riftbound: "Riftbound", unionarena: "Union Arena", narutocg: "Naruto Card Game (2027)", naruto: "Naruto Card Game",
  hxh: "Hunter × Hunter", dbc: "Dragon Ball Carddass", dbsb: "Dragon Ball Super Battle", dbva: "Dragon Ball Visual Adventure", dbbw: "Dragon Ball Super Barcode Wars", dbz: "Dragon Ball Z CCG", wow: "World of Warcraft TCG", lotr: "The Lord of the Rings TCG", harrypotter: "Harry Potter TCG", weiss: "Weiß Schwarz", godzilla: "Godzilla Card Game", palworld: "Palworld Official Card Game", fftcg: "Final Fantasy TCG", grandarchive: "Grand Archive TCG", hololive: "hololive Official Card Game", shadowverse: "Shadowverse: Evolve", vanguard: "Cardfight!! Vanguard", duelmasters: "Duel Masters", narutomythos: "Naruto Mythos TCG", narutokayou: "Naruto Kayou", herorush: "Marvel Hero Rush", ikorr: "Rush of Ikorr", mbc: "Miracle Battle Carddass", cdm: "Carddass Masters", gcd: "Gundam Carddass", gw: "Gundam War", seiya: "Saint Seiya Carddass", seiyatc: "Saint Seiya Trading Collection", seiyacr: "Saint Seiya Crusade", pcd: "Pokémon Carddass", pcda: "Pokémon Carddass Anime Collection", narutoboruto: "Naruto Boruto Card Game", narutotc: "Naruto Trading Cards", fma: "Fullmetal Alchemist Carddass"
};

async function fetchPublicDecks() {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/shares?kind=eq.deck&select=id,game,title,created_at,data&order=created_at.desc&limit=${MAX_DECK_PAGES}`, {
      headers: { apikey: SUPABASE_ANON }, signal: AbortSignal.timeout(15000)
    });
    return r.ok ? await r.json() : [];
  } catch { return []; }
}

// id -> nome, por jogo, a partir dos chunks que o build já tem no disco (data/
// sets/<lang>/*.json no Pokémon; data/<jogo>/sets/*.json nos demais). Carregado
// UMA vez por jogo que realmente aparece nos decks.
const deckNameCache = {};
function cardNamesFor(game) {
  if (deckNameCache[game]) return deckNameCache[game];
  const map = new Map();
  const dirs = game === "pokemon"
    ? (existsSync(SETS_DIR) ? readdirSync(SETS_DIR).map((l) => join(SETS_DIR, l)) : [])
    : [join("data", game, "sets")];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        for (const c of JSON.parse(readFileSync(join(dir, f), "utf8"))) {
          if (c && c.id && !map.has(c.id)) map.set(c.id, c);
        }
      } catch { /* chunk corrompido: segue */ }
    }
  }
  deckNameCache[game] = map;
  return map;
}

// Zonas na ordem da página: comandante/líder (a cara do deck) primeiro. Os
// rótulos são os deck.zona.* do src/estatica-textos.js, iguais aos
// decks.zone.* do i18n-decks.js nos três idiomas (as zonas do lote de 14/11/2026 — Gundam,
// SWU, FAB, Riftbound, Vanguard, FFTCG e Grand Archive — inclusive; o
// tests/estatica-textos.test.mjs confere). Zona sem rótulo lá sai com a chave
// crua, sem marca.
const DECK_ZONA_TOPO = ["commander", "leader", "hero", "legend", "base"];
const ordemDasZonas = (zonas) => Object.keys(zonas).sort((a, b) => {
  const ia = DECK_ZONA_TOPO.indexOf(a), ib = DECK_ZONA_TOPO.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
});

// Versão "Vitrine" (2026-10-07), a mesma do deck aberto no app: banner escuro
// com a arte da capa desfocada no fundo, a carta ao lado, nome, jogo, custo
// de referência e o CTA. Antes era system-ui em fundo fixo, sem o cabeçalho
// do site. A folha "decks" do split-css não chega aqui (a página só carrega o
// styles.css núcleo), então o desenho mora neste <style>, como o PR_STYLE.
const DECK_STYLE = `    <style>
${ESTILO_DO_CABECALHO}
      .dk-wrap { max-width: 1100px; margin: 0 auto; padding: 16px 20px 56px; }
      .dk-banner { position: relative; isolation: isolate; overflow: hidden; border: 1px solid var(--line, #2d333f); background: #11141a; color: #f3f5f7; }
      .dk-bg { position: absolute; inset: -30px; z-index: -2; width: calc(100% + 60px); height: calc(100% + 60px); max-width: none; object-fit: cover; object-position: 50% 24%; filter: blur(14px) saturate(1.2); opacity: 0.8; }
      .dk-banner::after { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgba(10, 12, 16, 0.93) 0%, rgba(10, 12, 16, 0.72) 50%, rgba(10, 12, 16, 0.3) 100%); }
      .dk-in { padding: clamp(16px, 2.6vw, 30px); }
      .dk-back { font-size: 13px; font-weight: 700; color: rgba(243, 245, 247, 0.8); text-decoration: none; }
      .dk-grid { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: clamp(16px, 2.6vw, 30px); align-items: start; margin-top: 14px; }
      .dk-card { display: block; width: clamp(110px, 13vw, 184px); height: auto; aspect-ratio: 63 / 88; object-fit: cover; border-radius: 4.5% / 3.2%; box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5); }
      .dk-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 0; font-size: 13px; font-weight: 700; color: rgba(243, 245, 247, 0.78); }
      .dk-tag { padding: 3px 8px; background: rgba(243, 245, 247, 0.14); color: #f3f5f7; }
      .dk-banner h1 { margin: 8px 0 6px; font-size: clamp(24px, 3.2vw, 38px); font-weight: 800; line-height: 1.08; letter-spacing: -0.02em; }
      .dk-price { margin: 0; font-size: 14px; color: rgba(243, 245, 247, 0.8); }
      .dk-price strong { color: #7ee2b8; font-size: 18px; }
      .dk-cta { display: inline-flex; align-items: center; min-height: 44px; margin-top: 16px; padding: 0 18px; background: #f3f5f7; color: #0a0c10; font-weight: 800; text-decoration: none; }
      .dk-cta:hover { background: #fff; }
      .dk-list-h { margin: 28px 0 4px; font-size: 20px; }
      .dk-zona { margin: 18px 0 8px; font-size: 13px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: var(--muted, #9ba4b3); }
      .dk-list { list-style: none; margin: 0; padding: 0; columns: 2 300px; column-gap: 28px; }
      .dk-list li { display: flex; align-items: baseline; gap: 8px; padding: 6px 4px; border-bottom: 1px solid var(--line, #2d333f); break-inside: avoid; font-size: 14px; }
      .dk-list li b { min-width: 26px; text-align: right; font-variant-numeric: tabular-nums; }
      .dk-list li small { color: var(--subtle, #8891a1); }
      /* Nome da carta com link pra página dela: mesma cara do texto de antes. */
      .dk-list li a { color: inherit; text-decoration: none; }
      .dk-list li a:hover { text-decoration: underline; }
      .dk-list li em { margin-left: auto; font-style: normal; font-weight: 700; color: var(--money, #7ee2b8); white-space: nowrap; }
      .dk-foot { margin-top: 24px; }
      @media (max-width: 560px) {
        .dk-wrap { padding: 12px 16px 48px; }
        .dk-grid { grid-template-columns: 92px minmax(0, 1fr); gap: 14px; }
        .dk-card { width: 92px; }
        .dk-cta { display: flex; justify-content: center; }
        .dk-list { columns: 1; }
      }
    </style>`;

function deckPageHtml(dp) {
  const { deck, slug, cardsList, total, priceUSD, image, capa } = dp;
  const gameLabel = DECK_GAME_LABELS[deck.game] || deck.game;
  const canonical = `${ORIGIN}/deck/${slug}`;
  const varsDoTitulo = { deck: deck.name, jogo: gameLabel, n: total, preco: priceUSD > 0 ? priceUSD.toFixed(2) : "" };
  const title = tEst("deck.titulo", varsDoTitulo);
  const topNames = cardsList.slice(0, 6).map((c) => c.name).join(", ");
  const desc = tEst("deck.desc", { deck: deck.name, jogo: gameLabel, top: topNames, mais: cardsList.length > 6, preco: varsDoTitulo.preco });
  const appUrl = `/decks?s=${encodeURIComponent(deck.shareId)}`;
  // Prévia no WhatsApp/X (2026-10-06): a página de deck era a única do site sem
  // og:image — o link colado num grupo chegava como texto puro. A imagem é a
  // de uma carta do catálogo (ver deckImage); sem nenhuma, a arte do site.
  const ogImage = absUrl(image) || `${ORIGIN}/og-image.png`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: tEst("deck.headline", { deck: deck.name, jogo: gameLabel }),
    datePublished: deck.createdAt || undefined,
    author: deck.author ? { "@type": "Person", name: deck.author } : undefined,
    publisher: { "@type": "Organization", "@id": ORIGIN + "/#organization", name: "Sleevu" },
    url: canonical,
    image: ogImage
  };
  // A lista sai por ZONA (o comandante/líder primeiro, já na ordem do
  // cardsList); com uma zona só, sem rótulo.
  const zonas = [...new Set(cardsList.map((c) => c.zone))];
  // O nome linka a página da carta (/games/…) quando ela existe no catálogo:
  // até 2026-10-13 a lista era texto puro, e a página do deck não levava o
  // robô a carta nenhuma.
  const nomeDe = (c) => (c.href ? `<a href="${escapeAttr(c.href)}">${escapeHtml(c.name)}</a>` : escapeHtml(c.name));
  const linhaDe = (c) => `<li><b>${c.qty}×</b> ${nomeDe(c)}${c.meta ? ` <small>${escapeHtml(c.meta)}</small>` : ""}${c.usd > 0 ? ` <em>US$ ${(c.usd * c.qty).toFixed(2)}</em>` : ""}</li>`;
  const rows = zonas.map((z) => {
    const itens = cardsList.filter((c) => c.zone === z);
    const n = itens.reduce((a, c) => a + c.qty, 0);
    const chave = `deck.zona.${z}`;
    const nome = tEst(chave);
    const rotulo = zonas.length > 1
      ? `<h3 class="dk-zona">${nome == null ? escapeHtml(z) : `<span${MARCA(chave)}>${escapeHtml(nome)}</span>`} · ${n}</h3>`
      : "";
    return `${rotulo}<ul class="dk-list">${itens.map(linhaDe).join("")}</ul>`;
  }).join("\n      ");
  const banner = absUrl(capa || image);
  // data-jogo: é por ele que o controle dos pais (src/escondidos.js) sabe de
  // que jogo é a página.
  return `<!doctype html>
<html lang="${LANG_ESTATICA}" data-idioma-fixo data-traduzivel data-jogo="${escapeAttr(deck.game)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title${MARCA("deck.titulo", varsDoTitulo)}>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttr(desc)}">
    <link rel="canonical" href="${escapeAttr(canonical)}">
    <meta property="og:site_name" content="Sleevu">
    <meta property="og:type" content="article">
    <meta property="og:url" content="${escapeAttr(canonical)}">
    <meta property="og:title" content="${escapeAttr(title)}">
    <meta property="og:description" content="${escapeAttr(desc)}">
    <meta property="og:image" content="${escapeAttr(ogImage)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:image" content="${escapeAttr(ogImage)}">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
    <script type="application/ld+json">${jsonLdSeguro(jsonLd)}</script>
    <script src="/src/theme.js"></script>
    ${SCRIPT_ESTATICA}
    <link rel="stylesheet" href="/styles.css">
${DECK_STYLE}
  </head>
  <body>
    ${cabecalhoEstatico([["/decks", tEst("nav.decks"), "nav.decks"], ["/explore", tEst("nav.explore"), "nav.explore"], ["/collection", tEst("nav.collection"), "nav.collection"]], tEst("aria.pages"))}
    <main class="dk-wrap">
      <section class="dk-banner">
        ${banner ? `<img class="dk-bg" src="${escapeAttr(banner)}" alt="" aria-hidden="true" decoding="async">` : ""}
        <div class="dk-in">
          <a class="dk-back" href="/decks"${MARCA("deck.voltar")}>${escapeHtml(tEst("deck.voltar"))}</a>
          <div class="dk-grid">
            ${banner ? `<img class="dk-card" src="${escapeAttr(banner)}" alt="${escapeAttr(tEst("deck.capa", { nome: deck.name }))}"${MARCA("deck.capa", { nome: deck.name }, "alt")} width="245" height="342" decoding="async">` : "<span></span>"}
            <div>
              <p class="dk-meta"><span class="dk-tag">${escapeHtml(gameLabel)}</span><span${MARCA("deck.cartas", { n: total })}>${escapeHtml(tEst("deck.cartas", { n: total }))}</span>${deck.author ? `<span${MARCA("deck.por", { autor: deck.author })}>${escapeHtml(tEst("deck.por", { autor: deck.author }))}</span>` : ""}</p>
              <h1>${escapeHtml(deck.name)}</h1>
              ${priceUSD > 0 ? `<p class="dk-price"><span${MARCA("deck.custo")}>${escapeHtml(tEst("deck.custo"))}</span> <strong>US$ ${priceUSD.toFixed(2)}</strong></p>` : ""}
              <a class="dk-cta" href="${escapeAttr(appUrl)}"${MARCA("deck.cta")}>${escapeHtml(tEst("deck.cta"))}</a>
            </div>
          </div>
        </div>
      </section>
      <h2 class="dk-list-h"${MARCA("deck.lista")}>${escapeHtml(tEst("deck.lista"))}</h2>
      ${rows}
      <p class="dk-foot"><a href="${escapeAttr(appUrl)}"${MARCA("deck.rodape")}>${escapeHtml(tEst("deck.rodape"))}</a></p>
    </main>
  </body>
</html>
`;
}

// Tabela de preços por jogo, carregada sob demanda (só dos jogos que aparecem
// nos decks). Pokémon mora em data/, os demais em data/<jogo>/.
const deckPriceCache = {};
async function pricingFor(game) {
  return deckPriceCache[game] ||= await readPricing(game);
}

async function readPricing(game, { coverage = false } = {}) {
  const dir = game === "pokemon" ? "data/" : "data/" + game + "/";
  const table = await loadPricingTable(dir);
  if (Object.keys(table).length) return table;
  // O pricing.js de Pokémon é uma amostra de desenvolvimento. Não deve
  // entrar na estatística. Uma fonte ausente também não equivale a zero.
  if (coverage && game === "pokemon") return null;
  const fallback = await readGlobalVar(new URL("../" + dir + "pricing.js", import.meta.url), "TCG_PRICING");
  return fallback || (coverage ? null : {});
}

// Imagem de prévia do deck. A capa que o dono escolheu vem no payload como URL
// (data.cover) — e o payload é escrito pelo cliente, então ela só vale se for a
// imagem de uma carta DESTE deck no catálogo: uma URL qualquer gravada por fora
// não vira og:image do nosso domínio. Sem capa válida, a carta mais cara (é a
// que chama atenção na prévia); empate ou sem preço, a primeira da lista.
function deckImage(cover, imagens) {
  if (!imagens.length) return "";
  if (cover && imagens.some((x) => x.image === cover)) return cover;
  return imagens.reduce((m, x) => (x.usd > m.usd ? x : m), imagens[0]).image;
}

// hrefs: Map "<jogo>|<id da carta>" -> endereço da página da carta.
async function buildDeckPages(hrefs = new Map()) {
  const rowsRaw = await fetchPublicDecks();
  if (existsSync(DECK_OUT_DIR)) rmSync(DECK_OUT_DIR, { recursive: true, force: true });
  mkdirSync(DECK_OUT_DIR, { recursive: true });
  const used = new Set();
  const out = [];
  for (const row of rowsRaw) {
    const d = row && row.data;
    if (!d || d.v !== 1 || !d.zones || !DECK_GAME_LABELS[d.game]) continue;
    const names = cardNamesFor(d.game);
    const precos = await pricingFor(d.game);
    const cardsList = [];
    const imagens = []; // { image, usd } das cartas do deck achadas no catálogo
    let total = 0, priceUSD = 0;
    // Capa do BANNER: o comandante/líder, que é a cara do deck. A og:image
    // continua no deckImage (capa escolhida > carta mais cara).
    let capa = "";
    ordemDasZonas(d.zones).forEach((zona) => (Array.isArray(d.zones[zona]) ? d.zones[zona] : []).forEach((e) => {
      if (!e || !e.id) return;
      const qty = Math.max(1, Math.min(99, Number(e.qty) || 1));
      total += qty;
      const c = names.get(String(e.id));
      // Preço de REFERÊNCIA em USD (o mesmo campo que as páginas de carta usam):
      // é o número que aparece na busca — "quanto custa montar este deck" é a
      // pergunta que traz o clique.
      const usd = refPriceUSD(precos[String(e.id)]);
      priceUSD += usd * qty;
      cardsList.push({ zone: zona, qty, usd, name: c ? c.name : String(e.id), meta: c ? `${c.set || ""} ${c.number || ""}`.trim() : "",
        href: c ? hrefs.get(`${d.game}|${String(e.id)}`) || "" : "" });
      if (c && c.image) imagens.push({ image: c.image, usd });
      if (!capa && DECK_ZONA_TOPO.includes(zona) && c && c.image) capa = c.image;
    }));
    if (!total) continue;
    priceUSD = Math.round(priceUSD * 100) / 100;
    const deck = {
      shareId: row.id, game: d.game, author: d.author ? String(d.author).slice(0, 30) : null,
      name: String(d.name || row.title || "Deck").slice(0, 60), createdAt: row.created_at || null
    };
    let base = slugify(`${deck.name}-${d.game}`) || "deck";
    // Sufixo curto do id: dois decks "Mickey Aggro" não podem disputar o slug.
    base = `${base}-${String(row.id).slice(0, 8)}`;
    let s = base, i = 2;
    while (used.has(s)) s = `${base}-${i++}`;
    used.add(s);
    writeFileSync(join(DECK_OUT_DIR, `${s}.html`), deckPageHtml({ deck, slug: s, cardsList, total, priceUSD, image: deckImage(d.cover, imagens), capa }), "utf8");
    out.push({ slug: s, nome: deck.name, jogo: DECK_GAME_LABELS[deck.game] || deck.game });
  }
  return out;
}

// ── Cartas que tinham página estática (/card/<slug>) até 2026-09-30 ─────────
// Eram as ~1.500 mais valiosas (pricing do build) + as mais vistas (card_views
// do Supabase). Hoje toda carta tem página na borda, em /games/<jogo>/<set>/
// <carta> (functions/games/). Daqui sai SÓ o mapa slug antigo -> endereço
// novo (legado-cartas/), que o functions/card/[slug].js usa pro 301: a régua
// dos slugs antigos não pode mudar. O preço segue servindo de ordem pro -2.
const SUPABASE_URL = "https://dlnalopazitfdgnmdguu.supabase.co";
const SUPABASE_ANON = "sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL"; // pública

async function loadPricingTable(dir) {
  const v = await readGlobalVar(new URL(`../${dir}pricing.generated.js`, import.meta.url), "TCG_PRICING");
  return v || {};
}
function refPriceUSD(entry) {
  if (!entry) return 0;
  if (entry.u > 0) return entry.u;
  if (entry.e > 0) return entry.e * 1.1; // EUR ~ USD pra RANQUEAR (não exibimos convertido)
  return 0;
}
// ── Mapa set -> página estática (data/set-pages/<jogo>.json) ────────────────
// Quem consome é a Function da borda (functions/detail.js): o link do APP
// (/detail?type=set&...) é uma casca sem conteúdo — colado no WhatsApp não
// mostra prévia nenhuma, e é `noindex`, então todo link que alguém compartilha
// nasce sem valor de busca. Com este mapa a borda injeta título/descrição/
// imagem do set e o <link rel="canonical"> apontando pra ESTA página estática,
// que é a indexável. Um arquivo por jogo pra a borda ler só o que precisa.
//
// Formato enxuto (array, não objeto) porque isto é baixado na borda a cada
// link compartilhado: [caminho, nome, imagem, nº de cartas, lançamento], com o
// caminho dentro de /games/ ("pokemon/base-set").
function escreveMapaDeSets(pages) {
  const porJogo = new Map();
  for (const page of pages) {
    let mapa = porJogo.get(page.game);
    if (!mapa) porJogo.set(page.game, (mapa = {}));
    // Logo em SVG (Magic) não vira prévia (ver imagemDePrevia): fica a carta.
    const img = imagemDePrevia(page.rep.setLogo) || imagemDePrevia(page.rep.image || "");
    const data = page.rep.setReleaseDate || "";
    // Nº de cartas como a página do set conta (uma por número, ver
    // cardsForLang): o page.cards junta as edições, e o "151" anunciava 415.
    // Por último, o total IMPRESSO (0 sem ele, 2026-12-03): é o que diz se a
    // lista é completa (listaCompleta, em functions/_lib/pagina-set.js).
    const linha = [`${page.url}/${page.slug}`, page.name, img, cardsForLang(page.cards, "pt").length, data, Number(page.rep.setTotal) || 0];
    // Uma entrada por setId do grupo: a página junta os chunks do mesmo set
    // (edições/línguas), e o link do app carrega UM desses ids.
    for (const id of new Set(page.cards.map((c) => c.setId).filter(Boolean))) mapa[id] = linha;
  }
  const dir = join("data", "set-pages");
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let total = 0;
  for (const [game, mapa] of porJogo) {
    writeFileSync(join(dir, `${game}.json`), JSON.stringify(mapa), "utf8");
    total += Object.keys(mapa).length;
  }
  console.log(`prerender-catalog: mapa de sets em data/set-pages/ (${porJogo.size} jogos, ${total} ids).`);
}

// ── Mapas da árvore /games (data/game-pages/) ───────────────────────────────
// <jogo>.json é o que a borda (functions/games/) precisa de cada jogo: a lista
// de sets da tela do jogo e, pra montar a página de uma carta, de quais chunks
// sai cada página de set:
//   { g: chave do jogo, l?: linha, n: nome, s: { <set>: { n: nome do set,
//     f: [chunks], c: nº de cartas, d: lançamento } },
//     r?: { <set antigo>: <set de hoje> },
//     m?: { "<set>/<carta>" antigo: "<url>/<set>/<carta>" de hoje } }
// Um arquivo por jogo, e não por set: o deploy está perto do teto de arquivos
// do Pages, e 2.700 mapas a mais não caberiam. O `r` é o de-para dos sets
// renomeados (scripts/lib/sets-renomeados.mjs), que a borda usa pro 301.
// O "m" são as cartas que mudaram de SET (data/cartas-movidas.json resolvido
// no catálogo de hoje, ver scripts/lib/cartas-movidas.mjs): a borda manda o
// endereço antigo pro de hoje sem ler chunk nenhum.
//
// legado-sets.json e legado-cartas/<letra>.json levam os endereços ANTIGOS
// (/set/ e /card/) pros novos: são eles que o 301 de functions/set/ e
// functions/card/ lê. O das cartas é fatiado pela 1ª letra (fatiaDoLegado):
// inteiro passa de 7 MB, e cada 301 leria tudo.
function escreveMapasDosJogos(pages, legadoCartas) {
  if (existsSync(MAPAS_DIR)) rmSync(MAPAS_DIR, { recursive: true, force: true });
  mkdirSync(MAPAS_DIR, { recursive: true });
  let registro = {};
  try { registro = JSON.parse(readFileSync(join("data", "cartas-movidas.json"), "utf8")); } catch { /* nenhuma carta mudou de set */ }
  const movidas = destinosDasMovidas(registro, pages);
  const porUrl = new Map();
  const legadoSets = {};
  for (const page of pages) {
    let m = porUrl.get(page.url);
    if (!m) {
      const jogo = jogoDaUrl(page.url);
      m = { g: jogo.game, n: jogo.nome, s: {} };
      if (jogo.linha) m.l = jogo.linha;
      porUrl.set(page.url, m);
    }
    const arquivos = [...new Set(page.cards.map((c) => ARQUIVO_DA_CARTA.get(c)).filter(Boolean))].sort();
    m.s[page.slug] = { n: page.name, f: arquivos, c: cardsForLang(page.cards, "pt").length, d: page.rep.setReleaseDate || "" };
    legadoSets[page.slugAntigo] = `${page.url}/${page.slug}`;
  }
  // Sets renomeados: o slug antigo no mapa do jogo (301 de /games) e no legado
  // do /set/, cujos slugs eram os mesmos nesses sets (só com a chave livre).
  // As chaves fixadas do legado ganham de qualquer outra: seguram o destino
  // que o nome novo de outro set tomaria (ver scripts/lib/sets-renomeados.mjs).
  const tabela = JSON.parse(readFileSync(new URL("./data/sets-renomeados.json", import.meta.url), "utf8"));
  // Mais o registro automático do deploy: o set cujo nome mudou na fonte, sem
  // PR (data/sets-renomeados-auto.json, ver scripts/lib/sets-renomeados.mjs).
  let automatico = {};
  try { automatico = JSON.parse(readFileSync(join("data", "sets-renomeados-auto.json"), "utf8")); } catch { /* nenhum set mudou de nome sozinho */ }
  // Id guardado no registro que foi aposentado depois (o set importado que a
  // fonte publicou com outro id): o de-para de id acha a carta de hoje.
  let merges = {};
  try { merges = JSON.parse(readFileSync(join("data", "card-id-merges.json"), "utf8")); } catch { /* sem aposentadoria nenhuma */ }
  const { porUrl: renomeados, legado: fixados, avisos } = enderecosRenomeados(pages, tabela, automatico, (id) => resolveMergedId(id, merges));
  for (const aviso of avisos) console.warn(`prerender-catalog: set renomeado sem destino — ${aviso}`);
  let deParas = 0;
  for (const [url, r] of renomeados) {
    const m = porUrl.get(url);
    if (!m) continue;
    m.r = r;
    for (const [antigo, hoje] of Object.entries(r)) {
      deParas++;
      // "" = set aposentado (dividido em outros): só o 301 de /games, sem /set/.
      if (hoje && !Object.prototype.hasOwnProperty.call(legadoSets, antigo)) legadoSets[antigo] = `${url}/${hoje}`;
    }
  }
  Object.assign(legadoSets, fixados);
  if (deParas) console.log(`prerender-catalog: ${deParas} endereços de set renomeado com 301 (${Object.keys(fixados).length} chaves do /set/ fixadas).`);
  let nMovidas = 0;
  for (const [url, m] of porUrl) {
    if (movidas.has(url)) { m.m = movidas.get(url); nMovidas += Object.keys(m.m).length; }
    writeFileSync(join(MAPAS_DIR, `${url}.json`), JSON.stringify(m), "utf8");
  }
  if (nMovidas) console.log(`prerender-catalog: ${nMovidas} carta(s) que mudaram de set com 301 do endereço antigo (data/cartas-movidas.json).`);
  writeFileSync(join(MAPAS_DIR, "legado-sets.json"), JSON.stringify(legadoSets), "utf8");
  const fatias = new Map();
  for (const slug of Object.keys(legadoCartas)) {
    const f = fatiaDoLegado(slug);
    if (!f) continue;
    if (!fatias.has(f)) fatias.set(f, {});
    fatias.get(f)[slug] = legadoCartas[slug];
  }
  mkdirSync(join(MAPAS_DIR, "legado-cartas"), { recursive: true });
  for (const [f, parte] of fatias) writeFileSync(join(MAPAS_DIR, "legado-cartas", `${f}.json`), JSON.stringify(parte), "utf8");
  console.log(`prerender-catalog: mapas de ${porUrl.size} jogos em ${MAPAS_DIR}/ + ${Object.keys(legadoSets).length} sets e ${Object.keys(legadoCartas).length} cartas com endereço antigo.`);
}

// Slug antigo -> endereço novo das cartas que tinham página estática, com a
// mesma régua de slug de antes (ver o comentário da seção).
//
// Até 2026-10-08 o mapa refazia também o RANKING (as 1.500 mais caras com o
// preço do dia, mais as mais vistas): quem tinha página em julho e saiu do
// top perdia o 301, e 906 das 1.269 cartas do sitemap de julho davam 404. O
// ranking de cada dia antigo não volta, então entra TODA carta dos três jogos
// que tinham página (1.266 das 1.269 voltam a achar o destino). O preço só
// ordena: num empate de slug, a mais cara leva o nome sem -2, como no ranking.
async function mapaDasCartasAntigas(pages) {
  const pricingByGame = {
    pokemon: await loadPricingTable("data/"),
    lorcana: await loadPricingTable("data/lorcana/"),
    onepiece: await loadPricingTable("data/onepiece/")
  };
  const candidates = new Map();
  for (const p of pages) {
    const pricing = pricingByGame[p.game];
    if (!pricing) continue;
    for (const card of p.cards) {
      const usd = refPriceUSD(pricing[card.id]);
      const k = `${p.game}|${card.id}`;
      if (!candidates.has(k) || candidates.get(k).score < usd) candidates.set(k, { card, setPage: p, score: usd });
    }
  }
  const porId = (a, b) => (String(a.card.id) < String(b.card.id) ? -1 : String(a.card.id) > String(b.card.id) ? 1 : 0);
  const ranked = [...candidates.values()].sort((a, b) => b.score - a.score || porId(a, b));
  const usados = new Set();
  const mapa = {};
  for (const cp of ranked) {
    const hasCjk = /[^\x00-\x7F]/.test(cp.card.name);
    let nameSlug = hasCjk ? slugify(`${cp.card.pokemonName || ""}-${cp.card.name}`) : slugify(cp.card.name);
    if (hasCjk && nameSlug.length < 4) nameSlug = slugify(`${cp.card.setId || ""}-${nameSlug}`) || nameSlug;
    const base = slugify(`${nameSlug}-${cp.card.number || cp.card.id}`) || slugify(cp.card.id) || "carta";
    let s = base, i = 2;
    while (usados.has(s)) s = `${base}-${i++}`;
    usados.add(s);
    const p = cp.setPage;
    mapa[s] = `${p.url}/${p.slug}/${p.slugsCartas.get(String(cp.card.id))}`;
  }
  return mapa;
}

// ── Página /games (todos os jogos) ──────────────────────────────────────────
// O topo da árvore: é pra onde a trilha das páginas de set e de carta aponta
// ("Jogos"), e é por ela que o robô chega em cada /games/<jogo>. Na ordem do
// hub, modernos primeiro e vintage por ano. Jogo sem nenhum set no catálogo
// (ainda "em breve") fica de fora.
// Sets e cartas de cada /games/<jogo> (o endereço é a chave).
function paginaDosJogos(stats) {
  const jogos = stats.rows;
  const summary = { n: stats.games, extra: stats.extra, sets: stats.totals.sets, cards: stats.totals.cards };
  const canonical = `${ORIGIN}/games`;
  const title = tEst("jogos.titulo");
  const desc = tEst("jogos.desc", summary);
  const item = (j) => {
    // Caixa branca atrás do logo, como no hub: vários logos são escuros (One
    // Piece, Gundam) e sumiam no fundo do cartão no tema escuro.
    const logo = j.logo ? `<span class="pj-logo-box"><img class="pj-logo" src="/${escapeAttr(j.logo)}" alt="" loading="lazy" decoding="async"></span>` : "";
    const v = { sets: j.sets, cartas: j.cards };
    return `<li><a class="pj-jogo" href="/games/${escapeAttr(j.url)}">${logo}<span class="pj-nome">${escapeHtml(j.nome)}</span><span class="pj-meta"><span${MARCA("jogos.meta", v)}>${escapeHtml(tEst("jogos.meta", v))}</span>${j.vintage ? ` · ${escapeHtml(j.vintage)}` : ""}</span></a></li>`;
  };
  const modernos = jogos.filter((j) => !j.vintage);
  const vintage = jogos.filter((j) => j.vintage);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: tEst("jogos.ldNome"),
    url: canonical,
    description: desc,
    isPartOf: { "@type": "WebSite", "@id": ORIGIN + "/#website", name: "Sleevu", url: ORIGIN + "/" },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: jogos.length,
      itemListElement: jogos.map((j, i) => ({ "@type": "ListItem", position: i + 1, name: j.nome, url: `${ORIGIN}/games/${j.url}` }))
    }
  };
  return `<!doctype html>
<html lang="${LANG_ESTATICA}" data-idioma-fixo data-traduzivel>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title${MARCA("jogos.titulo")}>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeAttr(desc)}">
    <link rel="canonical" href="${canonical}">
    <meta property="og:site_name" content="Sleevu">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${canonical}">
    <meta property="og:title" content="${escapeAttr(title.replace(" | Sleevu", ""))}">
    <meta property="og:description" content="${escapeAttr(desc)}">
    <meta property="og:image" content="${ORIGIN}/og-image.png">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
    <link rel="manifest" href="/manifest.json">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <meta name="theme-color" content="#e8ecf1" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#101218" media="(prefers-color-scheme: dark)">
    <!-- A página mora na RAIZ (games.html), então passa pelas guardas do
         check.mjs e do check-mobile.mjs como as do app. -->
    <meta name="apple-mobile-web-app-capable" content="yes">
    <script type="application/ld+json">${jsonLdSeguro(jsonLd)}</script>
    <script src="/src/theme.js"></script>
    ${SCRIPT_ESTATICA}
    <link rel="stylesheet" href="/styles.css">
${PR_STYLE}
    <style>
      .pj-links { display: flex; flex-wrap: wrap; gap: 0 20px; margin-top: 10px; }
      .pj-links a { color: inherit; font-weight: 600; text-underline-offset: 3px; padding: 12px 0; }
      .pj-grade { list-style: none; padding: 0; margin: 16px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
      .pj-jogo { display: flex; flex-direction: column; gap: 6px; min-height: 44px; padding: 14px; border: 1px solid var(--line, #2d333f); border-radius: 12px; color: inherit; text-decoration: none; background: var(--panel, #1a1c22); }
      .pj-jogo:hover { border-color: var(--accent, #e63946); }
      .pj-logo-box { display: flex; align-items: center; justify-content: center; height: 76px; padding: 10px; border-radius: 8px; background: #fff; box-sizing: border-box; }
      .pj-logo { max-width: 100%; max-height: 100%; object-fit: contain; }
      .pj-nome { font-weight: 700; }
      .pj-meta { color: var(--muted, #9aa0aa); font-size: 0.85rem; }
      .pj-secao { margin-top: 36px; font-size: 1.15rem; }
    </style>
  </head>
  <body>
    ${cabecalhoEstatico([["/explore", tEst("nav.explore"), "nav.explore"], ["/collection", tEst("nav.collection"), "nav.collection"]], tEst("aria.pages"))}
    <main class="pr-wrap">
      <div class="pr-hero">
        <div>
          <h1${MARCA("jogos.h1")}>${escapeHtml(tEst("jogos.h1"))}</h1>
          <p class="pr-sub"${MARCA("jogos.sub", summary)}>${escapeHtml(tEst("jogos.sub", summary))}</p>
          <div class="pj-links">
            <a href="/catalog-stats"${MARCA("jogos.stats")}>${escapeHtml(tEst("jogos.stats"))}</a>
            <a href="/pt-br/catalogo-tcg" hreflang="pt-BR" lang="pt-BR">Catálogo em português</a>
            <a href="/comparar">Sleevu vs Collectr</a>
            <a href="/blog/en/alternativas-ao-collectr"${MARCA("jogos.guide")}>${escapeHtml(tEst("jogos.guide"))}</a>
          </div>
        </div>
      </div>
      <ul class="pj-grade">${modernos.map(item).join("")}</ul>
      ${vintage.length ? `<h2 class="pj-secao">Vintage</h2>
      <ul class="pj-grade">${vintage.map(item).join("")}</ul>` : ""}
    </main>
  </body>
</html>
`;
}

async function main() {
  // Dois slugs por set. O ANTIGO segue a régua do diretório plano /set/ (único
  // entre TODOS os jogos, -2 pra quem colidia, na ordem fixa de GAMES): serve
  // só pro mapa do 301. O NOVO é único dentro do seu /games/<jogo>/, então
  // os -2 entre jogos somem (o "Unleashed" do Riftbound deixa de ser
  // unleashed-2 por causa do Pokémon). A base é a mesma nas duas réguas.
  // A régua dos dois mora em scripts/lib/paginas-de-set.mjs (o registro das
  // cartas que mudaram de set calcula o endereço antigo com ela).
  const usedAntigo = new Set();
  const usadosPorJogo = new Map();
  const pages = [];
  for (const { slug: game } of GAMES) {
    const byName = game === "pokemon" ? loadPokemonSets() : await loadGameSets(game);
    if (!byName.size) {
      console.log(`prerender-catalog: sem catálogo de ${game} — pulando.`);
      continue;
    }
    const gamePages = paginasDoJogo(game, byName, {
      usadosPorJogo,
      slugAntigo: (base) => {
        let antigo = base, i = 2;
        while (usedAntigo.has(antigo)) antigo = `${base}-${i++}`;
        usedAntigo.add(antigo);
        return antigo;
      },
      aoPular: (name) => console.warn(`prerender-catalog: ${game} sem endereço em functions/_lib/jogos.js — set "${name}" pulado.`)
    });
    for (const p of gamePages) p.gameLabel = jogoDaUrl(p.url).nome;
    gamePages.sort((a, b) => a.name.localeCompare(b.name));
    pages.push(...gamePages);
  }

  if (!pages.length) {
    console.log("prerender-catalog: nenhum catálogo encontrado — nada a fazer.");
    return;
  }

  // Recria a árvore de saída do zero (evita páginas órfãs de sets removidos).
  if (existsSync(GAMES_DIR)) rmSync(GAMES_DIR, { recursive: true, force: true });
  mkdirSync(GAMES_DIR, { recursive: true });
  for (const page of pages) {
    // Só a variante en (hreflang, e o x-default) é arquivo: a pt é a tela
    // do set do app, decorada na borda com os mesmos textos (functions/games/
    // e functions/_lib/pagina-set.js). As duas se referenciam via
    // <link rel=alternate>.
    // Nos jogos com o endereço da raiz em inglês (JOGOS_RAIZ_EN, 2026-12-03),
    // o -en não existe: a borda responde 301 pra raiz. Desde 2026-12-04 são
    // todos, e nada é escrito aqui (nem a pasta do jogo); jogo que voltasse ao
    // português voltaria a ter a -en, sem mexer neste arquivo.
    if (idiomaDoJogo(page.url) === "en") continue;
    const dir = join(GAMES_DIR, page.url);
    mkdirSync(dir, { recursive: true });
    // "Outros sets" só do MESMO /games/<jogo> (linkar 700 sets de outro jogo
    // em cada página viraria ruído pro leitor e pro crawler).
    const others = pages.filter((p) => p.url === page.url && p.slug !== page.slug).map((p) => ({ name: p.name, slug: p.slug }));
    const base = `${ORIGIN}/games/${page.url}/${page.slug}`;
    writeFileSync(join(dir, `${page.slug}-en.html`), setPageHtml(page, `${base}-en`, others, "en"), "utf8");
  }
  const stats = await catalogStats(pages, game => readPricing(game, { coverage: true }));
  const sample = sampleSheet(pages, stats.date);
  writeFileSync("games.html", paginaDosJogos(stats), "utf8");
  mkdirSync("pt-br", { recursive: true });
  for (const [lang, path] of Object.entries(reports)) {
    writeFileSync(path.slice(1) + ".html", reportHtml(stats, lang, sample.size), "utf8");
  }
  writeFileSync("catalog-stats.csv", catalogCsv(stats), "utf8");
  writeFileSync("catalog-sample.csv", sample.csv, "utf8");

  escreveMapaDeSets(pages);
  escreveMapasDosJogos(pages, await mapaDasCartasAntigas(pages));
  // Sets e cartas de cada /games/<jogo>, pra página Vintage (src/vintage.js)
  // mostrar os números de cada linha sem baixar o índice de 16 jogos: os
  // mesmos que a página /games escreve. { "<endereço>": [sets, cartas] }.
  // DEPOIS do escreveMapasDosJogos, que apaga e recria a pasta dos mapas.
  writeFileSync(join(MAPAS_DIR, "contagem.json"), JSON.stringify(Object.fromEntries(stats.rows.map(j => [j.url, [j.sets, j.cards]]))), "utf8");

  writeFileSync(join(MAPAS_DIR, "stats.json"), JSON.stringify({ ...stats.totals, games: stats.games }), "utf8");

  // ── Artistas ──────────────────────────────────────────────────────────────
  // Agrupa pelo NOME do ilustrador, cruzando os jogos: o mesmo artista pode
  // aparecer em mais de um catálogo, e uma página por (artista, jogo) partiria
  // a autoridade da URL no meio.
  const porArtista = new Map();
  for (const page of pages) {
    for (const c of page.cards) {
      const nome = String((c && c.artist) || "").trim();
      // "Artista desconhecido" é o rótulo que o índice usa pra carta SEM
      // ilustrador — não é uma pessoa e não pode virar página.
      if (!nome || /^artista desconhecido$/i.test(nome) || /^unknown/i.test(nome)) continue;
      let e = porArtista.get(nome);
      if (!e) { e = { name: nome, cards: [], jogos: new Map() }; porArtista.set(nome, e); }
      // O jogo vive na PÁGINA, não na carta do chunk: sem carimbar aqui, o link
      // pro app saía com `game=undefined` e caía no jogo errado da sessão.
      // E o endereço da página da carta (a miniatura da página do artista
      // linka pra ela).
      const slugCarta = page.slugsCartas.get(String(c.id));
      e.cards.push({ ...c, game: page.game, href: slugCarta ? `/games/${page.url}/${page.slug}/${slugCarta}` : "" });
      const j = e.jogos.get(page.game) || { game: page.game, label: page.gameLabel, n: 0 };
      j.n++; e.jogos.set(page.game, j);
    }
  }

  const artistPages = [];
  const artistSlugs = new Set();
  const candidatos = [...porArtista.values()]
    .filter((a) => a.cards.length >= ARTIST_MIN_CARDS)
    .sort((a, b) => b.cards.length - a.cards.length || a.name.localeCompare(b.name))
    .slice(0, ARTIST_PAGES);
  for (const a of candidatos) {
    // Nome que sluga pra nada (só CJK) não vira URL legível — fica de fora, em
    // vez de gerar /artist/2 e /artist/2-3.
    const base = slugify(a.name);
    if (base.length < 3) continue;
    let slug = base, i = 2;
    while (artistSlugs.has(slug)) slug = `${base}-${i++}`;
    artistSlugs.add(slug);
    // Mais valiosas primeiro não dá pra saber aqui (o preço vive noutro passo),
    // então: mais recentes primeiro, que é a obra que a pessoa procura.
    a.cards.sort((x, y) => String(y.setReleaseDate || "").localeCompare(String(x.setReleaseDate || "")));
    artistPages.push({ name: a.name, slug, cards: a.cards, porJogo: [...a.jogos.values()].sort((x, y) => y.n - x.n) });
  }

  if (existsSync(ARTIST_OUT_DIR)) rmSync(ARTIST_OUT_DIR, { recursive: true, force: true });
  mkdirSync(ARTIST_OUT_DIR, { recursive: true });
  for (const ap of artistPages) {
    writeFileSync(join(ARTIST_OUT_DIR, `${ap.slug}.html`), artistPageHtml(ap), "utf8");
  }

  // Decks da comunidade: nunca derruba o build (galeria fora do ar = 0 páginas).
  let deckPages = [];
  const hrefsDasCartas = new Map();
  for (const page of pages) {
    for (const [id, slugCarta] of page.slugsCartas) hrefsDasCartas.set(`${page.game}|${id}`, `/games/${page.url}/${page.slug}/${slugCarta}`);
  }
  try { deckPages = await buildDeckPages(hrefsDasCartas); } catch (e) { console.warn(`decks: pulado (${e.message})`); }

  // Índices pras telas /artists e /decks (functions/_lib/indices.js): o app
  // abre o artista em /detail?type=artist (noindex) e o deck em /decks?s=
  // (canonical /decks), então nenhum link do site chegava nestas páginas —
  // só o sitemap (2026-10-13). [slug, nome, nº de cartas | jogo], por nome.
  const porNome = (a, b) => String(a[1]).localeCompare(String(b[1]));
  writeFileSync(join(MAPAS_DIR, "artistas.json"), JSON.stringify(artistPages.map((a) => [a.slug, a.name, a.cards.length]).sort(porNome)));
  writeFileSync(join(MAPAS_DIR, "decks.json"), JSON.stringify(deckPages.map((d) => [d.slug, d.nome, d.jogo]).sort(porNome)));

  const remotePosts = await fetchBlogPosts();
  const collision = remotePosts.find(p => resumos.some(g => g.slug === p.slug));
  if (collision) throw new Error("Guia já publicado no editor: " + collision.slug);
  const blogPosts = [...resumos, ...remotePosts];
  // Os posts publicados, pro /llms.txt (2026-11-19). O seo-estatico.mjs roda
  // logo depois deste passo e não vai à rede: lê daqui o título e o resumo de
  // cada post (e os das traduções, em `versoes`). Medido em 19/11, dia do
  // primeiro post: o llms.txt listava os 52 jogos e nenhuma linha do blog.
  // Com o Supabase fora, os guias locais continuam presentes.
  writeFileSync(join(MAPAS_DIR, "blog.json"), JSON.stringify(blogPosts.map((p) => ({
    slug: p.slug, lang: p.lang || "", title: p.title || "", excerpt: p.excerpt || "", versoes: p.versoes || {}
  }))));
  // Os sitemap-*.xml de uma rodada anterior saem antes: tipo que ficou sem
  // página não pode deixar arquivo órfão fora do índice.
  for (const f of readdirSync(".")) if (/^sitemap-[a-z0-9-]+\.xml$/.test(f)) rmSync(f);
  const sitemaps = buildSitemaps(pages, deckPages, artistPages, blogPosts);
  for (const [nome, conteudo] of Object.entries(sitemaps)) writeFileSync(nome, conteudo, "utf8");
  const nUrls = Object.entries(sitemaps).filter(([nome]) => nome !== "sitemap.xml")
    .reduce((n, [, xml]) => n + (xml.match(/<loc>/g) || []).length, 0);
  console.log(`prerender-catalog: ${blogPosts.length} posts do blog no sitemap${blogPosts.length ? "" : " (sem post, o /blog fica fora)"}.`);
  const perGame = GAMES.map((g) => `${g.slug} ${pages.filter((p) => p.game === g.slug).length}`).join(" · ");
  console.log(`prerender-catalog: ${pages.length} páginas de set em /${GAMES_DIR}/ (${perGame}) + ${artistPages.length} páginas de artista em /${ARTIST_OUT_DIR}/ (de ${porArtista.size} artistas no catálogo, teto ${ARTIST_PAGES}) + ${deckPages.length} páginas de deck em /${DECK_OUT_DIR}/ + sitemap.xml (índice de ${Object.keys(sitemaps).length - 1} arquivos, ${nUrls} URLs).`);
}

await main();

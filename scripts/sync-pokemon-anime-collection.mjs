// カードダス ポケットモンスター アニメコレクション (Pokémon Carddass Anime
// Collection): as cartas de máquina Carddass da Bandai com cenas do anime de
// Pokémon, em 1998 e 1999 — o jogo vintage pcda. É outro produto da Pokémon
// Carddass de 1996–97 (o pcd, arte de jogo, uma carta por Pokémon): aqui cada
// carta é um fotograma do anime ou dos filmes, com o título e uma fala
// impressos, e por isso é jogo próprio (regra de 13/11/2026, docs/CATALOGO.md
// 4.1). Oito partes de 45 cartas, um set cada, e a numeração corre pela série
// inteira, com as MOVIE (dos filmes) e as EX no meio:
//   p1  パート1                     1–45
//   p2  パート2 ミュウツーの逆襲編    46–72 + MOVIE1–18
//   p3  パート3 グレン島の戦い編      73–111 + EX-1–6
//   p4  パート4 ミュウツー登場編      112–149 + EX-7–13
//   p5  パート5 ポケモンリーグ突入編  150–194
//   p6  パート6 オレンジ諸島突入編    195–233 + MOVIE19–24
//   p7  パート7 ルギア爆誕編          234–248 + MOVIE25–54
//   p8  パート8 オレンジ諸島完結編    249–293
// 293 + 54 + 13 = 360, o total que a Bulbapedia dá pra série ("Pokémon
// Carddass Anime Series, 1998–1999, 360 cards") e o "Cards 1-293" do Elite
// Fourum. Cada parte tem 6 キラ (prismas) e 39 normais; nas Partes 1–6 uma das
// prismas é o 隠しキラ (prisma escondida, coberta por um adesivo com outra
// cena): 45, 66, 111, 149, 173 e 200. As 7 e 8 não têm. O 金・銀編 de 2000
// (3 partes de 45, numeração própria) fica de fora: nenhuma fonte aceitável
// (levantamento de 2026-11-30, ver o ROADMAP). Se entrar, os ids levam a
// parte do 金・銀 (pcda-gs-…), porque o número recomeça em 1.
//
// Fonte: o blog "ひみつつうしんのカードダス自販機" (cotolipiyohiko.hatenablog.com,
// colecionador japonês; o domínio próprio cotolipiyohiko.com caiu, o endereço
// do Hatena segue no ar), um post por parte (2024), com as 45 cartas
// fotografadas em 5 grades 3×3, na ordem da numeração, e o texto que diz como
// a numeração corre. Sem licença, como o PokeBoon do pcd e o animecollection
// (ver o ROADMAP). Do blog vem o snapshot: as URLs das 5 grades de cada parte
// (data/vintage/pokemon-anime-collection.json). O resto é curadoria, em
// scripts/data/pokemon-anime-collection.json: o retângulo de cada carta na
// grade (medido nas próprias imagens, 2026-11-30), e o título impresso, a fala
// e a prisma, lidos nas cartas. O nome em inglês é nosso: os nomes oficiais
// do anime e da Pokédex.
//
// Imagem: a carta RECORTADA da grade pelo wsrv (cx/cy/cw/ch). Com `precrop`,
// o wsrv recorta antes de redimensionar — sem ele, o `w` do espelho do R2
// recortaria a grade já reduzida e pegaria o pedaço errado. O espelho guarda
// cada recorte numa chave própria (scripts/lib/img-mirror.mjs, chaveBase).
// Nenhum arquivo de imagem no repositório (teto de arquivos do Pages). A
// grade tem ~700 px de largura: a carta sai com ~215×310, o tamanho do
// PokeBoon do pcd; sem `w`, pra não ampliar.
//
// IDs: pcda-<número impresso>, sem a parte (a numeração não repete na série):
// pcda-001…pcda-293, pcda-movie01…pcda-movie54, pcda-ex01…pcda-ex13. A lista
// é fixa (produto de 1998–99); carta publicada que sumir do catálogo gerado
// continua (build, abaixo).
//
//   node scripts/sync-pokemon-anime-collection.mjs             # fetch (se der) + build
//   node scripts/sync-pokemon-anime-collection.mjs --no-fetch  # só build do snapshot
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readGlobalVar, readSnapshot, writeSnapshot, writeGameCatalog, sleep } from "./lib/sync-common.mjs";
import { renovaPrecosVendas } from "./lib/precos-vendas.mjs";

const ROOT = new URL("../", import.meta.url);
const SNAP = new URL("data/vintage/pokemon-anime-collection.json", ROOT);
const OUT = new URL("data/pcda/", ROOT);
export const LISTA = JSON.parse(readFileSync(new URL("scripts/data/pokemon-anime-collection.json", ROOT), "utf8"));
const NO_FETCH = process.argv.includes("--no-fetch");
export const ID_PREFIX = "pcda-";
export const BLOG = "https://cotolipiyohiko.hatenablog.com";
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Sleevu/1.0 (+sleevu.app)" };

// As partes, na ordem de lançamento. `ano`: só o ano, que é o que as fontes
// dão (PokemonCentral, ポケモンWiki, Bulbapedia); sem mês inventado — no mesmo
// ano, a ordem sai do nome ("パート1" < "パート2"…). `entrada`: o post do blog.
// `nums`: a numeração da parte, na ordem das grades.
const faixa = (a, b, f = String) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i));
const MOVIE = (a, b) => faixa(a, b, (n) => `MOVIE${n}`);
const EX = (a, b) => faixa(a, b, (n) => `EX-${n}`);
export const SETS = [
  { code: "p1", ano: "1998", ja: "パート1", en: "Part 1", entrada: "2024/03/24/161744", nums: faixa(1, 45) },
  { code: "p2", ano: "1998", ja: "パート2 ミュウツーの逆襲編", en: "Part 2: Mewtwo Strikes Back", entrada: "2024/03/31/051018", nums: [...faixa(46, 72), ...MOVIE(1, 18)] },
  { code: "p3", ano: "1998", ja: "パート3 グレン島の戦い編", en: "Part 3: Battle at Cinnabar Island", entrada: "2024/04/29/031634", nums: [...faixa(73, 111), ...EX(1, 6)] },
  { code: "p4", ano: "1998", ja: "パート4 ミュウツー登場編", en: "Part 4: Enter Mewtwo", entrada: "2024/05/01/001905", nums: [...faixa(112, 149), ...EX(7, 13)] },
  { code: "p5", ano: "1999", ja: "パート5 ポケモンリーグ突入編", en: "Part 5: Into the Pokémon League", entrada: "2024/05/07/234827", nums: faixa(150, 194) },
  { code: "p6", ano: "1999", ja: "パート6 オレンジ諸島突入編", en: "Part 6: Into the Orange Islands", entrada: "2024/05/20/003937", nums: [...faixa(195, 233), ...MOVIE(19, 24)] },
  { code: "p7", ano: "1999", ja: "パート7 ルギア爆誕編", en: "Part 7: Revelation Lugia", entrada: "2024/06/02/134828", nums: [...faixa(234, 248), ...MOVIE(25, 54)] },
  { code: "p8", ano: "1999", ja: "パート8 オレンジ諸島完結編", en: "Part 8: Orange Islands Finale", entrada: "2024/06/23/012500", nums: faixa(249, 293) }
];
export const setIdOf = (code) => `${ID_PREFIX}${code}`;
export const entradaUrl = (s) => `${BLOG}/entry/${s.entrada}`;
// As prismas escondidas (隠しキラ), pelo texto do blog de cada parte.
export const ESCONDIDAS = ["45", "66", "111", "149", "173", "200"];
export const GRADES_POR_PARTE = 5;

// Número impresso -> id: "1" -> pcda-001, "MOVIE3" -> pcda-movie03,
// "EX-7" -> pcda-ex07.
export function idDe(num) {
  const n = String(num).trim();
  let m;
  if (/^\d+$/.test(n)) return `${ID_PREFIX}${n.padStart(3, "0")}`;
  if ((m = /^MOVIE(\d+)$/.exec(n))) return `${ID_PREFIX}movie${m[1].padStart(2, "0")}`;
  if ((m = /^EX-(\d+)$/.exec(n))) return `${ID_PREFIX}ex${m[1].padStart(2, "0")}`;
  throw new Error(`número fora do padrão: ${num}`);
}

// As imagens de um post, na ordem: as fotos do Hatena (fotolife) do autor
// dentro do texto do post. As 5 primeiras são as grades; algumas partes têm
// mais (o verso do 隠しキラ, o papel da campanha).
export function gradesDoPost(html) {
  const corpo = (/<div class="entry-content[^"]*"[^>]*>([\s\S]*?)<div class="entry-footer/.exec(String(html)) || [, ""])[1];
  const urls = [];
  for (const m of corpo.matchAll(/<img[^>]+src="(https:\/\/cdn-ak\.f\.st-hatena\.com\/images\/fotolife\/c\/cotoli_piyohiko\/\d+\/\d+\.(?:jpe?g|png))"/g)) {
    if (!urls.includes(m[1])) urls.push(m[1]);
  }
  return urls;
}

async function fetchPage(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.text();
    } catch { /* retry */ }
    await sleep(1000 * (i + 1));
  }
  return null; // fonte fora do ar
}

// Snapshot: { source, updatedAt, partes: { p1: { url, grades: [5 URLs] } } }.
// O recorte de cada carta foi medido NAS grades do snapshot: se o post trocar
// as fotos, o snapshot fica (as antigas seguem no CDN do Hatena) e o log
// avisa, pra alguém medir de novo. Parte que o blog não devolve fica igual.
async function refreshSnapshot(existing) {
  const partes = { ...((existing && existing.partes) || {}) };
  let mudou = false;
  for (const s of SETS) {
    const html = await fetchPage(entradaUrl(s));
    if (html === null) { console.log(`  ${s.code}: blog inacessível — segue com o snapshot.`); continue; }
    const grades = gradesDoPost(html).slice(0, GRADES_POR_PARTE);
    const antes = partes[s.code];
    if (grades.length < GRADES_POR_PARTE) { console.log(`  ${s.code}: o post tem ${grades.length} grade(s) — segue com o snapshot.`); continue; }
    if (antes && JSON.stringify(antes.grades) !== JSON.stringify(grades)) {
      console.log(`  ⚠ ${s.code}: as grades do post mudaram; o recorte é das antigas — snapshot mantido (medir de novo).`);
      continue;
    }
    if (!antes) { partes[s.code] = { url: entradaUrl(s), grades }; mudou = true; }
    await sleep(500);
  }
  const candidate = { source: BLOG, updatedAt: new Date().toISOString().slice(0, 10), partes };
  console.log(`  blog: ${Object.keys(partes).length} de ${SETS.length} partes com as grades.`);
  if (mudou) await writeSnapshot(SNAP, candidate);
  return mudou ? candidate : existing;
}

// A carta recortada da grade, pelo wsrv. A ordem dos parâmetros é fixa: o
// espelho do R2 lê o recorte dela (chaveBase em scripts/lib/img-mirror.mjs e
// mirrorImg no src/shared.js).
export const IMG = (grade, [x, y, w, h]) => `https://wsrv.nl/?url=${encodeURIComponent(grade)}&cx=${x}&cy=${y}&cw=${w}&ch=${h}&precrop&output=webp`;

// Cartas do jogo. `snapshot`: as grades de cada parte.
export function cartasDoJogo(snapshot, lista = LISTA) {
  const porNum = new Map(lista.cartas.map((c) => [c.num, c]));
  const out = [];
  for (const s of SETS) {
    const grades = (snapshot && snapshot.partes && snapshot.partes[s.code] && snapshot.partes[s.code].grades) || [];
    for (const num of s.nums) {
      const c = porNum.get(num);
      if (!c) throw new Error(`${s.code}: carta ${num} fora da lista curada`);
      const grade = grades[c.grade - 1];
      out.push({
        id: idDe(num),
        name: c.en || c.ja || `No. ${num}`,
        ...(c.en && c.ja ? { nameJp: c.ja } : {}),
        set: s.ja,
        setId: setIdOf(s.code),
        number: num,
        setTotal: s.nums.length,
        setReleaseDate: s.ano,
        rarity: c.rar,
        // Fotograma do anime: sem ilustrador.
        artist: "",
        language: "ja",
        image: grade ? IMG(grade, c.r) : "",
        variants: ["Normal"],
        // Nenhuma parte tem logo próprio publicado: vale o logo do jogo
        // (Pokémon + "Carddass Anime Series", montado a pedido do Fernando em
        // 2026-11-30), a exceção vintage da regra 3 do docs/CATALOGO.md, como
        // o pcd. O nome da parte segue embaixo do tile.
        setLogo: "/assets/games/game_pcda.webp",
        vintage: true
      });
    }
  }
  return out;
}

async function build(snapshot) {
  const cards = cartasDoJogo(snapshot);
  const existing = (await readGlobalVar(new URL("cards.js", OUT), "TCG_CARDS")) || [];
  // O catálogo é só deste sync; mas carta publicada nunca some.
  const have = new Set(cards.map((c) => c.id));
  const merged = cards.concat(existing.filter((c) => c && c.id && !have.has(c.id)));
  // Preço só de vendas reais (data/vintage/precos-vendas.json, feito à mão).
  const pricing = await renovaPrecosVendas({}, merged);
  await writeGameCatalog(OUT, { cards: merged, pricing, webDir: "data/pcda/" });
  const porSet = {};
  for (const c of cards) porSet[c.setId] = (porSet[c.setId] || 0) + 1;
  const comImagem = cards.filter((c) => c.image).length;
  const prismas = cards.filter((c) => c.rarity !== "Normal").length;
  console.log(`  pcda: ${cards.length} cartas (${Object.entries(porSet).map(([k, v]) => `${k} ${v}`).join(", ")}; ${comImagem} com imagem; ${prismas} prismas) -> ${merged.length} totais`);
}

async function run() {
  console.log("Pokémon Carddass Anime Collection: Partes 1–8 (Bandai, 1998–1999, vintage)");
  let snapshot = await readSnapshot(SNAP);
  if (!NO_FETCH) snapshot = await refreshSnapshot(snapshot);
  await build(snapshot || { partes: {} });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) run();

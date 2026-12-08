// データカードダス NARUTO (Bandai, arcade): as cartas com código de barras no
// verso, dispensadas pelas máquinas. Duas séries catalogadas pela fonte:
//
//   ナルティメットカードバトル (DN-xxx, 2005–2007): 8 弾 + 2 folhas combo
//   究極任務 ナルティメットミッション (NM-xxx, 2007–2008): 4 章 + 特別任務
//
// (As séries seguintes — Formation NF/Cross — ainda não têm checklist aberta;
// quando aparecer fonte, entram aqui por append sem conflito.)
//
// Fonte: naruto.noihjp.com (acervo de fã japonês, Shift-JIS) — páginas por
// capítulo com código oficial + nome, SEM imagens (cartas ficam com o
// placeholder, mesmo caso do One Piece 2002). Padrão-snapshot: o build parte
// de data/vintage/naruto-datacarddass.json; o fetch só atualiza quando
// responde e não regride. ANEXA ao catálogo do Naruto (ids nrt-dc-*). Na
// Mission, o noihjp dá o número e a estreia; o NOME vem da lista oficial da
// Bandai (`mission` em data/vintage/naruto-dc-oficial.json, 02/12/2026).
//
// As promos da Mission (DMP-xxx e a CAN-001, set nrt-dc-s16) vêm de OUTRA
// fonte: a lista oficial da Bandai no Wayback, snapshot em
// data/vintage/naruto-dc-promos.json (ver PROMO_MISSION na lib). A captura é
// fixa e a série acabou em 2008, então o build só lê o snapshot; --promos
// relê a página (à mão, quando for preciso conferir).
//
//   node scripts/sync-naruto-datacarddass.mjs             # fetch + build
//   node scripts/sync-naruto-datacarddass.mjs --no-fetch  # só build
//   node scripts/sync-naruto-datacarddass.mjs --promos    # relê as promos no Wayback
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readGlobalVar, readSnapshot, writeSnapshot, snapshotCardCount, writeGameCatalog, sleep } from "./lib/sync-common.mjs";
import { PAGES, estreias, estreiasForaDaFaixa, montaVolume, ehVersaoPropria, dataDoSet, PROMO_MISSION, parsePromoMission, PROMO_CARD_BATTLE, CLEAR_MISSION } from "./lib/naruto-datacarddass.mjs";
import { aplicaRaridade } from "./naruto-raridade-hinokunian.mjs";
import { completaRaridade } from "./naruto-dc-raridade.mjs";
import { aplicaPrecosVendas, lePrecosVendas } from "./lib/precos-vendas.mjs";
const SNAP_RARIDADE = new URL("../data/vintage/naruto-raridade.json", import.meta.url);
// Lista do Card Battle 第1〜4弾 do blog do hash1ag (naruto-raridade-ameblo.mjs):
// aplicada depois do hinokunian, manda nos DN-001–107.
const SNAP_RARIDADE_CB = new URL("../data/vintage/naruto-raridade-ameblo.json", import.meta.url);
// O resto do Card Battle (DN-108–249) e a Mission: blog do nao-yoshi e
// Suruga-ya pela busca do Rakuten (naruto-dc-raridade.mjs), só em carta
// que ficou sem raridade.
const SNAP_RARIDADE_DC = new URL("../data/vintage/naruto-dc-raridade.json", import.meta.url);

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/naruto/", ROOT);

// Imagem CURADA do dono: assets/cards/naruto/<id>.(webp|jpg|png) substitui o
// placeholder (mesmo mecanismo do sync vintage).
function curatedImg(id) {
  for (const ext of ["webp", "jpg", "png"]) {
    if (existsSync(fileURLToPath(new URL(`assets/cards/naruto/${id}.${ext}`, ROOT)))) {
      return `/assets/cards/naruto/${id}.${ext}`;
    }
  }
  return "";
}
const SNAP = new URL("data/vintage/naruto-datacarddass.json", ROOT);
const CACHE_DIR = new URL("data/.cache/", ROOT);
const BASE = "http://naruto.noihjp.com/Goods/DataCarddas/";
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Sleevu/1.0 (+sleevu.app)" };
const NO_FETCH = process.argv.includes("--no-fetch");
const SNAP_PROMOS = new URL("data/vintage/naruto-dc-promos.json", ROOT);
// Listas oficiais da Bandai (scripts/naruto-dc-oficial-wayback.mjs): daqui saem
// as promos do Card Battle, os 疾風クリアカード da Mission e, desde 01/12/2026,
// o volume inteiro do Card Battle (as cartas que voltam mudadas num 弾).
const SNAP_OFICIAL = new URL("data/vintage/naruto-dc-oficial.json", ROOT);
const RELE_PROMOS = process.argv.includes("--promos");

// Logo do Card Battle (NARUTO ナルティメットカードバトル), recortado da capa do
// guia oficial (2026-09-30, ver assets/games/README.md). É a marca SÓ do
// primeiro título: a Mission (究極任務) tem logo próprio, que ainda não temos —
// os sets dela seguem sem setLogo e mostram o nome, pela regra de logo de set.
const CARD_BATTLE_LOGO = "/assets/games/game_naruto_datacarddass.webp";
const isCardBattle = (s) => s.name.startsWith("ナルティメットカードバトル");

// As 15 páginas da fonte (ordem, nome, faixa oficial de estreia e data) moram em
// scripts/lib/naruto-datacarddass.mjs, que o teste trava: o noihjp troca o
// título do 第1弾 com o do 第2弾 (02/11/2026).

async function fetchSjis(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (r.ok) return new TextDecoder("shift_jis").decode(await r.arrayBuffer());
    } catch (e) { /* retry */ }
    await sleep(1200 * (i + 1));
  }
  return null;
}

async function cached(name, getter) {
  const file = new URL(name, CACHE_DIR);
  try { return await readFile(file, "utf8"); } catch { /* sem cache */ }
  const text = await getter();
  if (text) { await mkdir(CACHE_DIR, { recursive: true }); await writeFile(file, text, "utf8"); }
  return text;
}

// Página do noihjp: código (DN-001/NM-001/…) e nome em células vizinhas. Varre
// o texto sem tags: linha que é só um código -> a próxima linha "normal" é o
// nome (se a próxima também for código, a carta fica sem nome e é pulada).
function parseCards(html) {
  const text = html.replace(/<[^>]+>/g, "\n");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const isCode = (l) => /^[A-Z]{1,4}-\d{1,4}$/.test(l);
  const cards = [];
  const seen = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (!isCode(lines[i]) || seen.has(lines[i])) continue;
    const name = lines[i + 1] && !isCode(lines[i + 1]) ? lines[i + 1] : "";
    if (!name || name.length > 40) continue; // célula de texto corrido: não é nome
    seen.add(lines[i]);
    cards.push({ code: lines[i], name });
  }
  return cards;
}

async function refreshSnapshot(existing) {
  const sets = [];
  let missed = 0;
  for (const def of PAGES) {
    // Cache pela PÁGINA, não pelo seq: o seq 1 deixou de ser a 01.php, e um
    // naruto-dc-01.html velho no disco traria o 第2弾 de volta como 第1弾.
    const cacheName = `naruto-dc-pagina-${def.page.replace(/\.php$/, "").replace(/[^A-Za-z0-9]+/g, "-")}.html`;
    const html = await cached(cacheName, () => fetchSjis(BASE + def.page));
    if (!html) { missed++; continue; }
    const cards = parseCards(html);
    if (cards.length) sets.push({ seq: def.seq, name: def.name, cards });
    await sleep(400); // gentileza com o site de fã
  }
  if (missed && !sets.length) { console.log("  noihjp inacessível — segue com o snapshot versionado."); return existing; }
  const candidate = { source: BASE, updatedAt: new Date().toISOString().slice(0, 10), sets };
  const newCount = snapshotCardCount(candidate);
  const oldCount = snapshotCardCount(existing);
  console.log(`  noihjp: ${sets.length} sets, ${newCount} cartas (snapshot: ${oldCount}).`);
  if (newCount < oldCount) { console.log(`  ⚠ REGRESSÃO (${newCount} < ${oldCount}) — snapshot mantido.`); return existing; }
  // Título trocado na fonte (foi assim com o 第1弾 e o 第2弾) põe carta no set
  // errado sem mudar a contagem: estreia fora da faixa oficial não entra.
  const fora = estreiasForaDaFaixa(sets);
  if (fora.length) { console.log(`  ⚠ ${fora.length} estreia(s) fora da faixa oficial (${fora.slice(0, 5).join("; ")}) — snapshot mantido.`); return existing; }
  if (newCount !== oldCount) await writeSnapshot(SNAP, candidate);
  return (await readSnapshot(SNAP)) || candidate;
}

// Relê a lista oficial de promos da Mission no Wayback (só com --promos). Não
// regride: lista menor que a do snapshot fica de fora, com aviso.
async function refreshPromos() {
  const existente = JSON.parse(await readFile(SNAP_PROMOS, "utf8").catch(() => "null"));
  const html = await fetchSjis(`http://web.archive.org/web/${PROMO_MISSION.captura}id_/${PROMO_MISSION.url}`);
  const cards = html ? parsePromoMission(html) : [];
  const antes = (existente && existente.cards || []).length;
  if (!cards.length || cards.length < antes) {
    console.log(`  promos: Wayback ${html ? `deu ${cards.length} cartas (snapshot: ${antes})` : "inacessível"} — snapshot mantido.`);
    return existente;
  }
  const novo = { source: PROMO_MISSION.url, captura: PROMO_MISSION.captura, updatedAt: new Date().toISOString().slice(0, 10), cards };
  await writeFile(SNAP_PROMOS, JSON.stringify(novo, null, 1) + "\n", "utf8");
  console.log(`  promos: ${cards.length} cartas gravadas em ${fileURLToPath(SNAP_PROMOS)}.`);
  return novo;
}

async function run() {
  console.log("Data Carddass NARUTO (Bandai 2005–2008, arcade vintage)");
  let snap = await readSnapshot(SNAP);
  if (!NO_FETCH) snap = await refreshSnapshot(snap);
  if (!snap || !snapshotCardCount(snap)) { console.log("  snapshot vazio — nada a construir."); return; }
  const promos = RELE_PROMOS ? await refreshPromos() : JSON.parse(await readFile(SNAP_PROMOS, "utf8").catch(() => "null"));

  // A carta pertence ao set em que ESTREOU (numeração global, relistagem não
  // vira carta nova) — a regra mora no estreias() da lib.
  const idDoSet = (seq) => `nrt-dc-s${String(seq).padStart(2, "0")}`;
  // Uma carta do set `s` (página do noihjp): `code` é o número do catálogo,
  // de onde sai o id.
  const novaCarta = (s, code, name, total) => {
    const cardId = `nrt-dc-${code.toLowerCase()}`;
    return {
      id: cardId,
      name,
      // Sem "Data Carddass — " na frente desde 2026-11-02: a linha já aparece
      // no cabeçalho e no endereço (contrato 7 do docs/CATALOGO.md).
      set: s.name,
      setId: idDoSet(s.seq),
      number: code,
      setTotal: total,
      // Curada por página (o noihjp não dá data): cardcheckbox, no PAGES.
      setReleaseDate: dataDoSet(s.seq),
      rarity: "",
      artist: "",
      language: "ja",
      image: curatedImg(cardId), // curada do dono se existir; senão placeholder (sem scans abertos)
      variants: ["Normal"],
      setLogo: isCardBattle(s) ? CARD_BATTLE_LOGO : "",
      vintage: true,
      vintageLine: "dc"
    };
  };
  // Nome das NM pela lista oficial da Bandai (auditoria de 02/12/2026,
  // `mission` no snapshot das listas oficiais). O noihjp junta ao nome, em 6
  // das 40 cartas com a Ｗ, o personagem do segundo código de barras
  // ("日向ネジ　【テンテン】"); a Bandai chama a carta só pelo principal, e as
  // outras 231 já batiam letra a letra. Número fora da lista oficial segue
  // com o nome do noihjp.
  const oficial = JSON.parse(await readFile(SNAP_OFICIAL, "utf8").catch(() => "null")) || {};
  const nomeOficial = new Map((oficial.mission || []).filter((c) => /^NM-/.test(c.num)).map((c) => [c.num, c.name]));
  const line = [];
  for (const { set: s, estreias: fresh } of estreias(snap.sets)) {
    for (const c of fresh) line.push(novaCarta(s, c.code, nomeOficial.get(c.code) || c.name, fresh.length));
  }
  // Raridade (N/R/SR/UR) do snapshot do hinokunian — só o Card Battle 第一〜四弾
  // (DN-001–107) tem página lá; o resto do DN e a Mission ficam sem. A lista
  // do Ameblo, logo abaixo, corrige esses mesmos 107.
  const rar = aplicaRaridade(line, await readSnapshot(SNAP_RARIDADE), { nomeDe: (c) => c.name });
  console.log(`  raridade: ${rar.aplicadas} cartas (hinokunian); ${rar.nomeDiferente} com nome diferente ficaram sem.`);
  // Por cima, a lista do blog (2026-11-27): as páginas do hinokunian relistam
  // os 弾 anteriores e se contradizem (DN-025, DN-053, DN-067), e o
  // aplicaRaridade fica com a primeira; o porquê está no script da lista.
  // Carta que a lista não cobre ou com nome diferente segue com a do
  // hinokunian.
  const rarCb = aplicaRaridade(line, await readSnapshot(SNAP_RARIDADE_CB), { nomeDe: (c) => c.name });
  console.log(`  raridade: ${rarCb.aplicadas} cartas do Card Battle 第1〜4弾 pela lista do Ameblo; ${rarCb.nomeDiferente} com nome diferente ficaram com a do hinokunian.`);

  // O volume inteiro (01/12/2026): no set do 弾 entram também as cartas
  // antigas que voltaram nele com desenho, fundo ou foil novos — as que a
  // lista oficial dá página própria (DN-001T3). O porquê e o que fica de
  // fora estão no montaVolume. Vem DEPOIS das duas passadas de raridade de
  // cima: elas casam pelo número da estreia, e a versão traz a raridade que
  // tem NAQUELE volume, do snapshot (vazia quando o volume não tem fonte).
  // O id sai do código da página, como o das estreias sai do número
  // (nrt-dc-dn-001 × nrt-dc-dn-001t3). Até aqui a lista só tem as estreias,
  // set a set, então ela é refeita na ordem das páginas — é assim que a
  // スペシャルコンボシート, sem estreia nenhuma, ganha o set dela (s04).
  const volumes = new Map();
  for (const e of oficial.cardBattleVolumes || []) {
    if (!volumes.has(e.seq)) volumes.set(e.seq, []);
    volumes.get(e.seq).push(e);
  }
  const estreiasDoSet = new Map();
  for (const c of line) {
    if (!estreiasDoSet.has(c.setId)) estreiasDoSet.set(c.setId, []);
    estreiasDoSet.get(c.setId).push(c);
  }
  const inteira = [];
  let versoes = 0;
  for (const s of [...snap.sets].sort((a, b) => a.seq - b.seq)) {
    const doSet = estreiasDoSet.get(idDoSet(s.seq)) || [];
    const completo = montaVolume(doSet, volumes.get(s.seq), (e) => {
      const versao = { ...novaCarta(s, e.codigo, e.name, 0), rarity: e.rarity || "" };
      // Holo trocado com a página da original (DN-051T do 第３弾, ver
      // mudaNaCarta): a imagem oficial é a mesma da estreia.
      if (!versao.image && !ehVersaoPropria(e)) versao.image = curatedImg(`nrt-dc-${e.num.toLowerCase()}`);
      return versao;
    });
    for (const c of completo) c.setTotal = completo.length;
    versoes += completo.length - doSet.length;
    inteira.push(...completo);
  }
  line.splice(0, line.length, ...inteira);
  if (versoes) console.log(`  volume inteiro: ${versoes} cartas que voltaram mudadas num volume seguinte (lista oficial no Wayback).`);

  // Promos da Mission, na ordem da lista oficial. Raridade "P", como as
  // promos da Formation e do Cross ("プロモ" do Suruga-ya vira a sigla).
  const cartasPromo = (promos && promos.cards) || [];
  for (const c of cartasPromo) {
    const cardId = `nrt-dc-${c.code.toLowerCase()}`;
    line.push({
      id: cardId,
      name: c.name,
      set: PROMO_MISSION.name,
      setId: `nrt-dc-s${PROMO_MISSION.seq}`,
      number: c.code,
      setTotal: cartasPromo.length,
      setReleaseDate: dataDoSet(PROMO_MISSION.seq),
      rarity: "P",
      artist: "",
      language: "ja",
      image: curatedImg(cardId),
      variants: ["Normal"],
      setLogo: "",
      vintage: true,
      vintageLine: "dc"
    });
  }
  console.log(`  promos da Mission: ${cartasPromo.length} cartas (lista oficial no Wayback).`);

  // Promos do Card Battle e 疾風クリアカード da Mission, na ordem da lista
  // oficial. As promos levam "P", como as da Mission; o clear card não tem
  // raridade impressa na lista.
  const extras = [
    { set: PROMO_CARD_BATTLE, cartas: oficial.cardBattlePromos || [], rarity: "P", setLogo: CARD_BATTLE_LOGO },
    { set: CLEAR_MISSION, cartas: oficial.missionClear || [], rarity: "", setLogo: "" }
  ];
  for (const { set: s, cartas, rarity, setLogo } of extras) {
    for (const c of cartas) {
      const cardId = `nrt-dc-${c.num.toLowerCase()}`;
      line.push({
        id: cardId,
        name: c.name,
        set: s.name,
        setId: `nrt-dc-s${s.seq}`,
        number: c.num,
        setTotal: cartas.length,
        setReleaseDate: dataDoSet(s.seq),
        rarity,
        artist: "",
        language: "ja",
        image: curatedImg(cardId),
        variants: ["Normal"],
        setLogo,
        vintage: true,
        vintageLine: "dc"
      });
    }
    console.log(`  ${s.name}: ${cartas.length} cartas (lista oficial no Wayback).`);
  }
  // Por último, o que segue sem raridade (Card Battle 第5弾 em diante, a
  // Mission e os 疾風クリアカード): anúncios do Suruga-ya, depois o nao-yoshi.
  const rarDc = completaRaridade(line, await readSnapshot(SNAP_RARIDADE_DC), { nomeDe: (c) => c.name });
  console.log(`  raridade completada: ${rarDc.suruga} pelos anúncios do Suruga-ya, ${rarDc.naoYoshi} pelo nao-yoshi; ${line.filter((c) => !c.rarity).length} seguem sem.`);
  if (rarDc.conflitos.length) console.log(`  fontes discordando, carta fica sem: ${rarDc.conflitos.join(", ")}`);

  const setsExtras = extras.filter((e) => e.cartas.length).length;
  console.log(`  build: ${line.length} cartas em ${snap.sets.length + (cartasPromo.length ? 1 : 0) + setsExtras} sets.`);

  const existing = (await readGlobalVar(new URL("cards.js", OUT), "TCG_CARDS")) || [];
  const kept = existing.filter((c) => c && !String(c.id).startsWith("nrt-dc-"));
  const have = new Set(kept.map((c) => c.id));
  const merged = kept.concat(line.filter((c) => !have.has(c.id)));
  const pricing = (await readGlobalVar(new URL("pricing.js", OUT), "TCG_PRICING")) || {};
  // Preço (2026-12-08): a Data Carddass não tem preço em API nenhuma. Carta
  // com COLETA de vendas reais (data/vintage/precos-vendas.json, feito à mão
  // por scripts/precos-vendas.mjs; a régua está em scripts/lib/precos-vendas.mjs)
  // ganha o preço de referência, como o Card Game de 2002 no
  // sync-naruto-vintage. Começou no ナルティメットカードバトル 第3弾
  // (nrt-dc-s03). Só mexe nas cartas desta linha (nrt-dc-): o que veio da
  // coleta no build anterior sai e entra de novo. Roda também no build
  // rápido (--no-fetch), então o preço vai pro ar no deploy do merge.
  const daLinha = new Set(line.map((c) => c.id));
  for (const id of Object.keys(pricing)) if (daLinha.has(id) && pricing[id] && pricing[id].vd) delete pricing[id];
  aplicaPrecosVendas(pricing, await lePrecosVendas(), daLinha);
  await writeGameCatalog(OUT, { cards: merged, pricing, webDir: "data/naruto/" });
  console.log(`Gravado em ${fileURLToPath(OUT)} — ${merged.length} cartas totais.`);
}

await run();

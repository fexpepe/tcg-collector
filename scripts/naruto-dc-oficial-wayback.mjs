// Data Carddass NARUTO — relê as listas OFICIAIS da Bandai no Wayback e grava
// o snapshot data/vintage/naruto-dc-oficial.json (Formation, Cross, promos e
// volumes do Card Battle, 疾風クリアカード da Mission e a Mission inteira). Roda
// À MÃO: a história acabou em 2010, as capturas são fixas
// (scripts/lib/naruto-dc-oficial.mjs) e o build só lê o snapshot. Rodar de
// novo só pra conferir ou trocar de captura.
//
//   node scripts/naruto-dc-oficial-wayback.mjs
//   node scripts/naruto-dc-oficial-wayback.mjs --volumes   # só os volumes do Card Battle
//   node scripts/naruto-dc-oficial-wayback.mjs --mission   # só a Mission (as 7 páginas)
//
// --volumes relê uma página só do Wayback (a lista do Card Battle) e a do
// hinokunian de cada volume, e deixa o resto do snapshot como está: é o que
// serve quando entra um volume novo no VOLUMES_CARD_BATTLE. --mission, do
// mesmo jeito, só as sete páginas da Mission (auditoria de 02/12/2026).
//
// Cache em data/.cache/naruto-dc-oficial/ (fora do git): o Wayback cai várias
// vezes por dia ("Temporarily Offline", 504), e o que já veio não é baixado de
// novo. Não regride: se uma parte vier menor que a do snapshot, a do snapshot
// fica, com aviso.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  PAGINAS_FORMATION, PAGINAS_CROSS, PAGINA_CARD_BATTLE, PAGINA_CLEAR_MISSION, PAGINAS_MISSION, CROSS_DO_PDF_5, VOLUMES_CARD_BATTLE,
  montaSnapshot, montaVolumesCardBattle, montaMission, raridadeDoOitavo
} from "./lib/naruto-dc-oficial.mjs";
import { parseHinokunian } from "./naruto-raridade-hinokunian.mjs";
import { NAO_YOSHI, parseNaoYoshi } from "./naruto-dc-raridade.mjs";

const ROOT = new URL("../", import.meta.url);
const SNAP = new URL("data/vintage/naruto-dc-oficial.json", ROOT);
const CACHE = new URL("data/.cache/naruto-dc-oficial/", ROOT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SO_VOLUMES = process.argv.includes("--volumes");
const SO_MISSION = process.argv.includes("--mission");
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Sleevu/1.0 (+sleevu.app)" };

// Decodifica pelo meta charset: a Formation e o Card Battle são Shift-JIS, a
// Cross é UTF-8.
function decodifica(buf) {
  const cabeca = Buffer.from(buf.slice(0, 3000)).toString("latin1");
  const cs = (/charset=["']?([\w-]+)/i.exec(cabeca) || [])[1] || "utf-8";
  return new TextDecoder(/shift|sjis/i.test(cs) ? "shift_jis" : /euc/i.test(cs) ? "euc-jp" : "utf-8").decode(buf);
}

async function captura({ ts, url }) {
  const arquivo = new URL(createHash("md5").update(`${ts} ${url}`).digest("hex").slice(0, 16) + ".html", CACHE);
  try { return await readFile(arquivo, "utf8"); } catch { /* sem cache */ }
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(`http://web.archive.org/web/${ts}id_/${url}`, { signal: AbortSignal.timeout(60000) });
      const html = decodifica(new Uint8Array(await r.arrayBuffer()));
      if (r.ok && !html.slice(0, 2000).includes("Temporarily Offline")) {
        await mkdir(CACHE, { recursive: true });
        await writeFile(arquivo, html, "utf8");
        return html;
      }
    } catch { /* tenta de novo */ }
    await sleep(4000 * (i + 1));
  }
  console.log(`  falhou: ${ts} ${url}`);
  return "";
}

// Raridade de cada carta DENTRO do volume: seq -> Map(número -> sigla). Do
// 第一弾 ao 第四弾, a página do hinokunian (site de fã no ar, Shift-JIS); o
// 第８弾, o bloco "SP弾" do post do nao-yoshi (captura fixa no Wayback, a
// mesma do naruto-dc-raridade.mjs). Volume sem fonte não entra aqui. Página
// que não vier deixa o volume sem raridade nova, e o "não regride" abaixo
// segura o snapshot.
const fonteDaRaridade = (v) => (v.raridade === "nao-yoshi" ? `https://web.archive.org/web/${NAO_YOSHI[0].ts}id_/${NAO_YOSHI[0].url}` : v.raridade);
async function raridadesDosVolumes() {
  const out = {};
  for (const v of VOLUMES_CARD_BATTLE.filter((x) => x.raridade)) {
    const url = fonteDaRaridade(v);
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const html = new TextDecoder("shift_jis").decode(await r.arrayBuffer());
      out[v.seq] = v.raridade === "nao-yoshi"
        ? raridadeDoOitavo(parseNaoYoshi(html, NAO_YOSHI[0]))
        : new Map(parseHinokunian(html).map(([num, sigla]) => [num, sigla]));
      console.log(`  ${v.titulo}: raridade de ${out[v.seq].size} cartas (${url}).`);
    } catch (e) {
      console.log(`  ${v.titulo}: ${url} inacessível (${e.message}).`);
    }
    await sleep(1500);
  }
  return out;
}

async function run() {
  console.log("Data Carddass NARUTO — listas oficiais no Wayback");
  const antigo = JSON.parse(await readFile(SNAP, "utf8").catch(() => "null")) || {};
  const paginas = new Map();
  const lista = SO_VOLUMES ? [PAGINA_CARD_BATTLE]
    : SO_MISSION ? PAGINAS_MISSION
      : [...PAGINAS_FORMATION, ...PAGINAS_CROSS, PAGINA_CARD_BATTLE, PAGINA_CLEAR_MISSION, ...PAGINAS_MISSION];
  for (const p of lista) {
    paginas.set(p.url, await captura(p));
  }
  const raridades = SO_MISSION ? {} : await raridadesDosVolumes();
  const partes = ["formation", "cross", "cardBattlePromos", "cardBattleVolumes", "missionClear", "mission"];
  const mantido = Object.fromEntries(partes.map((k) => [k, antigo[k] || []]));
  const novo = SO_VOLUMES
    ? { ...mantido, cardBattleVolumes: montaVolumesCardBattle(paginas.get(PAGINA_CARD_BATTLE.url), raridades) }
    : SO_MISSION ? { ...mantido, mission: montaMission(paginas) }
      : montaSnapshot(paginas, raridades);
  // Volume que veio inteiro mas sem a raridade (hinokunian fora do ar) não
  // entra por cima de um que já a tem: a contagem é a mesma e o "não regride"
  // de baixo não veria.
  const comRaridade = (lista) => (lista || []).filter((c) => c.rarity).length;
  if (comRaridade(novo.cardBattleVolumes) < comRaridade(antigo.cardBattleVolumes)) {
    console.log("  cardBattleVolumes: veio com menos raridade que o snapshot — mantido o do snapshot.");
    novo.cardBattleVolumes = antigo.cardBattleVolumes;
  }
  for (const k of partes) {
    const antes = (antigo[k] || []).length;
    if (novo[k].length < antes) {
      console.log(`  ${k}: ${novo[k].length} cartas, o snapshot tem ${antes} — mantido o do snapshot.`);
      novo[k] = antigo[k];
    } else console.log(`  ${k}: ${novo[k].length} cartas.`);
  }
  // As páginas do hinokunian não são captura (o site está no ar): entram
  // na lista sem carimbo de data. A do nao-yoshi é a captura do Wayback.
  const fontes = [...PAGINAS_FORMATION, ...PAGINAS_CROSS, CROSS_DO_PDF_5.fonte, PAGINA_CARD_BATTLE, PAGINA_CLEAR_MISSION, ...PAGINAS_MISSION]
    .map(({ ts, url }) => `${ts} ${url}`)
    .concat(VOLUMES_CARD_BATTLE.filter((v) => v.raridade).map((v) => (v.raridade === "nao-yoshi" ? `${NAO_YOSHI[0].ts} ${NAO_YOSHI[0].url}` : v.raridade)));
  const snap = {
    _: "Listas oficiais da Bandai no Wayback Machine (scripts/lib/naruto-dc-oficial.mjs). Gerado por scripts/naruto-dc-oficial-wayback.mjs; não editar à mão.",
    updatedAt: new Date().toISOString().slice(0, 10),
    fontes,
    ...Object.fromEntries(partes.map((k) => [k, novo[k]]))
  };
  await writeFile(SNAP, JSON.stringify(snap, null, 1) + "\n", "utf8");
  console.log(`Gravado em ${fileURLToPath(SNAP)}.`);
}

await run();

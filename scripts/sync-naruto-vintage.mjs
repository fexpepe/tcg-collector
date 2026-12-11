// NARUTO カードゲーム (Bandai, 2002–2006): catálogo vintage do Naruto a partir
// de QUATRO fontes que se completam (a numeração 忍-N/術-N/作-N/依-N é global e
// bate entre elas):
//
//   1. tcg-db.nikita.jp (DB de fã)  -> scans grandes + cartas dos vols. 14–16 e
//      promos; INCOMPLETO (ex.: vol.1 só 41 de 70) e com grupos "※確認中".
//   2. TV Tokyo (site oficial do anime de 2002, ainda no ar) -> lista OFICIAL
//      dos vols. 1–13 com número, nome e thumbnail de cada carta.
//   3. cardcheckbox.com -> datas de lançamento, totais oficiais e FAIXAS de
//      numeração dos 17 volumes (transcritas em OFFICIAL_VOLUMES abaixo; são
//      história encerrada em 2006, não mudam — por isso hardcoded, sem scraper).
//   4. Lista oficial da BANDAI (site do jogo, carddas.com/naruto/cardlist/,
//      pelo Wayback) -> TODOS os produtos: 17 boosters, starters, folhas,
//      moedas e promos. Só COMPLETA: número que nenhuma das outras tem entra
//      com o nome oficial e sem imagem. Snapshot versionado, montado à mão por
//      scripts/naruto-lista-oficial-bandai.mjs (o CI não fala com o Wayback).
//      Entrou em 2026-11-04: o catálogo tinha 793 dos 1.252 números oficiais
//      (faltavam os vols. 14–17 quase inteiros e a Itachi 忍-203/365/367).
//
// Mesmo padrão-snapshot dos vintage do One Piece: o build SEMPRE parte dos
// snapshots versionados (data/vintage/naruto-*.json); o fetch só atualiza o
// snapshot quando responde e não regride. ANEXA ao catálogo do Naruto (mantém
// cartas de outras linhas — ex.: um futuro moderno da TCGCSV).
//
//   node scripts/sync-naruto-vintage.mjs             # fetch (se der) + build
//   node scripts/sync-naruto-vintage.mjs --no-fetch  # só build dos snapshots
//
// IDs são PEGAJOSOS: uma carta que já existe no catálogo mantém o id pra sempre
// (mapeado pelo número oficial), mesmo que a fonte da imagem mude — coleções de
// usuários referenciam esses ids.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readGlobalVar, readSnapshot, writeSnapshot, snapshotCardCount, writeGameCatalog, sleep } from "./lib/sync-common.mjs";
import { aplicaRaridade } from "./naruto-raridade-hinokunian.mjs";
import { parseTvtCards, indiceDeCuradas, lerArtesAlternativas } from "./lib/naruto-vintage-fontes.mjs";
import { aplicaPrecosVendas, lePrecosVendas } from "./lib/precos-vendas.mjs";
const SNAP_RARIDADE = new URL("../data/vintage/naruto-raridade.json", import.meta.url);
// Raridade lida na própria carta (os pontos do rodapé), pros 巻ノ十六 e 十七,
// que o hinokunian não tem. Feita à mão, em 2026-12-10; a nota do arquivo
// explica os pontos.
const SNAP_RARIDADE_IMPRESSA = new URL("../data/vintage/naruto-raridade-impressa.json", import.meta.url);
const SNAP_BANDAI = new URL("../data/vintage/naruto-bandai-oficial.json", import.meta.url);

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("data/naruto/", ROOT);
const SNAP_DB = new URL("data/vintage/naruto-carddass.json", ROOT);
const SNAP_TVT = new URL("data/vintage/naruto-tvtokyo.json", ROOT);
// Promos confirmadas publicamente sem scan no tcg-db (curadoria manual):
// entram com placeholder de imagem; um scan futuro do tcg-db assume na hora.
const CURATED_PROMOS = new URL("data/vintage/naruto-promos-curated.json", ROOT);
// Cartas de torneio (2026-12-02, pedido do Fernando): as promos que a Bandai
// deu como prêmio de torneio vão pro set "Tournament & Trophy Cards" com a
// etiqueta Tournament, e os 任務完遂証明書 (certificados por rank, sem número
// oficial) entram como cartas novas no mesmo set. Cada carta leva a prova (a
// página de evento da Bandai no Wayback). Curadoria manual; ver o `note` do
// arquivo.
const CURATED_TORNEIO = new URL("data/vintage/naruto-torneio.json", ROOT);
// Reimpressões com desenho novo e o mesmo número (o 忍-19 do 極意忍法帖): uma
// carta à parte cada, no set de extras. Curadoria manual; ver
// lerArtesAlternativas em scripts/lib/naruto-vintage-fontes.mjs.
const SNAP_ARTE_ALT = new URL("data/vintage/naruto-arte-alternativa.json", ROOT);
const CACHE_DIR = new URL("data/.cache/", ROOT);
const DB_BASE = "https://tcg-db.nikita.jp";
const TVT_BASE = "https://www.tv-tokyo.co.jp/anime/naruto2002/goods";
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Sleevu/1.0 (+sleevu.app)" };
const NO_FETCH = process.argv.includes("--no-fetch");

// ── Tabela oficial dos 17 volumes (cardcheckbox.com, checada em 2026-07) ─────
// date: conferida em 2026-11-12 contra a lista de produtos da BANDAI
// (web.archive.org/web/20070103022221/http://www.carddas.com/naruto/product/,
// cada volume casado pela faixa 忍-N) e a página do Vol. 1 de dez/2002
// (web.archive.org/web/20021215134330/http://www.carddas.com/naruto/product/index.shtml,
// "2002年12月13日発売"). A Bandai vence o cardcheckbox: os vols. 2 e 3, que
// ali eram "2003年00月" e tinham mês estimado (03 e 06), são 2003年2月 e 5月;
// os vols. 11, 12 e 14 são "上旬" (início do mês), não dias 13/15/16.
// Data só com o MÊS ("2003-02") quando a Bandai não dá o dia (auditoria de
// 09/12/2026): até aqui "上旬" e mês sem dia viravam dia 01 e "下旬" dia 25,
// dias que nenhuma fonte diz e que a tela mostrava como se fossem o
// lançamento. O mês sozinho é o formato que o Data Carddass já usa. Nos
// outros volumes o dia é o do cardcheckbox e o mês bate com a Bandai.
// total: o "構成" oficial (inclui cartas que as fontes ainda não listam — o
// progresso x/total fica honesto), mais as cartas novas dos starters lançados
// junto (風雲/雷鳴, 守鶴/蝦蟇, 烈火/迅雷, 木ノ葉/呪印, 暗躍, 豪雷), que a
// faixa do volume inclui. ranges: faixas de numeração novas de cada volume;
// buracos entre faixas são produtos especiais (PRODUTOS, abaixo).
//
// Vol. 10 (auditoria de 09/12/2026): era 忍-205～233 e total 80. Os 忍-230～
// 233 não são do 巻ノ十: a Bandai só os lista no 忍兵法札絵巻 弐 (booster e
// folha) e no 忍兵法札大全, e a página de produtos dá "忍-230～233" como
// cartas NOVAS do 弐 (2005年2月); a TV Tokyo não os põe no vol. 10. O volume é
// 57 (booster) + 14 (as novas dos starters 烈火の書/迅雷の書: 忍-224～229,
// 術-210/211, 作-208～213) = 71, a mesma conta dos vols. 5, 8, 12, 15 e 16.
const OFFICIAL_VOLUMES = [
  { vol: 1,  name: "巻ノ壱",                        date: "2002-12-13", total: 70, ranges: { "忍": [1, 24],    "術": [1, 24],    "作": [1, 22] } },
  { vol: 2,  name: "巻ノ弐 鬼人！再不斬編",         date: "2003-02",    total: 57, ranges: { "忍": [25, 43],   "術": [25, 42],   "作": [23, 42] } },
  { vol: 3,  name: "巻ノ参 挑戦者集結！編",         date: "2003-05",    total: 57, ranges: { "忍": [44, 60],   "術": [43, 60],   "作": [43, 60],   "依": [1, 4] } },
  { vol: 4,  name: "巻ノ四 死の森の試験！編",       date: "2003-08-08", total: 57, ranges: { "忍": [67, 84],   "術": [67, 84],   "作": [67, 84],   "依": [5, 7] } },
  { vol: 5,  name: "巻ノ五 実力伯仲！予選死闘編",   date: "2003-10-24", total: 78, ranges: { "忍": [85, 114],  "術": [85, 105],  "作": [85, 107],  "依": [8, 11] } },
  { vol: 6,  name: "巻ノ六 それぞれの試験！編",     date: "2004-01",    total: 57, ranges: { "忍": [118, 135], "術": [109, 126], "作": [115, 132], "依": [12, 14] } },
  { vol: 7,  name: "巻ノ七 激突！中忍最終選抜戦編", date: "2004-04-16", total: 57, ranges: { "忍": [136, 153], "術": [127, 144], "作": [133, 150], "依": [15, 17] } },
  { vol: 8,  name: "巻ノ八 強襲！木ノ葉崩し編",     date: "2004-07-09", total: 71, ranges: { "忍": [154, 180], "術": [145, 168], "作": [151, 168], "依": [18, 19] } },
  { vol: 9,  name: "巻ノ九 暁の凶星編",             date: "2004-09-25", total: 57, ranges: { "忍": [186, 204], "術": [173, 191], "作": [174, 190], "依": [25, 26] } },
  { vol: 10, name: "巻ノ十 受け継ぎ託すもの編",     date: "2004-12-07", total: 71, ranges: { "忍": [205, 229], "術": [192, 211], "作": [191, 213], "依": [27, 29] } },
  { vol: 11, name: "巻ノ十一 結成！木ノ葉小隊編",   date: "2005-04",    total: 57, ranges: { "忍": [234, 254], "術": [214, 231], "作": [220, 235], "依": [30, 31] } },
  { vol: 12, name: "巻ノ十二 戦慄の刻印編",         date: "2005-07",    total: 73, ranges: { "忍": [255, 283], "術": [232, 254], "作": [236, 254], "依": [32, 33] } },
  { vol: 13, name: "巻ノ十三 両雄激突！終末の谷編", date: "2005-09-06", total: 58, ranges: { "忍": [288, 306], "術": [255, 275], "作": [255, 267], "依": [34, 36], "騎": [7, 8] } },
  { vol: 14, name: "巻ノ十四 豪華絢爛！忍大結集編", date: "2005-12",    total: 57, ranges: { "忍": [325, 342], "術": [276, 295], "作": [268, 285], "依": [37, 37] } },
  { vol: 15, name: "巻ノ十五 若き日の伝説編",       date: "2006-03-17", total: 64, ranges: { "忍": [344, 367], "術": [305, 323], "作": [286, 304], "依": [38, 39] } },
  { vol: 16, name: "巻ノ十六 火の継承者 編",        date: "2006-06-09", total: 66, ranges: { "忍": [368, 392], "術": [324, 343], "作": [305, 322], "依": [40, 42] } },
  { vol: 17, name: "巻ノ十七 雄き獣の島編",         date: "2006-09-08", total: 57, ranges: { "忍": [397, 417], "術": [344, 361], "作": [323, 337], "依": [44, 46] } }
];
// ── Produtos especiais, fora dos 17 volumes (auditoria de 09/12/2026) ────────
// Até aqui as cartas deles caíam todas num set só, "拡張・スペシャル"
// (Expansions & Specials, 126 cartas de 11 produtos e 4 anos). Agora cada
// produto tem o seu set, com as cartas que ESTREARAM nele: número novo
// (ranges, as faixas "novas" que a página de produtos da Bandai dá) ou
// desenho novo de número antigo (as artes alternativas com `set`, em
// data/vintage/naruto-arte-alternativa.json). Reimpressão com o mesmo
// desenho não vira carta: é a mesma carta do produto de estreia (o 忍兵法札絵巻
// de 2004 e a チョコ só reimprimem, salvo o 作-22 da チョコ).
// Fonte: web.archive.org/web/20070103022221/http://www.carddas.com/naruto/product/
// (faixas novas, preço e mês) e a lista de cartas da Bandai
// (naruto-bandai-oficial.json, o nome do produto no "収録"). date: só o mês,
// que é o que a Bandai dá; o 上旬/中旬/下旬 fica no comentário.
//   秘技伝授スターター: 2003年7月, 2 formas (ナルト＆イルカ先生, サスケ＆カカシ先生), 840円.
//     A lista da Bandai tem 17 das 18 novas (falta o 作-66; a página de
//     produtos dá 作-61～66).
//   拡張シート 極意忍法帳: 2003年12月上旬, 13 folhas.
//   雪姫忍法帖: 2004年8月, folhas do filme 大活劇！雪姫忍法帖だってばよ!!.
//   忍兵法札絵巻 弐: 2005年2月上旬, booster (84) e folha (52) com as MESMAS 12
//     novas; as PR忍-5～6/PR作-1～3 do booster e as OP忍-1～5 da folha ficam
//     nos sets de promos (decisão do Fernando, 2026-12-02).
//   コインプラス / コインプラス2 (a lista de cartas escreve COIN+ e COIN+2; o
//     nome em katakana é o da página de produtos): 2005年5月 e 2006年5月上旬,
//     carta + moeda.
//   拡張ファイリングシート: 2005年8月下旬, folhas do filme 大激突！幻の地底遺跡だってばよ
//     (os 騎-1～6 são os 騎士 do filme).
//   忍兵法札大全: 2005年11月上旬, caixa de coleção (2625円).
//   拡張ファイリングシート2: 2006年1月下旬, folhas da ナルティメットヒーロー3. A
//     curadoria das artes alternativas anotava "2006.3.17" pras três -alt
//     dele; vale o mês da Bandai.
//   スペシャルコンボシート2: 2006年7月中旬, 1 carta do Card Game por folha (as 45
//     do Data Carddass estão no nrt-dc-s07).
//   NARUTO-ナルト-カードゲームチョコ: Bandai Candy, 2006 (sem mês na página:
//     www.bandai.co.jp/candy/products/2006/33312.html), 32 cartas no formato
//     novo; só o 作-22 tem desenho novo (as outras 31 são reimpressão).
const PRODUTOS = [
  { setId: "nrt-sp-higi",   name: "秘技伝授スターター",                 date: "2003-07", ranges: { "忍": [61, 66], "術": [61, 66], "作": [61, 66] } },
  { setId: "nrt-sp-gokui",  name: "拡張シート 極意忍法帳",              date: "2003-12", ranges: { "忍": [115, 117], "術": [106, 108], "作": [108, 114] } },
  { setId: "nrt-sp-yuki",   name: "雪姫忍法帖",                         date: "2004-08", ranges: { "忍": [181, 185], "術": [169, 172], "作": [169, 173], "依": [20, 24] } },
  { setId: "nrt-sp-bs2",    name: "忍兵法札絵巻 弐",                    date: "2005-02", ranges: { "忍": [230, 233], "術": [212, 213], "作": [214, 219] } },
  { setId: "nrt-sp-coin1",  name: "コインプラス",                       date: "2005-05", ranges: { "COIN": [1, 8] } },
  { setId: "nrt-sp-kfs",    name: "拡張ファイリングシート",             date: "2005-08", ranges: { "忍": [284, 287], "騎": [1, 6] } },
  { setId: "nrt-sp-daizen", name: "忍兵法札大全",                       date: "2005-11", ranges: { "忍": [307, 324] } },
  { setId: "nrt-sp-kfs2",   name: "拡張ファイリングシート2",            date: "2006-01", ranges: { "忍": [343, 343], "術": [296, 304] } },
  { setId: "nrt-sp-coin2",  name: "コインプラス2",                      date: "2006-05", ranges: { "COIN": [9, 16] } },
  { setId: "nrt-sp-spc2",   name: "スペシャルコンボシート2",            date: "2006-07", ranges: { "忍": [393, 396], "依": [43, 43] } },
  { setId: "nrt-sp-choco",  name: "NARUTO-ナルト-カードゲームチョコ",   date: "",        ranges: {} }
];
const produtoDoSetId = new Map(PRODUTOS.map((p) => [p.setId, p]));
function classifyProduto(num) {
  const m = String(num).match(/^(忍|術|作|依|騎|COIN)-(\d+)$/);
  if (!m) return null;
  const n = Number(m[2]);
  return PRODUTOS.find((p) => p.ranges[m[1]] && n >= p.ranges[m[1]][0] && n <= p.ranges[m[1]][1]) || null;
}

const PROMO_SET = "プロモーションカード";
// Número de produto especial que nenhuma faixa de PRODUTOS cobre (hoje
// nenhum: o teste tests/naruto-vintage-fontes.test.mjs trava o set vazio).
// Fica como rede: carta nova da lista da Bandai num buraco das faixas entra
// aqui, com aviso, em vez de sumir.
const EXTRA_SET = "拡張・スペシャル";
const ATARI_SET = "あたりカード";       // comprovantes de prêmio das vending machines (curados, sem fonte)
// Prêmios de torneio e certificados (naruto-torneio.json). Vem primeiro na
// seção de promos (groupNarutoSets, src/app.js).
const TORNEIO_SET = "大会景品・任務完遂証明書";
// O 巻ノ零 (2003): o 全員サービス do 週刊少年ジャンプ, as cinco promos -R
// (PR忍-5-R, 6-R, PR作-1-R, 2-R e 3-R). A lista oficial da Bandai registra as
// cinco sob "週刊少年ジャンプ2003 / 全員サービス"; a TV Tokyo, em 04/09/2003,
// já dava a campanha por encerrada. Sem data exata: o set fica sem data e na
// seção de promos, não antes do 巻ノ壱. O subtítulo é o do pedido do Fernando
// (02/12/2026); a página da TV Tokyo só diz "巻ノ零".
const VOL0_SET = "巻ノ零 木の葉隠れの里 伝説の忍 編";
const UNKNOWN_SET = "※確認中";          // sobras que nenhuma faixa/fonte classifica
// setId de cada set fora dos volumes. Set curado com nome fora daqui vira
// nrt-unk<N> (e o sync avisa).
const SET_ID_FIXO = { [TORNEIO_SET]: "nrt-tournament", [VOL0_SET]: "nrt-vol0", [PROMO_SET]: "nrt-promo", [EXTRA_SET]: "nrt-extra", [ATARI_SET]: "nrt-atari" };
for (const p of PRODUTOS) SET_ID_FIXO[p.name] = p.setId;
// Ordem dos sets fora dos volumes no catálogo (a página de Sets tem a própria):
// os produtos especiais em ordem de lançamento, depois as promos.
const SETS_DEPOIS_DOS_VOLUMES = [...PRODUTOS.map((p) => p.name), TORNEIO_SET, VOL0_SET, PROMO_SET, EXTRA_SET, ATARI_SET, UNKNOWN_SET];

// Imagem da TV Tokyo que o leitor da página não pega ou que a página troca
// (auditoria de 09/12/2026, card_13.html do 巻ノ十三):
//   - 忍-302 カゲロウ: a página usa a n297.jpg (琴姫, o 忍-297) também na linha
//     do 忍-302; a n302.jpg do mesmo servidor é a カゲロウ.
//   - 術-270 e 作-257: as duas cartas têm dois desenhos no booster e a página
//     lista "術-270-a"/"術-270-b", que o leitor (só "<tipo>-<número>") pula.
//     A carta do catálogo fica com o desenho -a, e a -b é arte alternativa
//     (naruto-arte-alternativa.json), como as outras nove de dois desenhos
//     do volume, que já tinham imagem.
// Só vale pra carta sem scan do tcg-db e sem imagem curada.
const TVT_IMAGEM = { "忍-302": "n302.jpg", "術-270": "j270a.jpg", "作-257": "s257a.jpg" };

async function fetchText(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.text();
    } catch (e) { /* retry */ }
    await sleep(1200 * (i + 1));
  }
  return null;
}

// Páginas antigas em Shift-JIS: baixa os BYTES e decodifica na mão.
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

// ── Fonte 1: tcg-db.nikita.jp (igual à v1 deste script) ──────────────────────
function parseDbSetList(html) {
  const sets = [];
  const seen = new Set();
  const re = /<a href='\/cardlist\/nrt\/\?exp=([^'&]+)'>([^<]+?)\s*\((\d+)\s*枚\)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    const exp = decodeURIComponent(m[1]);
    if (seen.has(exp)) continue;
    seen.add(exp);
    sets.push({ exp, name: m[2].trim(), official: Number(m[3]) || 0 });
  }
  return sets;
}

function parseDbCards(html) {
  const cards = [];
  const seen = new Set();
  const re = /<img src='\/img\/card\/nrt\/([^']+)\.jpg'[^>]*>[\s\S]{0,200}?<span style='font-weight:bold;font-size:120%;'>([^<]+?)[\s　]+<a href='\?name=[^']*'>([^<]+)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    const code = m[1].trim();
    if (code === "back" || seen.has(code)) continue;
    seen.add(code);
    cards.push({ code, num: m[2].trim(), name: m[3].trim() });
  }
  return cards;
}

async function refreshDbSnapshot(existing) {
  const listHtml = await cached("naruto-explist.html", () => fetchText(`${DB_BASE}/explist/nrt/`));
  if (!listHtml) { console.log("  tcg-db inacessível — segue com o snapshot versionado."); return existing; }
  const setDefs = parseDbSetList(listHtml);
  if (!setDefs.length) { console.log("  parser não achou sets no tcg-db — snapshot mantido."); return existing; }
  const sets = [];
  for (const def of setDefs) {
    const html = await fetchText(`${DB_BASE}/cardlist/nrt/?exp=${encodeURIComponent(def.exp)}`);
    const cards = html ? parseDbCards(html) : [];
    if (cards.length) sets.push({ name: def.name, official: def.official, cards });
    await sleep(700); // gentileza com o site de fã
  }
  const candidate = { source: `${DB_BASE}/explist/nrt/`, updatedAt: new Date().toISOString().slice(0, 10), sets };
  const newCount = snapshotCardCount(candidate);
  const oldCount = snapshotCardCount(existing);
  console.log(`  tcg-db: ${sets.length} sets, ${newCount} cartas (snapshot: ${oldCount}).`);
  if (newCount < oldCount) { console.log(`  ⚠ REGRESSÃO tcg-db (${newCount} < ${oldCount}) — snapshot mantido.`); return existing; }
  if (newCount !== oldCount) await writeSnapshot(SNAP_DB, candidate);
  return (await readSnapshot(SNAP_DB)) || candidate;
}

// ── Fonte 2: TV Tokyo (lista oficial dos vols. 1–13, Shift-JIS) ──────────────
// O leitor (parseTvtCards) mora em scripts/lib/naruto-vintage-fontes.mjs, com
// os formatos da página que ele precisa entender.
async function refreshTvtSnapshot(existing) {
  const vols = [];
  let missed = 0;
  for (let v = 1; v <= 13; v++) {
    const nn = String(v).padStart(2, "0");
    const html = await cached(`naruto-tvtokyo-${nn}.html`, () => fetchSjis(`${TVT_BASE}/card_${nn}.html`));
    if (!html) { missed++; continue; }
    const cards = parseTvtCards(html);
    if (cards.length) vols.push({ vol: v, cards });
    await sleep(400);
  }
  if (missed && !vols.length) { console.log("  TV Tokyo inacessível — segue com o snapshot versionado."); return existing; }
  const candidate = { source: `${TVT_BASE}/card_01.html`, updatedAt: new Date().toISOString().slice(0, 10), sets: vols.map((v) => ({ name: `vol${v.vol}`, vol: v.vol, cards: v.cards })) };
  const newCount = snapshotCardCount(candidate);
  const oldCount = snapshotCardCount(existing);
  console.log(`  TV Tokyo: ${vols.length} volumes, ${newCount} cartas (snapshot: ${oldCount}).`);
  if (newCount < oldCount) { console.log(`  ⚠ REGRESSÃO TV Tokyo (${newCount} < ${oldCount}) — snapshot mantido.`); return existing; }
  if (newCount !== oldCount) await writeSnapshot(SNAP_TVT, candidate);
  return (await readSnapshot(SNAP_TVT)) || candidate;
}

// ── Classificação e build ─────────────────────────────────────────────────────
function classifyByRange(num) {
  const m = String(num).match(/^(忍|術|作|依|騎)-(\d+)$/);
  if (!m) return null;
  const [, prefix, nRaw] = m;
  const n = Number(nRaw);
  for (const v of OFFICIAL_VOLUMES) {
    const r = v.ranges[prefix];
    if (r && n >= r[0] && n <= r[1]) return v;
  }
  return null;
}

// Imagens CURADAS: um arquivo assets/cards/naruto/<id>.(webp|jpg|png) no repo
// SUBSTITUI a imagem da fonte (ex.: 忍-2 — o tcg-db só tem o scan do reprint
// 2003; a impressão original 2002 entra curada). Nada existe -> segue a fonte.
// Arte trocada entra como <id>-v2, -v3… e vale a versão mais alta (o porquê
// está no indiceDeCuradas: /assets/* é immutable).
const CURADAS = indiceDeCuradas((() => {
  try { return readdirSync(fileURLToPath(new URL("assets/cards/naruto/", ROOT))); } catch { return []; }
})());
function curatedImg(id) {
  const nome = CURADAS.get(id);
  return nome ? `/assets/cards/naruto/${nome}` : null;
}

const IMG_DB = (code) => `https://wsrv.nl/?url=${encodeURIComponent(`tcg-db.nikita.jp/img/card/nrt/${code}.jpg`)}&w=440&output=webp`;
// Thumbs da TV Tokyo são pequenas: &we (without enlargement) evita esticar.
const IMG_TVT = (file) => `https://wsrv.nl/?url=${encodeURIComponent(`www.tv-tokyo.co.jp/anime/naruto2002/goods/cardimg/${file}`)}&w=440&we&output=webp`;

// Id ASCII estável pra carta sem scan do tcg-db: nrt-nin-19, nrt-jutsu-30...
// Promos seguem o padrão dos códigos do tcg-db (PRN-006 = PR忍-6), com pad 3,
// pra um scan futuro cair no MESMO id (e o id pegajoso segurar de qualquer jeito).
const NUM_SLUG = { "忍": "nin", "術": "jutsu", "作": "saku", "依": "irai", "騎": "ki" };
const PR_SLUG = { "忍": "PRN", "術": "PRJ", "作": "PRS", "依": "PRI", "騎士": "PRK" };
// Da lista oficial da Bandai (2026-11-04): 忍-1(PS) = reimpressão de brinde
// do jogo de PS, com selo próprio -> nrt-PSN-001 (mesmo molde das promos);
// COIN-1 (moedas COIN+) e CAN-1 (cartas do porta-cartas 木ノ葉絵巻) seguem o
// K-7 do tcg-db: nrt-COIN-001, nrt-CAN-001.
const PS_SLUG = { "忍": "PSN", "術": "PSJ", "作": "PSS", "依": "PSI" };
function numId(num) {
  const pr = String(num).match(/^PR(忍|術|作|依|騎士)-(\d+)$/);
  if (pr) return `nrt-${PR_SLUG[pr[1]]}-${String(pr[2]).padStart(3, "0")}`;
  const op = String(num).match(/^OP忍-?(\d+)$/);
  if (op) return `nrt-OPN-${String(op[1]).padStart(3, "0")}`;
  const ps = String(num).match(/^(忍|術|作|依)-(\d+)\(PS\)$/);
  if (ps) return `nrt-${PS_SLUG[ps[1]]}-${String(ps[2]).padStart(3, "0")}`;
  const sigla = String(num).match(/^([A-Z]+)-(\d+)$/);
  if (sigla) return `nrt-${sigla[1]}-${String(sigla[2]).padStart(3, "0")}`;
  const m = String(num).match(/^(忍|術|作|依|騎)-(\d+)$/);
  return m ? `nrt-${NUM_SLUG[m[1]]}-${m[2]}` : `nrt-x-${encodeURIComponent(num)}`;
}

// O tcg-db numera as cartas de cavaleiro (騎) como "K-7"; a Bandai imprime e
// lista "騎-7". É a MESMA carta (テムジン do vol. 13): sem juntar as duas
// grafias, a lista oficial criaria uma segunda Temujin. O id fica o de
// sempre (nrt-K-007, do código do scan).
const numCanonico = (num) => String(num).replace(/^K-(\d+)$/, "騎-$1");

// Nome que a fonte usa quando ainda não sabe o nome da carta. O "＆" é o
// 忍-234 da TV Tokyo, que só escreve o "＆" da dupla (a Bandai: 奈良シカマル＆
// 秋道チョウジ).
const NOME_PROVISORIO = new Set(["名称確認中", "＆"]);

// Grupo do tcg-db com cartas de produto ainda não identificado ("※確認中1"
// a "※確認中5"): na prática, reimpressões com moldura nova.
const A_CONFIRMAR = /確認中/;

// Erros de digitação da TV Tokyo, conferidos na lista oficial da Bandai.
// 作戦-035 エミナ (vol. 13): a miniatura é ir035 (依頼人) e a Bandai lista
// 依-35 エミナ; o 作-35 de verdade é 紅き四つ葉のクローバーを探せ, do vol. 2.
// Até 2026-11-04 a エミナ estava no catálogo como 作-35, com o id
// nrt-saku-35. O id FICA com ela (é a carta que as coleções marcaram); o
// 作-35 do vol. 2 ganha id novo (ver o desempate de id no build).
// 術-232 柔拳 (vol. 11): o 柔拳 é o 術-231 (Bandai, 巻ノ十一); o 術-232 é o
// 木ノ葉大旋風 do vol. 12. Como o volume vem da 1ª aparição na TV Tokyo, o
// erro punha o 木ノ葉大旋風 (nrt-J-232) no vol. 11.
const TVT_ERRATA = [
  { vol: 13, num: "作-35", name: "エミナ", para: "依-35" },
  { vol: 11, num: "術-232", name: "柔拳", para: "術-231" }
];
const ID_DO_NUMERO = { "nrt-saku-35": "依-35" }; // id publicado -> número certo

// Cartas que a TV Tokyo trocou entre si: o número está certo, mas o nome E a
// miniatura são os da outra carta. 忍-142/忍-143 (vol. 7): a TV Tokyo dá o
// 忍-142 como はがねコテツ (n142.jpg mostra a コテツ) e o 忍-143 como 神月イズモ.
// A carta impressa é o contrário: 忍-142 神月イズモ e 忍-143 はがねコテツ, como na
// lista da Bandai, na de raridade e nas fotos do Mercari (m43171472468 e
// 2Ja35R4Ddx3Ujt3GAoqhW6, conferidas em 2026-12-10). O 忍-143 vem do tcg-db
// com nome e scan certos; o 忍-142 só tinha a TV Tokyo, então saía como uma
// segunda コテツ, sem raridade (a do hinokunian casa pelo nome). O nome
// troca, e a miniatura, que é a da outra carta, fica de fora. A troca só vale
// enquanto a TV Tokyo mantiver o erro.
// 作-232 (vol. 11): só o NOME está errado. A TV Tokyo chama a carta de 一服 (que
// é o 作-204 do vol. 10), mas a s232.jpg já mostra a carta certa, シカマルの分析,
// como na lista da Bandai e na foto do Suruga-ya (GL406699, conferida em
// 2026-12-10). Por isso essa entrada mantém a miniatura (manterImg).
const TVT_TROCADAS = [
  { vol: 7, num: "忍-142", tvt: "はがねコテツ", certo: "神月イズモ" },
  { vol: 7, num: "忍-143", tvt: "神月イズモ", certo: "はがねコテツ" },
  { vol: 11, num: "作-232", tvt: "一服", certo: "シカマルの分析", manterImg: true }
];

// Erros de digitação da lista oficial da Bandai, conferidos na carta impressa.
// 術-290 (巻ノ十四): a lista escreve 百列掌, mas a carta diz 百烈掌 (ひゃくれつしょう),
// como a lista de raridade do hinokunian e a do Data Carddass da própria
// Bandai. Conferido na foto do anúncio m63841502591 do Mercari (2026-12-09).
// Como o tcg-db não tem a carta, o nome vinha só da Bandai. A troca acontece
// só enquanto o nome for o errado: se a lista for corrigida, nada muda aqui.
const BANDAI_ERRATA = [
  { num: "術-290", lista: "百列掌", impresso: "百烈掌" }
];

async function run() {
  console.log("NARUTO カードゲーム (Bandai 2002–2006, vintage)");
  let snapDb = await readSnapshot(SNAP_DB);
  let snapTvt = await readSnapshot(SNAP_TVT);
  if (!NO_FETCH) {
    snapDb = await refreshDbSnapshot(snapDb);
    snapTvt = await refreshTvtSnapshot(snapTvt);
  }
  if (!snapDb && !snapTvt) { console.log("  sem snapshot algum — nada a construir."); return; }
  const artesAlt = lerArtesAlternativas(await readSnapshot(SNAP_ARTE_ALT));

  // União por NÚMERO oficial. tcg-db manda no nome/scan quando tem a carta;
  // TV Tokyo completa o resto (nome oficial + thumb).
  const byNum = new Map(); // num -> { num, name, code (scan tcg-db), img (thumb tvt), dbSet, tvtVol }
  for (const s of (snapDb && snapDb.sets) || []) {
    for (const c0 of s.cards || []) {
      // Scan de arte alternativa é da carta alternativa, não da original: sem
      // isto, o 作-22 do 巻ノ壱 ficava com o scan da reimpressão de 2006 (o
      // tcg-db chama ESSE de S-022 e a original de S-022_2).
      if (artesAlt.scans.has(c0.code)) continue;
      const c = { ...c0, num: numCanonico(c0.num) };
      const cur = byNum.get(c.num);
      // O tcg-db tem 2+ scans pro mesmo número (re-impressões: N-004 e N-004_3).
      // Com o MESMO desenho (só fundo ou moldura novos) é a mesma carta: fica
      // um registro só, com o scan de código base (sem sufixo _N) — o id
      // nrt-<código> derivado dele é o estável. Com desenho novo, o scan é de
      // uma arte alternativa e já saiu logo acima.
      // Exceção: o scan de um grupo "※確認中" do tcg-db (reimpressões de
      // 2003–2006 com moldura nova, de produto ainda não identificado) não
      // toma o lugar do scan do volume certo, mesmo tendo o código base. Sem
      // isto, o 作-13 do 巻ノ壱 ficava com a reimpressão de 2005 (S-013, verde
      // claro holo) no lugar da original de 2002 (S-013_2). Conferido em
      // 2026-12-09: é o único número em que isso acontece (o 作-22 já sai
      // como arte alternativa).
      if (!cur) byNum.set(c.num, { num: c.num, name: c.name, code: c.code, img: "", dbSet: s.name });
      else if (cur.code.includes("_") && !c.code.includes("_") && !(A_CONFIRMAR.test(s.name) && !A_CONFIRMAR.test(cur.dbSet))) { cur.code = c.code; cur.name = c.name; }
    }
  }
  for (const s of (snapTvt && snapTvt.sets) || []) {
    for (const c0 of s.cards || []) {
      const errata = TVT_ERRATA.find((e) => e.vol === s.vol && e.num === c0.num && e.name === c0.name);
      const trocada = TVT_TROCADAS.find((e) => e.vol === s.vol && e.num === c0.num && e.tvt === c0.name);
      const c = errata ? { ...c0, num: errata.para } : trocada ? { ...c0, name: trocada.certo, img: trocada.manterImg ? c0.img : "" } : c0;
      const cur = byNum.get(c.num);
      if (cur) { if (!cur.img && c.img) cur.img = c.img; if (cur.tvtVol == null) cur.tvtVol = s.vol; }
      else byNum.set(c.num, { num: c.num, name: c.name, code: "", img: c.img, dbSet: "", tvtVol: s.vol, nomeSolto: !!c.nomeSolto });
    }
  }

  // Promos curadas: só COMPLETAM (número que nenhuma fonte tem). Nunca tocam
  // numa carta que já veio com scan — o snapshot/tcg-db sempre manda. Vêm
  // ANTES da lista da Bandai: o nome curado (ex.: うちはサスケ（金箔押し）) é
  // escolha feita à mão e já tem tradução.
  //
  // `variants` é a exceção: o acabamento é da CARTA, não da fonte que trouxe o
  // scan, então vale mesmo quando o número já veio de outra fonte. Sem ele, a
  // carta sai "Normal" como todas. A PR忍-1-R (箔押し, a versão com estampa em
  // foil da PR忍-1) só existe em foil e saía "Normal" até 2026-11-23.
  // `tournament: true` segue a mesma regra: é da carta (prêmio de torneio) e
  // vira a etiqueta Tournament da cápsula (src/capsula.js, torneio()).
  // `set` também (2026-12-02): até aqui ele só valia na carta que a lista
  // curada CRIAVA (as あたり); agora tira do set de promos a carta que já veio
  // de outra fonte (as -R do 巻ノ零, as promos de torneio).
  const variantesCuradas = new Map();
  const torneiosCurados = new Set();
  const setsCurados = new Map();
  try {
    const curated = JSON.parse(await readFile(CURATED_PROMOS, "utf8"));
    let added = 0;
    for (const c of curated.cards || []) {
      if (Array.isArray(c.variants) && c.variants.length) variantesCuradas.set(c.num, c.variants.map(String));
      if (c.tournament === true) torneiosCurados.add(c.num);
      if (c.set) setsCurados.set(c.num, c.set);
      if (byNum.has(c.num)) { if (c.rarity && !byNum.get(c.num).rarity) byNum.get(c.num).rarity = c.rarity; continue; }
      // `set`/`id` explícitos permitem sets curados fora das promos (ex.: あたり).
      byNum.set(c.num, { num: c.num, name: c.name, code: "", img: "", dbSet: c.set || PROMO_SET, rarity: c.rarity || "", curatedId: c.id || "" });
      added += 1;
    }
    console.log(`  promos curadas: +${added} sem scan (de ${curated.cards.length} confirmadas).`);
  } catch (e) { console.log("  promos curadas: arquivo ausente/inválido — seguindo sem."); }

  // Cartas de torneio (naruto-torneio.json). `premios`: promo que já existe,
  // com a etiqueta Tournament; vai pro set de torneio, menos a que tem
  // `ficaNoSet` (o canal oficial dela era outro, ex.: sorteio, e o torneio
  // veio depois). `certificados`: cartas novas, só daqui. Número que não
  // existe em fonte nenhuma fica de fora com aviso: o arquivo não cria promo.
  try {
    const torneio = JSON.parse(await readFile(CURATED_TORNEIO, "utf8"));
    let premios = 0, certificados = 0;
    for (const p of torneio.premios || []) {
      if (!p.num) continue;
      torneiosCurados.add(p.num);
      if (!p.ficaNoSet) setsCurados.set(p.num, TORNEIO_SET);
      premios++;
    }
    for (const c of torneio.certificados || []) {
      if (!c.num || !c.id || !c.name) continue;
      if (Array.isArray(c.variants) && c.variants.length) variantesCuradas.set(c.num, c.variants.map(String));
      torneiosCurados.add(c.num);
      setsCurados.set(c.num, TORNEIO_SET);
      if (!byNum.has(c.num)) { byNum.set(c.num, { num: c.num, name: c.name, code: "", img: "", dbSet: TORNEIO_SET, rarity: c.rarity || "", curatedId: c.id }); certificados++; }
    }
    console.log(`  torneio: ${premios} promos com prêmio de torneio, +${certificados} certificados.`);
  } catch (e) { console.log("  torneio: arquivo ausente/inválido — seguindo sem."); }

  // Lista oficial da Bandai: COMPLETA o que as fontes de cima não têm (nome
  // oficial, sem imagem) e corrige só dois casos de nome — o que a TV Tokyo
  // deu montado de pedaços (nomeSolto, ver o leitor) e o provisório
  // "名称確認中". Nome que já existe não muda: o mapa de tradução e a
  // raridade casam pelo nome japonês. A mesma carta aparece em várias páginas
  // (reimpressão em starter/folha); vale a 1ª, que é a de estreia (os boosters
  // vêm antes no snapshot).
  const snapBandai = await readSnapshot(SNAP_BANDAI);
  let novasBandai = 0, nomesBandai = 0;
  for (const p of (snapBandai && snapBandai.pages) || []) {
    for (const c of p.cards || []) {
      const cur = byNum.get(c.num);
      if (cur) {
        if (!cur.bandai) cur.bandai = p.page;
        if ((cur.nomeSolto || NOME_PROVISORIO.has(cur.name)) && c.name && cur.name !== c.name) { cur.name = c.name; nomesBandai++; }
        cur.nomeSolto = false;
        continue;
      }
      byNum.set(c.num, { num: c.num, name: c.name, code: "", img: "", dbSet: p.page === "promo" ? PROMO_SET : "", bandai: p.page });
      novasBandai++;
    }
  }
  for (const e of BANDAI_ERRATA) {
    const c = byNum.get(e.num);
    if (c && c.name === e.lista) { c.name = e.impresso; nomesBandai++; }
  }
  console.log(`  Bandai (lista oficial): +${novasBandai} cartas que nenhuma fonte tinha, ${nomesBandai} nomes corrigidos.`);
  for (const [num, file] of Object.entries(TVT_IMAGEM)) {
    const c = byNum.get(num);
    if (c && !c.code) c.img = file;
  }

  // Ids pegajosos: número -> id já publicado no catálogo atual.
  const existing = (await readGlobalVar(new URL("cards.js", OUT), "TCG_CARDS")) || [];
  const idByNum = new Map();
  // Primeiro vence: no catálogo os sets oficiais vêm antes dos grupos de
  // sobras, então o id base (nrt-N-001) ganha do scan repetido (nrt-N-001_2).
  for (const c of existing) {
    if (!String(c.id).startsWith("nrt-") || !c.number) continue;
    if (artesAlt.ids.has(c.id)) continue; // mesmo número da original, outra carta
    // Só a linha desta carta passa pela grafia canônica (K-7 -> 騎-7): o
    // número de outra linha (CCG americano, Data Carddass) fica como está.
    const num = ID_DO_NUMERO[c.id] || (c.vintageLine === "nrtcg" ? numCanonico(c.number) : c.number);
    if (!idByNum.has(num)) idByNum.set(num, c.id);
  }
  // Id de cada número em DUAS passadas: primeiro os que já têm id (publicado,
  // curado ou do scan), depois os derivados do número. Derivado que cair num
  // id já usado ganha sufixo (-2, -3…): o 作-35 do vol. 2 daria nrt-saku-35,
  // que é o id da エミナ (ver TVT_ERRATA).
  const idDe = new Map();
  const usados = new Set(artesAlt.ids);
  for (const c of byNum.values()) {
    const id = idByNum.get(c.num) || c.curatedId || (c.code ? `nrt-${c.code}` : "");
    if (id) { idDe.set(c.num, id); usados.add(id); }
  }
  for (const c of byNum.values()) {
    if (idDe.has(c.num)) continue;
    let id = numId(c.num);
    for (let n = 2; usados.has(id); n++) id = `${numId(c.num)}-${n}`;
    idDe.set(c.num, id); usados.add(id);
  }

  // Set de cada carta: lista da TV Tokyo (oficial, vols. 1–13) > faixas de
  // numeração (vols. 14–17 e reclassificação dos "※確認中" do tcg-db) >
  // promo do tcg-db > extras (produtos especiais) > desconhecido.
  const volByNo = new Map(OFFICIAL_VOLUMES.map((v) => [v.vol, v]));
  const setsOut = new Map(); // setName -> { meta, cards: [] }
  const setDoNum = new Map(); // num -> setName da carta original
  // O set curado vence tudo: é escolha feita à mão, com fonte (ver acima).
  for (const num of setsCurados.keys()) if (!byNum.has(num)) console.log(`  ⚠ set curado: ${num} não está em fonte nenhuma — fica de fora.`);
  for (const card of byNum.values()) {
    const vol = card.tvtVol != null ? volByNo.get(card.tvtVol) : classifyByRange(card.num);
    const setCurado = setsCurados.get(card.num);
    const produto = classifyProduto(card.num);
    let setName, meta;
    if (setCurado) { setName = setCurado; meta = null; }
    else if (vol) { setName = vol.name; meta = vol; }
    else if (produto) { setName = produto.name; meta = null; }
    else if (card.dbSet === ATARI_SET) { setName = ATARI_SET; meta = null; }
    else if (/^(PR|OP忍|CAN-)|\(PS\)$/.test(card.num) || card.dbSet === PROMO_SET) { setName = PROMO_SET; meta = null; }
    else if (/^(忍|術|作|依|騎|K|COIN)/.test(card.num)) { setName = EXTRA_SET; meta = null; console.log(`  ⚠ ${card.num}: fora das faixas dos volumes e dos produtos — vai pro ${EXTRA_SET}.`); }
    else { setName = UNKNOWN_SET; meta = null; }
    if (!setsOut.has(setName)) setsOut.set(setName, { meta, cards: [] });
    setsOut.get(setName).cards.push(card);
    setDoNum.set(card.num, setName);
  }

  // Artes alternativas: no set do produto em que o desenho novo saiu (`set`,
  // um setId de PRODUTOS: as folhas, a チョコ), com o nome japonês da ORIGINAL
  // (a tradução casa pelo nome, então as duas saem com o mesmo inglês). A de
  // `mesmoSet` saiu no mesmo produto da original e fica no set dela: as R/SR
  // de dois desenhos dos 巻ノ十三 a 十五 e do 十七, e os 青箔 do 十六. A ordem
  // por número põe a original primeiro.
  let altSemOriginal = 0;
  for (const a of artesAlt.cartas) {
    const original = byNum.get(a.num);
    if (!original) { altSemOriginal++; console.log(`  ⚠ arte alternativa ${a.id}: número ${a.num} não está no catálogo — fica de fora.`); continue; }
    if (a.name && a.name !== original.name) console.log(`  ⚠ arte alternativa ${a.id}: nome curado ${a.name} ≠ ${original.name} (vale o da original).`);
    if (!a.mesmoSet && a.set && !produtoDoSetId.has(a.set)) console.log(`  ⚠ arte alternativa ${a.id}: set ${a.set} não está em PRODUTOS — vai pro ${EXTRA_SET}.`);
    const alvo = a.mesmoSet ? setDoNum.get(a.num) : (produtoDoSetId.has(a.set) ? produtoDoSetId.get(a.set).name : EXTRA_SET);
    if (!setsOut.has(alvo)) setsOut.set(alvo, { meta: null, cards: [] });
    setsOut.get(alvo).cards.push({ num: a.num, name: original.name, alt: a });
  }
  console.log(`  artes alternativas: ${artesAlt.cartas.length - altSemOriginal} cartas à parte (de ${artesAlt.cartas.length} curadas).`);

  // Ordem dos sets: volumes 1..17, depois torneio, 巻ノ零, promo, extras e o resto.
  const orderedNames = [
    ...OFFICIAL_VOLUMES.map((v) => v.name).filter((n) => setsOut.has(n)),
    ...SETS_DEPOIS_DOS_VOLUMES.filter((n) => setsOut.has(n)),
    ...Array.from(setsOut.keys()).filter((n) => !OFFICIAL_VOLUMES.some((v) => v.name === n) && !SETS_DEPOIS_DOS_VOLUMES.includes(n))
  ];

  const cardsNrt = [];
  orderedNames.forEach((setName, i) => {
    const { meta, cards } = setsOut.get(setName);
    const setId = meta ? `nrt-s${String(meta.vol).padStart(2, "0")}` : (SET_ID_FIXO[setName] || `nrt-unk${i}`);
    // Data: a do volume, ou a do produto especial (só o mês); promos sem data.
    const produto = produtoDoSetId.get(setId);
    const dataDoSet = meta ? meta.date : (produto ? produto.date : "");
    if (!meta && !SET_ID_FIXO[setName]) console.log(`  ⚠ set ${setName} sem setId fixo — saiu ${setId}.`);
    const cmp = (a, b) => String(a.num).localeCompare(String(b.num), "ja", { numeric: true });
    for (const c of cards.sort(cmp)) {
      const cardId = c.alt ? c.alt.id : idDe.get(c.num);
      const curated = curatedImg(cardId);
      if (c.alt) {
        cardsNrt.push({
          id: cardId,
          name: c.name,
          set: setName,
          setId,
          number: c.num,
          setTotal: meta ? meta.total : cards.length,
          setReleaseDate: dataDoSet,
          rarity: c.alt.rarity,
          artist: "",
          language: "ja",
          image: curated || (c.alt.scan ? IMG_DB(c.alt.scan) : (c.alt.tvt ? IMG_TVT(c.alt.tvt) : "")),
          variants: ["Normal"],
          setLogo: "/assets/games/game_naruto_vintage.webp",
          vintage: true,
          vintageLine: "nrtcg"
        });
        continue;
      }
      cardsNrt.push({
        id: cardId,
        name: c.name,
        set: setName,
        setId,
        number: c.num,
        setTotal: meta ? meta.total : cards.length,
        setReleaseDate: dataDoSet,
        rarity: c.rarity || "",
        artist: "",
        language: "ja",
        image: curated || (c.code ? IMG_DB(c.code) : (c.img ? IMG_TVT(c.img) : "")),
        variants: variantesCuradas.get(c.num) || ["Normal"],
        setLogo: "/assets/games/game_naruto_vintage.webp",
        vintage: true,
        vintageLine: "nrtcg",
        // Só na carta marcada: nas outras o campo não existe (peso do catálogo).
        ...(torneiosCurados.has(c.num) ? { tournament: true } : {})
      });
    }
  });
  // Raridade carta a carta (N/R/SR/UR/Memorial) do snapshot do hinokunian
  // (scripts/naruto-raridade-hinokunian.mjs): só entra com número E nome
  // batendo. O nome aqui ainda é o japonês (a tradução roda depois, no CI).
  // A arte alternativa fica de fora: ela tem o número E o nome da original e
  // levaria a raridade da estreia (o 忍-19 do 極意忍法帖 sairia UR); a dela é a
  // do produto da reimpressão, que vem da lista curada.
  const rar = aplicaRaridade(cardsNrt.filter((c) => !artesAlt.ids.has(c.id)), await readSnapshot(SNAP_RARIDADE), { nomeDe: (c) => c.name });
  console.log(`  raridade: ${rar.aplicadas} cartas (hinokunian); ${rar.nomeDiferente} com nome diferente ficaram sem.`);
  // Os 巻ノ十六 e 十七 (2026-12-10): as 123 cartas saíam sem raridade, porque o
  // hinokunian para no 巻ノ十五 e a lista da Bandai não diz. A carta diz: são os
  // pontos depois do número. Mesma trava de número E nome, e só na carta que
  // ainda está vazia (os números não se cruzam com os do hinokunian).
  const impressa = aplicaRaridade(cardsNrt.filter((c) => !c.rarity && !artesAlt.ids.has(c.id)), await readSnapshot(SNAP_RARIDADE_IMPRESSA), { nomeDe: (c) => c.name });
  console.log(`  raridade impressa na carta: ${impressa.aplicadas} cartas (巻ノ十六/十七); ${impressa.nomeDiferente} com nome diferente ficaram sem.`);
  const withScan = cardsNrt.filter((c) => c.image.includes("tcg-db")).length;
  const withThumb = cardsNrt.filter((c) => c.image.includes("tv-tokyo")).length;
  console.log(`  build: ${cardsNrt.length} cartas em ${orderedNames.length} sets (${withScan} scans tcg-db, ${withThumb} thumbs TV Tokyo, ${cardsNrt.length - withScan - withThumb} sem imagem).`);

  // Anexa: mantém o que NÃO é desta linha — outras linhas do Naruto (Data
  // Carddass nrt-dc-*, o CCG americano nrt-ccg-) — e regrava só a linha
  // vintage (nrtcg). Antes o filtro descartava TUDO que começasse com nrt-,
  // apagando MB/DC quando o script rodava sozinho (no CI não aparecia porque
  // eles rodam depois e se re-anexam). O Miracle Battle (nrt-mb-*) saiu daqui
  // em 2026-10-01: virou o jogo mbc, e carta nrt-mb- que sobrar no catálogo do
  // Naruto é resto a limpar. O 疾風伝 カードゲーム (nrt-scg-, 2007–2008) entrou em
  // 2026-11-04. O NARUTO CARD GAME de 2027 (nrt-ncg-) saiu em 2026-11-11: virou
  // o jogo narutocg (sync-naruto.mjs, que roda antes e já o tira daqui), e
  // carta nrt-ncg- que sobrar aqui também é resto.
  const OTHER_LINES = /^nrt-(dc|nf|nx|ccg|scg)-/;
  const kept = existing.filter((c) => c && (!String(c.id).startsWith("nrt-") || OTHER_LINES.test(String(c.id))));
  const have = new Set(kept.map((c) => c.id));
  const merged = kept.concat(cardsNrt.filter((c) => !have.has(c.id)));
  const pricing = (await readGlobalVar(new URL("pricing.js", OUT), "TCG_PRICING")) || {};
  // Preço (2026-12-08): o Card Game não tem preço em API nenhuma. Carta com
  // COLETA de vendas reais (data/vintage/precos-vendas.json, feito à mão por
  // scripts/precos-vendas.mjs; a régua está em scripts/lib/precos-vendas.mjs)
  // ganha o preço de referência, o meio entre EUA e Japão, como o Hyper
  // Battle do One Piece e o Dragon Ball Carddass. Começou no 巻ノ壱 (nrt-s01).
  // Só mexe nas cartas desta linha: o que veio da coleta no build anterior
  // sai e entra de novo, e o preço das outras linhas do jogo fica como está.
  const daLinha = new Set(cardsNrt.map((c) => c.id));
  for (const id of Object.keys(pricing)) if (daLinha.has(id) && pricing[id] && pricing[id].vd) delete pricing[id];
  aplicaPrecosVendas(pricing, await lePrecosVendas(), daLinha);

  // nrt-extra: dividido nos sets de produto (PRODUTOS) em 09/12/2026; sem
  // carta, ele some do catálogo e não é rename (ver repinSetIdsRenomeados).
  await writeGameCatalog(OUT, { cards: merged, pricing, webDir: "data/naruto/", setIdsAposentados: ["nrt-extra"] });
  console.log(`Gravado em ${fileURLToPath(OUT)} — ${merged.length} cartas totais.`);
}

await run();

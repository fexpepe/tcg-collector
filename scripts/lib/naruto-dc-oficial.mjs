// Data Carddass NARUTO — as listas OFICIAIS da Bandai, preservadas no Wayback
// Machine: quais páginas ler, em que captura, e como ler cada uma. Lógica pura
// (sem rede e sem fs) pro teste travar: tests/naruto-dc-oficial.test.mjs. Quem
// baixa é o scripts/naruto-dc-oficial-wayback.mjs (à mão); quem usa o snapshot
// (data/vintage/naruto-dc-oficial.json) são os syncs da linha nrt-dc.
//
// POR QUE EXISTE (04/11/2026). A Formation e a Cross vinham só do Suruga-ya,
// que lista o que a loja tem no acervo: o catálogo tinha 91 das 344 cartas da
// Formation (o 第4章 inteiro faltava) e 243 das 344 da Cross. O Card Battle não
// tinha as promos DNP/NA e a Mission não tinha os 疾風クリアカード. Os sites
// oficiais dos quatro títulos saíram do ar, mas o Wayback guardou as listas:
//   - Formation e Cross: fudanin.com (札忍ドットコム), formation/cardlist/*.php
//     e x/cardlist/?search=true&category=…
//   - Card Battle: carddas.com/datacarddas/naruto/cardlist/index.shtml
//   - Mission: carddas.com/naruto/mission/cardlist/cardlist_cc.php
// O Card Battle e a Mission principais já batiam com a lista oficial (nome a
// nome no Card Battle; contagem por capítulo na Mission). Daqui só entra o que
// faltava neles.
//
// As capturas são FIXAS: a história acabou em 2010 e a captura escolhida é a
// mais nova com a lista completa. Trocar de captura = rodar o script de novo e
// conferir o diff do snapshot.

// `serie`: o nome que o sync da Formation/Cross dá ao set das cartas que não
// são de capítulo. É o MESMO texto que o Suruga-ya usa nos sets já publicados
// (a chave do set sai dele, ver chaveDoSet em naruto-dc-capitulos.mjs), então
// as promos e os pocket files continuam no set de hoje. As cartas de capítulo
// (NF-nnn, NX-nnn) vão pelo número, e ali a série não decide nada.
// `familia`: o que a página LISTA como carta dela. As outras linhas são
// relistagem de outra série (a clear_02 traz NF-005再録, a 4msheet traz cartas
// NM da Mission que a máquina lê) e ficam de fora.
const F = "ナルティメットフォーメーション";
const X = "ナルティメットクロス";
export const SERIE = {
  nfm: `${F} 極秘任務`,
  nfc: `${F} 疾風クリアカード2`,
  nff: `${F} 出撃！フォーマンセルシート`,
  nfpf: `ポケットファイルダス ${F}`,
  nfp: `${F} プロモーションカード`,
  nxpf: `ポケットファイルダス ${X}`,
  nxp: `${X} プロモーションカード`,
  nxmac: `${X} マクドナルド限定カード`,
  vjcf2009: `${X} Vジャンプカードフェスタ2009`
};

const FUDANIN = "http://fudanin.com:80";
const FUDANIN_WWW = "http://www.fudanin.com:80";

// Formation: uma página por capítulo, mais as séries à parte. O 第4章 é a
// captura de 03/12/2008 porque é a mais nova com status 200; as outras são de
// jan–fev/2009, depois do 7º e último capítulo (dez/2008).
export const PAGINAS_FORMATION = [
  { ts: "20090204172806", url: `${FUDANIN}/formation/cardlist/1st.php`, familia: /^NFM?-/ },
  { ts: "20090215175233", url: `${FUDANIN}/formation/cardlist/2nd.php`, familia: /^NFM?-/ },
  { ts: "20090215175136", url: `${FUDANIN}/formation/cardlist/3rd.php`, familia: /^NFM?-/ },
  { ts: "20081203134416", url: "http://www.fudanin.com/formation/cardlist/4th.php", familia: /^NFM?-/ },
  { ts: "20090125223925", url: `${FUDANIN}/formation/cardlist/5th.php`, familia: /^NFM?-/ },
  { ts: "20090210052009", url: `${FUDANIN}/formation/cardlist/6th.php`, familia: /^NFM?-/ },
  { ts: "20090122210520", url: `${FUDANIN}/formation/cardlist/7th.php`, familia: /^NFM?-/ },
  { ts: "20090201085749", url: `${FUDANIN}/formation/cardlist/clear_02.php`, familia: /^NFC-/, serie: SERIE.nfc },
  { ts: "20090215175110", url: `${FUDANIN}/formation/cardlist/4msheet.php`, familia: /^NFF-/, serie: SERIE.nff },
  { ts: "20090201063108", url: `${FUDANIN}/formation/cardlist/pocketfile.php`, familia: /^NFPF-/, serie: SERIE.nfpf },
  { ts: "20090125223957", url: `${FUDANIN}/formation/cardlist/prom.php`, familia: /^NFP-/, serie: SERIE.nfp }
];

// Cross: o buscador mostra 30 cartas por página; a 2ª é `&page=30`. As de
// 2017 são o estado final do site (69001–69007 = 第1章–第7章). A 2ª página do
// 第2章 e do 第3章 só foi capturada com o id de categoria de antes (10267 e
// 10281, 2009), que lista as mesmas cartas. A do 第4章 foi capturada em
// 20/07/2009, com o capítulo ainda saindo: faltam NX-172–177, 179 e 191. A do
// 第5章 não foi capturada — as NX-222–241 vêm do PDF de checklist (abaixo).
// Fora daqui: 69010 (カード読み替え表, cartas da Formation que a Cross lê).
export const PAGINAS_CROSS = [
  { ts: "20170326110029", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69001`, familia: /^NX-\d/ },
  { ts: "20090817231430", url: `${FUDANIN_WWW}/x/cardlist/?page=30&search=true&category=69001`, familia: /^NX-\d/ },
  { ts: "20170326110033", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69002`, familia: /^NX-\d/ },
  { ts: "20090401162507", url: `${FUDANIN_WWW}/x/cardlist/?page=30&search=true&category=10267`, familia: /^NX-\d/ },
  { ts: "20170326110038", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69003`, familia: /^NX-\d/ },
  { ts: "20090608051802", url: `${FUDANIN_WWW}/x/cardlist/?page=30&search=true&category=10281`, familia: /^NX-\d/ },
  { ts: "20170326110043", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69004`, familia: /^NX-\d/ },
  { ts: "20090720194123", url: `${FUDANIN_WWW}/x/cardlist/?page=30&search=true&category=69004`, familia: /^NX-\d/ },
  { ts: "20170326110049", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69005`, familia: /^NX-\d/ },
  { ts: "20170326110054", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69006`, familia: /^NX-\d/ },
  { ts: "20091130032835", url: `${FUDANIN_WWW}/x/cardlist/?page=30&search=true&category=69006`, familia: /^NX-\d/ },
  { ts: "20150131054047", url: "http://fudanin.com/x/cardlist/?search=true&category=69007", familia: /^NX-\d/ },
  { ts: "20100127025321", url: `${FUDANIN_WWW}/x/cardlist/?page=30&search=true&category=69007`, familia: /^NX-\d/ },
  { ts: "20091112142532", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69011`, familia: /^NXpf-/, serie: SERIE.nxpf },
  { ts: "20170326110240", url: `${FUDANIN_WWW}/x/cardlist/?search=true&category=69901`, familia: /^(NXP-|NX-MAC|VJCF-)/ }
];

// Na página de promos da Cross (69901) a série sai do número.
export function serieDaPromoCross(num) {
  if (/^NX-MAC/.test(num)) return SERIE.nxmac;
  if (/^VJCF-2009$/.test(num)) return SERIE.vjcf2009;
  return SERIE.nxp;
}

// As NX-222–241 (2ª página do 第5章, que o Wayback não guardou), lidas no PDF
// de checklist oficial (x/pdf/cardchecklist_nx_5th.pdf, captura
// 20091122210417). O PDF é uma imagem A4 de 300 dpi sem texto: número, nome e
// estrelas foram lidos na imagem, carta a carta. Estrelas: ★ = R, ★★ = SR,
// ★★★ = NR (a legenda do próprio PDF); sem estrela = N.
export const CROSS_DO_PDF_5 = {
  fonte: { ts: "20091122210417", url: "http://www.fudanin.com:80/x/pdf/cardchecklist_nx_5th.pdf" },
  cartas: [
    ["NX-222", "みたらしアンコ", "N"],
    ["NX-223", "木ノ葉丸軍団（第一部）", "N"],
    ["NX-224", "我愛羅", "N"],
    ["NX-225", "我愛羅", "R"],
    ["NX-226", "うちはイタチ", "N"],
    ["NX-227", "うちはイタチ", "SR"],
    ["NX-228", "干柿鬼鮫", "SR"],
    ["NX-229", "デイダラ", "N"],
    ["NX-230", "デイダラ", "SR"],
    ["NX-231", "サソリ（人傀儡）", "SR"],
    ["NX-232", "トビ（暁服）", "SR"],
    ["NX-233", "飛段（儀式モード）", "R"],
    ["NX-234", "角都（最終形態）", "R"],
    ["NX-235", "大蛇丸", "N"],
    ["NX-236", "大蛇丸", "R"],
    ["NX-237", "君麻呂", "N"],
    ["NX-238", "鬼童丸", "N"],
    ["NX-239", "左近", "N"],
    ["NX-240", "重吾（状態１）", "SR"],
    ["NX-241", "地陸", "N"]
  ]
};

// Card Battle: a lista da captura de 30/07/2009 já é a final (o 第８弾 foi o
// último, dez/2006). Daqui só saem as promos (âncora "p"): as DN já vêm do
// noihjp e batem nome a nome.
export const PAGINA_CARD_BATTLE = { ts: "20090730032032", url: "http://www.carddas.com/datacarddas/naruto/cardlist/index.shtml" };

// Card Battle, o volume INTEIRO (01/12/2026). A mesma lista tem uma seção por
// 弾 com TODAS as cartas que a máquina dava nele, e não só as que estrearam:
// o 第３弾 são 41 linhas, e o catálogo publicava as 17 estreias (DN-066–082).
// As outras 24 são cartas antigas que voltaram MUDADAS, e a coluna 収録 diz o
// quê: "新イラスト" (desenho novo, 10), "背景変更再録" (fundo novo, 8),
// "箔押し柄変更再録" (estampa do foil, 4) e "ホロ柄変更再録" (padrão do holo,
// 2). Cada linha traz ainda a técnica, o poder dela, o parceiro, o elemento e
// a habilidade com a descrição; o snapshot guarda tudo como a página escreve.
//
// `codigo` é o da página da carta (carddata/<codigo>.html, com a imagem em
// card/<codigo>.gif): DN-066T numa estreia, DN-001T3 na DN-001 que voltou no
// 第３弾. É também o código com que o Suruga-ya anuncia a carta ("DN-025T2[N]：
// 大蛇丸"). Quem decide o que vira carta é o montaVolume, na lib do Data
// Carddass.
//
// `titulo`: a seção é achada pelo título, não pela âncora — a página repete
// a âncora "7" (o 第８弾 e o 第７弾 abrem com ela). `seq` é o do set
// (nrt-dc-s<seq>, o mesmo do PAGES na lib do Data Carddass).
//
// Desde 01/12/2026 são as dez seções: o 第３弾 entrou primeiro (o pedido do
// Fernando) e os outros no mesmo dia ("Sim, importar"). Fora o 第３弾:
//   - 第２弾: 10 de desenho novo (T2); as 16 "再録" simples usam a página da
//     original e não são carta nova.
//   - 第４弾 (T4, 16), 第５弾 (T5, 14), 第６弾 (T6, 12), 第７弾 (T7, 4): desenho,
//     fundo, estampa ou cor do foil e padrão do holo, como a 収録 de cada uma
//     diz.
//   - 第８弾 (T8, 10): a lista só diz "再録", mas a imagem é outra (o fundo
//     do ナルティメットSP！).
//   - As duas folhas combo (スペシャルコンボシート, TJ/TK, 45; e a ２, TC2/TCb,
//     40 fora as 5 que estrearam nela): 15 folhas de 3 cartas cada. A 収録 só
//     diz em qual folha a carta vem, mas a imagem é outra: fundo próprio e os
//     marcadores de combo coloridos. A mesma carta pode vir em duas folhas,
//     com códigos diferentes (DN-002TJ e DN-002TK, DN-025TC2 e DN-025TCb).
//
// `raridade`: de onde sai a raridade da carta NAQUELE volume (o script junta
// pelo número). A lista oficial não dá, e a carta que volta nem sempre é
// anunciada com a da estreia.
//   - URL: a página do hinokunian que lista o volume inteiro (só tem do
//     第一弾 ao 第四弾). Nas 173 linhas das quatro páginas, 168 batem com o
//     que o catálogo já tinha por outras fontes; as 5 que não batem estão no
//     RARIDADE_CORRIGIDA.
//   - "nao-yoshi": o post de códigos de barras do Card Battle (NAO_YOSHI no
//     naruto-dc-raridade.mjs), que no bloco "SP弾" lista o 第８弾 com duas das
//     que voltam (DN-051 e DN-155).
//   - sem `raridade`: nenhuma fonte achada lista o volume com as versões
//     (第５弾 ao 第７弾 e as folhas combo; as duas páginas da busca do Rakuten
//     que responderam em 01/12/2026 só tinham anúncio da impressão de
//     estreia). A carta fica sem raridade, como toda carta sem fonte.
const HINOKUNIAN = "http://hinokunian.konohashigure.com/";
export const VOLUMES_CARD_BATTLE = [
  { seq: 1, titulo: "第１弾", raridade: `${HINOKUNIAN}cardbattle1.html` },
  { seq: 2, titulo: "第２弾", raridade: `${HINOKUNIAN}cardbattle2.html` },
  { seq: 3, titulo: "第３弾", raridade: `${HINOKUNIAN}cardbattle3.html` },
  { seq: 4, titulo: "スペシャルコンボシート" },
  { seq: 5, titulo: "第４弾", raridade: `${HINOKUNIAN}cardbattle4.html` },
  { seq: 6, titulo: "第５弾" },
  { seq: 7, titulo: "スペシャルコンボシート２" },
  { seq: 8, titulo: "第６弾" },
  { seq: 9, titulo: "第７弾" },
  { seq: 10, titulo: "第８弾 ナルティメットSP！", raridade: "nao-yoshi" }
];

// Raridade que a página do hinokunian erra, por seq do volume ("" = a carta
// fica sem). As quatro primeiras já estavam explicadas no
// naruto-raridade-ameblo.mjs, que resolve as mesmas cartas na estreia:
//   - 第一弾: troca o par de 大蛇丸 (a DN-025, do golpe de 3000, é a normal; a
//     DN-026, de 3200, a rara).
//   - 第二弾: a DN-053 vem R e é SR — o quadro que abre a página diz SR 6 e
//     R 12, e as linhas dão 5 e 13.
//   - 第三弾: as linhas dão R 11 e N 23 e o quadro, R 12 e N 22. A que falta
//     é a mesma DN-026, que volta ali com a estampa de foil mudada, como as
//     outras três raras (DN-047, 054 e 055).
//   - 第四弾: a DN-067 うちはイタチ vem normal, e a lista oficial diz que ela
//     volta com o PADRÃO DO HOLO mudado ("ホロ柄変更"), como a DN-066 (UR na
//     mesma página). Carta de holo não é normal, mas com ela UR o volume
//     teria 3, e o quadro da página diz 2. Sem como desempatar, fica sem.
export const RARIDADE_CORRIGIDA = {
  1: { "DN-025": "N", "DN-026": "R" },
  2: { "DN-053": "SR" },
  3: { "DN-026": "R" },
  5: { "DN-067": "" }
};

// Mission: a lista dos 疾風クリアカード (máquina de venda). As NM-xxx que a
// página relista ficam de fora: já estão nos capítulos.
export const PAGINA_CLEAR_MISSION = { ts: "20070830080234", url: "http://www.carddas.com:80/naruto/mission/cardlist/cardlist_cc.php" };

// Mission inteira, com os dados de jogo (auditoria de 02/12/2026). O nome das
// NM-xxx vinha só do noihjp, que em 6 das 40 cartas com o segundo código de
// barras (a "Ｗ", o verso que só vale como suporte, às vezes com outro
// personagem) junta o personagem dela ao nome: "日向ネジ　【テンテン】". A
// Bandai chama a carta só pelo personagem principal, e a Ｗ é a mesma carta
// física, não outra impressão. Daqui sai o nome oficial das NM (o sync usa) e
// o resto da linha fica registrado: nível e nome da missão, 収録 (o capítulo
// ou, nas promos, como se ganhava), 奥義 e o ataque dele, 口寄せ, 分類,
// 特殊効果 e o mesmo da Ｗ. Captura de 07/07/2011 de cada página, a mais nova
// com a lista inteira (a série acabou em 2008). `seq` é o set do catálogo
// (nrt-dc-s11 … s18); `familia`, o que a página lista como carta dela — a
// cardlist_cc relista 16 NM dos capítulos, que já estão neles.
const MISSAO = "http://www.carddas.com/naruto/mission/cardlist";
export const PAGINAS_MISSION = [
  { ts: "20110707174702", url: `${MISSAO}/cardlist.shtml`, seq: 11, familia: /^NM-/ },
  { ts: "20110707174842", url: `${MISSAO}/cardlist2.shtml`, seq: 12, familia: /^NM-/ },
  { ts: "20110707173838", url: `${MISSAO}/cardlist3.shtml`, seq: 13, familia: /^NM-/ },
  { ts: "20110707173453", url: `${MISSAO}/cardlist4.php`, seq: 14, familia: /^NM-/ },
  { ts: "20110707173825", url: `${MISSAO}/tokunin.php`, seq: 15, familia: /^NM-/ },
  { ts: "20110707175237", url: `${MISSAO}/promocard.shtml`, seq: 16, familia: /^(DMP|CAN)-/ },
  { ts: "20110707173749", url: `${MISSAO}/cardlist_cc.php`, seq: 18, familia: /^NC-/ }
];

const texto = (s) => String(s || "")
  .replace(/<br\s*\/?>/gi, "")
  .replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&quot;/g, "\"")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/\s+/g, " ")
  .trim();

// Nome da carta como o catálogo escreve: a Formation e o Suruga-ya põem o
// parêntese e o dígito em meia largura ("奈良シカマル(疾風伝)", "重吾(状態1)") e
// a Cross em largura cheia ("重吾（状態１）"). Só isso vira meia largura — o
// resto do texto (！, ・, aspas) fica como a fonte escreveu.
export const nomeDaCarta = (s) => texto(s)
  .replace(/[（）Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .replace(/　/g, " ");

// "NFP-002(DMP-019)" -> { num: "NFP-002", alias: "DMP-019" }; "NF-005再録" e
// "NF-011【再録】" (relistagem) -> null.
export function numeroDaCelula(bruto) {
  const t = texto(bruto).normalize("NFKC").replace(/\s+/g, "");
  if (/再録/.test(t)) return null;
  const m = /^([A-Za-z]+-[A-Za-z]*\d*[A-Za-z]*\d*)(?:\(([A-Z]+-\d+)\))?$/.exec(t);
  if (!m || !/\d|SP/.test(m[1])) return null;
  return { num: m[1], alias: m[2] || "" };
}

// Página de lista da Formation: cada carta abre com a célula do número
// (class "cardNum"), depois o nome, o nível, o 任務名 (colspan="2") e o 収録.
// O nome quase sempre é um link pro popup, mas não sempre (a NF-139 デイダラ
// vem em texto puro): vale o texto da célula. As linhas "wbarcode" que vêm
// depois são o verso da carta (a barcode da Ｗ), não carta nova. Devolve
// { num, alias, name, missao } na ordem da página.
export function parseFormation(html) {
  const out = [];
  const partes = String(html || "").split(/<td[^>]*class="cardNum[^"]*"[^>]*>/i).slice(1);
  for (const parte of partes) {
    const fim = parte.indexOf("</td>");
    const n = numeroDaCelula(parte.slice(0, fim));
    if (!n) continue;
    const resto = parte.slice(fim + 5);
    const name = nomeDaCarta((/<td[^>]*>([\s\S]*?)<\/td>/i.exec(resto) || [])[1]);
    const missao = nomeDaCarta((/<td[^>]*colspan="2"[^>]*>([\s\S]*?)<\/td>/i.exec(resto) || [])[1]);
    if (name) out.push({ ...n, name, missao });
  }
  return out;
}

// Página do buscador da Cross: o número fica na célula class "card_num" (2017)
// ou "card_name_num_xx" (2009) com rowspan, e o nome é o link da célula
// seguinte.
export function parseCross(html) {
  const out = [];
  const re = /<td[^>]*rowspan="\d+"[^>]*class="(?:card_num[^"]*|card_name_num_\w+)"[^>]*>([^<]*)<\/td>\s*<td[^>]*>\s*<a\b[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || "")))) {
    const n = numeroDaCelula(m[1]);
    const name = nomeDaCarta(m[2]);
    if (n && name) out.push({ ...n, name });
  }
  return out;
}

// Linhas do formato antigo da carddas.com (Card Battle e Mission): o número
// fica numa célula class "s_font_wb" e o nome é o primeiro link depois dela.
function linhasSFontWb(html) {
  return String(html || "").split(/<td[^>]*class="s_font_wb"[^>]*>/i).slice(1).map((parte) => {
    const n = numeroDaCelula(parte.slice(0, parte.indexOf("</td>")));
    return n ? { ...n, parte } : null;
  }).filter(Boolean);
}

// Promos do Card Battle: a seção da âncora "p" da lista (DNP-001–030, DNP-030S,
// DNP-030J e NA-001–004). `origem` é a 7ª célula, o "como se ganhava".
export function parsePromosCardBattle(html) {
  const h = String(html || "");
  const i = h.search(/<a name="p"/i);
  if (i < 0) return [];
  return linhasSFontWb(h.slice(i)).map(({ num, parte }) => {
    const celulas = [...parte.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => texto(m[1]));
    const name = nomeDaCarta((/<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(parte) || [])[1]);
    return { num, name, origem: celulas[5] || "" };
  }).filter((c) => /^(DNP|NA)-/.test(c.num) && c.name);
}

// Um volume do Card Battle: a seção cujo título (a faixa "● 第３弾") é o
// pedido, do começo dela até a âncora seguinte. Cada carta ocupa duas linhas
// da tabela: número, nome (o link abre a página da carta, de onde sai o
// `codigo`), técnica, poder, parceiro, elemento e 収録; embaixo, a habilidade
// e a descrição dela ("-" e "特殊効果なし" = sem habilidade, ficam vazias).
export function parseVolumeCardBattle(html, titulo) {
  const h = String(html || "");
  const cortes = [...h.matchAll(/<a name="[^"]*"/gi)].map((m) => m.index);
  for (let i = 0; i < cortes.length; i++) {
    const secao = h.slice(cortes[i], i + 1 < cortes.length ? cortes[i + 1] : h.length);
    const faixa = texto((/<td[^>]*class="m_font_wb"[^>]*>([\s\S]*?)<\/td>/i.exec(secao) || [])[1]);
    if (faixa.replace(/^●\s*/, "") !== titulo) continue;
    return linhasSFontWb(secao).map(({ num, parte }) => {
      const codigo = (/carddata\/+([A-Za-z0-9-]+)\.html/i.exec(parte) || [])[1] || "";
      const c = [...parte.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].slice(0, 8).map((m) => texto(m[1]));
      const semHabilidade = c[6] === "-" || !c[6];
      return {
        num,
        codigo,
        name: nomeDaCarta(c[0]),
        tecnica: c[1] || "",
        poder: Number(c[2]) || 0,
        parceiro: c[3] || "",
        elemento: c[4] || "",
        nota: (c[5] || "").replace(/\s+/g, ""),
        habilidade: semHabilidade ? "" : c[6],
        descricao: semHabilidade ? "" : c[7] || ""
      };
    }).filter((c) => /^DN-\d{3}$/.test(c.num) && c.codigo && c.name);
  }
  return [];
}

// 疾風クリアカード da Mission: NC-001–032. `missao` é o 任務名 (colspan="2").
export function parseClearMission(html) {
  return linhasSFontWb(html).map(({ num, parte }) => ({
    num,
    name: nomeDaCarta((/<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(parte) || [])[1]),
    missao: nomeDaCarta((/<td[^>]*colspan="2"[^>]*>([\s\S]*?)<\/td>/i.exec(parte) || [])[1])
  })).filter((c) => /^NC-\d{3}$/.test(c.num) && c.name);
}

// Uma página da lista da Mission (layout de 2011, igual nas sete): cada carta
// abre com a célula do número (class "s_font_wb", rowspan 3, ou 5 quando tem
// a Ｗ). Depois, na ordem: nome, 任務Lv, 任務名, 収録; 奥義名, 奥義攻撃力,
// 口寄せ, 分類; 特殊効果名 e o texto dele; e, com a Ｗ, as mesmas sete da Ｗ.
// O cabeçalho da tabela também tem "カードNo." nessa célula, mas sem número:
// numeroDaCelula descarta. Carta só de suporte (NC-025–032) vem sem nível e
// sem missão.
const SEM_VALOR = new Set(["", "-", "－"]);
const valor = (s) => (SEM_VALOR.has(s) ? "" : s);
export function parseMission(html) {
  const h = String(html || "");
  const cabecas = [...h.matchAll(/<td\b([^>]*)class="s_font_wb"([^>]*)>([\s\S]*?)<\/td>/gi)];
  return cabecas.map((m, i) => {
    const n = numeroDaCelula(m[3]);
    if (!n) return null;
    const rowspan = Number((/rowspan="(\d)"/i.exec(m[1] + m[2]) || [])[1]) || 0;
    const fim = i + 1 < cabecas.length ? cabecas[i + 1].index : h.length;
    // A carta são as linhas do rowspan dela: 10 células, 17 com a Ｗ. O resto
    // do trecho (depois da última carta da tabela) é rodapé da página.
    const c = [...h.slice(m.index + m[0].length, fim).matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .slice(0, rowspan === 5 ? 17 : 10)
      .map((x) => texto(x[1]));
    const num = n.num;
    const carta = {
      num,
      name: nomeDaCarta(c[0]),
      nivel: valor(c[1]).replace(/^Lv/i, ""),
      missao: nomeDaCarta(valor(c[2])),
      recolhido: valor(c[3]),
      ougi: valor(c[4]),
      poder: Number(c[5]) || 0,
      kuchiyose: valor(c[6]),
      classe: nomeDaCarta(valor(c[7])),
      efeito: valor(c[8]),
      efeitoTexto: valor(c[9])
    };
    if (rowspan === 5 && c.length === 17) {
      carta.verso = {
        name: nomeDaCarta(c[10]),
        ougi: valor(c[11]),
        poder: Number(c[12]) || 0,
        kuchiyose: valor(c[13]),
        classe: nomeDaCarta(valor(c[14])),
        efeito: valor(c[15]),
        efeitoTexto: valor(c[16])
      };
    }
    return carta;
  }).filter((c) => c && c.name);
}

// As sete páginas numa lista só, na ordem delas, cada carta com o `seq` do set
// e a captura de onde saiu. Número repetido: vale a primeira página.
export function montaMission(paginas) {
  const out = [];
  const vistos = new Set();
  for (const p of PAGINAS_MISSION) {
    for (const c of parseMission(paginas.get(p.url))) {
      if (!p.familia.test(c.num) || vistos.has(c.num)) continue;
      vistos.add(c.num);
      out.push({ seq: p.seq, ...c, captura: p.ts });
    }
  }
  return out;
}

// Junta as páginas lidas num snapshot. `paginas`: Map(url -> html). Primeira
// ocorrência de cada número vence (a página do capítulo vem antes das séries).
// `raridades`: a dos volumes do Card Battle, ver montaVolumesCardBattle.
export function montaSnapshot(paginas, raridades = {}) {
  const ler = (p) => paginas.get(p.url) || "";
  const formation = [];
  const vistosF = new Set();
  for (const p of PAGINAS_FORMATION) {
    for (const c of parseFormation(ler(p))) {
      if (!p.familia.test(c.num) || vistosF.has(c.num)) continue;
      vistosF.add(c.num);
      // As シークレットミッションカード vêm nas páginas dos capítulos com o nome
      // genérico ("シークレットミッションカード004"); o nome dela é o da missão.
      const nfm = /^NFM-/.test(c.num);
      formation.push({
        num: c.num,
        name: nfm && c.missao ? c.missao : c.name,
        serie: nfm ? SERIE.nfm : p.serie || "",
        ...(c.alias ? { alias: c.alias } : {}),
        captura: p.ts
      });
    }
  }
  const cross = [];
  const vistosX = new Set();
  for (const p of PAGINAS_CROSS) {
    for (const c of parseCross(ler(p))) {
      if (!p.familia.test(c.num) || vistosX.has(c.num)) continue;
      vistosX.add(c.num);
      const promo = /category=69901/.test(p.url);
      cross.push({ num: c.num, name: c.name, serie: promo ? serieDaPromoCross(c.num) : p.serie || "", captura: p.ts });
    }
  }
  for (const [num, nome, rarity] of CROSS_DO_PDF_5.cartas) {
    if (vistosX.has(num)) continue;
    vistosX.add(num);
    cross.push({ num, name: nomeDaCarta(nome), serie: "", rarity, captura: CROSS_DO_PDF_5.fonte.ts });
  }
  const ordem = (a, b) => a.num.localeCompare(b.num, "en", { numeric: true });
  return {
    formation: formation.sort(ordem),
    cross: cross.sort(ordem),
    cardBattlePromos: parsePromosCardBattle(paginas.get(PAGINA_CARD_BATTLE.url)),
    cardBattleVolumes: montaVolumesCardBattle(paginas.get(PAGINA_CARD_BATTLE.url), raridades),
    missionClear: parseClearMission(paginas.get(PAGINA_CLEAR_MISSION.url)),
    mission: montaMission(paginas)
  };
}

// A raridade do 第８弾 no post do nao-yoshi. `linhas` é o que o parseNaoYoshi
// devolve ([código, レア, nome]): o post lista primeiro DN-108T–209T e depois
// o bloco "SP弾", que RECOMEÇA num número menor — as cartas que voltam nele
// (DN-051T, DN-155T) e as estreias DN-210T–249T. Devolve número -> sigla só
// desse bloco. O "白" colado no código é o verso branco da mesma carta e não
// conta. Vocabulário do post: 爆 = UR, 激 = SR, R, N.
export function raridadeDoOitavo(linhas) {
  const sigla = { "爆": "UR", "激": "SR", R: "R", N: "N" };
  const out = new Map();
  let anterior = 0;
  let noBloco = false;
  for (const [bruto, rar] of linhas || []) {
    const m = /^DN-(\d{3})T$/.exec(bruto);
    if (!m) continue;
    const n = Number(m[1]);
    if (n < anterior) noBloco = true;
    anterior = n;
    if (noBloco && sigla[rar]) out.set(`DN-${m[1]}`, sigla[rar]);
  }
  return out;
}

// Os volumes do VOLUMES_CARD_BATTLE numa lista só, cada carta com o `seq` do
// set dela, na ordem da página. `raridades` (seq -> Map número -> sigla) vem
// do script, que lê a página do hinokunian; a correção conhecida vence.
export function montaVolumesCardBattle(html, raridades = {}) {
  const out = [];
  for (const v of VOLUMES_CARD_BATTLE) {
    const doVolume = raridades[v.seq] || new Map();
    const corrigida = RARIDADE_CORRIGIDA[v.seq] || {};
    for (const c of parseVolumeCardBattle(html, v.titulo)) {
      const rarity = Object.hasOwn(corrigida, c.num) ? corrigida[c.num] : doVolume.get(c.num) || "";
      out.push({ seq: v.seq, ...c, ...(rarity ? { rarity } : {}) });
    }
  }
  return out;
}

// Testes das fontes do NARUTO カードゲーム (Bandai 2002–2006), sem rede: os
// formatos da página da TV Tokyo que o leitor perdia até 2026-11-04 (a Itachi
// 忍-203 era um deles), o leitor da lista oficial da Bandai e o que o catálogo
// versionado tem de garantir depois de juntar as quatro fontes.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { parseTvtCards, parseBandaiCardlist, normNumBandai, indiceDeCuradas, lerArtesAlternativas } from "../scripts/lib/naruto-vintage-fontes.mjs";

// Trechos de verdade das páginas da TV Tokyo (card_04, 08, 09 e 13), só sem
// os <table> de volta.
const bloco = (img, num, nome) => `<td width="144"><br>
  <img src="cardimg/${img}" width="80" height="114"> <br>
  <table width="90%" border="0" cellspacing="0" cellpadding="0">
    <tr><td align="center" class="size1115">${num}</td></tr>
    <tr><td align="center" class="size1115" nowrap>${nome}</td></tr>
  </table></td>`;

test("TV Tokyo: o caso comum sai com o mesmo nome de antes, sem nomeSolto", () => {
  const html = bloco("n201.jpg", '<font color="#FFCC66">忍-201</font>', '<font color="#666666">綱手姫</font>');
  assert.deepEqual(parseTvtCards(html), [{ num: "忍-201", name: "綱手姫", img: "n201.jpg" }]);
});

test("TV Tokyo: prefixo em tag própria (a Itachi 忍-203 do vol. 9)", () => {
  const html = bloco("n203.jpg", '<font color="#FFCC66"><font color="#FFCC66">忍</font>-203</font>', '<font color="#666666">うちはイタチ</font>');
  assert.deepEqual(parseTvtCards(html), [{ num: "忍-203", name: "うちはイタチ", img: "n203.jpg", nomeSolto: true }]);
});

test("TV Tokyo: nome em duas linhas, <font> com atributo e nome sem <font>", () => {
  const html = [
    bloco("n172.jpg", '<font color="#FFCC66"><font color="#FFCC66">忍</font>-172</font>', '<font color="#666666">はたけカカシ ＆<br>\n      マイト・ガイ</font>'),
    bloco("n071.jpg", '<font color="#FFCC66">忍-71</font>', '<font color="#666666" class="size1115">奈良シカマル \n </font>'),
    bloco("n190.jpg", '<font color="#FFCC66">忍-190</font>', "聖シモン")
  ].join("\n");
  const cards = parseTvtCards(html);
  assert.deepEqual(cards.map((c) => [c.num, c.name, c.img, !!c.nomeSolto]), [
    ["忍-172", "はたけカカシ ＆マイト・ガイ", "n172.jpg", true],
    ["忍-71", "奈良シカマル", "n071.jpg", true],
    ["忍-190", "聖シモン", "n190.jpg", true]
  ]);
});

test("TV Tokyo: carta sem miniatura não herda a da vizinha lida", () => {
  // Antes o 術-192 (sem miniatura) ficava com a n223.jpg: o leitor não via o
  // 忍-223 (prefixo embrulhado) e a imagem dele caía no trecho do 術-192.
  const html = bloco("n223.jpg", '<font color="#FFCC66"><font color="#FFCC66">忍</font>-223</font>', '<font color="#666666">綱手姫＆シズネ</font>')
    + '<td><table><tr><td class="size1115"><font color="#FFCC66">術-192</font></td></tr><tr><td><font color="#666666">デコピン</font></td></tr></table></td>';
  const cards = parseTvtCards(html);
  assert.equal(cards.find((c) => c.num === "術-192").img, "");
  assert.equal(cards.find((c) => c.num === "忍-223").img, "n223.jpg");
});

test("TV Tokyo: prefixos por extenso viram os curtos do jogo", () => {
  const html = bloco("s235.jpg", '<font color="#FFCC66">作戦-235</font>', '<font color="#666666">最適な<br>\n フォーメーション</font>')
    + bloco("ir030.jpg", '<font color="#FFCC66">依頼人-30</font>', '<font color="#666666">ツナミ</font>');
  assert.deepEqual(parseTvtCards(html).map((c) => [c.num, c.name]), [["作-235", "最適なフォーメーション"], ["依-30", "ツナミ"]]);
});

// Linha de verdade da lista oficial (carddas.com/naruto/cardlist/9th.shtml).
const linhaBandai = (num, nome, onde) => `<tr>
<td rowspan="2" align="center" nowrap bgcolor="#FFEEFF" class="s_font">${num}</td>
<td align="left" bgcolor="#FFFFFF" class="m_font_b" nowrap><a href="javascript:;" onClick="MM_openBrWindow('http://www.carddas.com/cgi-bin/naruto/view_naruto.cgi?/shinobi-203_9.gif','rangers','scrollbars=yes,width=300,height=390')"><font color="#990000">${nome}</font></a></td>
<td align="center" bgcolor="#FFFFFF" class="s_font" nowrap>${onde}</td>
</tr>
<tr>
<td align="left" bgcolor="#FFFFFF" class="s_font" colspan="2">≪真の写輪眼継承者≫ 【これ】は、「写輪眼」を持つ敵忍者がいない場合、激突判定ではダメージを受けない。</td>
</tr>`;

test("Bandai: número, nome e produto de cada linha; o cabeçalho e o texto ficam de fora", () => {
  const html = `<tr><td rowspan="2" align="center" nowrap bgcolor="#990000" class="s_font_wb">No.</td>
    <td align="left" nowrap bgcolor="#990000" class="s_font_wb">カード名</td>
    <td align="center" nowrap bgcolor="#990000" class="s_font_wb">収録</td></tr>`
    + linhaBandai("忍-203", "うちはイタチ", "巻ノ九")
    + linhaBandai("PR-忍-4", "うずまきナルト", "オフィシャルイベント<BR>店舗イベント");
  assert.deepEqual(parseBandaiCardlist(html), [
    { num: "忍-203", name: "うちはイタチ", where: "巻ノ九" },
    { num: "PR忍-4", name: "うずまきナルト", where: "オフィシャルイベント / 店舗イベント" }
  ]);
});

test("Bandai: a numeração das promos vira a grafia do catálogo", () => {
  assert.equal(normNumBandai("PR-忍-3"), "PR忍-3");
  assert.equal(normNumBandai("PR忍-8"), "PR忍-8");
  assert.equal(normNumBandai("PR作15"), "PR作-15");
  assert.equal(normNumBandai("PR騎-1"), "PR騎士-1");
  assert.equal(normNumBandai("忍-1（PS）"), "忍-1(PS)");
  assert.equal(normNumBandai("COIN-8"), "COIN-8");
});

// ── Imagem curada com versão ─────────────────────────────────────────────────
test("imagem curada: a arte trocada entra como -v2 e vence o arquivo sem versão", () => {
  const idx = indiceDeCuradas([
    "README.md", "nrt-N-002.webp",
    "nrt-PRN-001R.webp", "nrt-PRN-001R-v2.webp",          // as duas no disco: vale a v2
    "nrt-PRN-007-v3.webp", "nrt-PRN-007-v2.webp",          // a mais alta, em qualquer ordem
    "nrt-PRN-018.png", "nrt-PRN-018.jpg", "nrt-PRN-018.webp", // mesma versão: webp > jpg > png
    "nrt-COIN-008-v10.jpg", "nrt-COIN-008-v9.webp",        // versão é número, não texto
    "nrt-nin-365-v1.webp", "nrt-nin-367.gif"               // -v1 não é versão; .gif não é imagem curada
  ]);
  assert.equal(idx.get("nrt-N-002"), "nrt-N-002.webp");
  assert.equal(idx.get("nrt-PRN-001R"), "nrt-PRN-001R-v2.webp");
  assert.equal(idx.get("nrt-PRN-007"), "nrt-PRN-007-v3.webp");
  assert.equal(idx.get("nrt-PRN-018"), "nrt-PRN-018.webp");
  assert.equal(idx.get("nrt-COIN-008"), "nrt-COIN-008-v10.jpg");
  assert.equal(idx.get("nrt-nin-365"), undefined);
  assert.equal(idx.get("nrt-nin-365-v1"), "nrt-nin-365-v1.webp");
  assert.equal(idx.get("nrt-nin-367"), undefined);
  assert.equal(idx.get("README"), undefined);
});

// ── Arte alternativa (lista curada) ──────────────────────────────────────────
test("arte alternativa: a lista curada vira cartas, scans e ids; linha sem número ou id, ou id repetido, fica de fora", () => {
  const { cartas, ids, scans } = lerArtesAlternativas({ cards: [
    { num: "忍-1", name: "うずまきナルト", id: "nrt-N-001-alt", scan: "N-001_2", rarity: "N", produto: "雪姫忍法帖", set: " nrt-sp-yuki " },
    { num: "忍-19", name: "うずまきナルト", id: "nrt-nin-19-alt", scan: "", rarity: "N", mesmoSet: "sim" }, // só true vale
    { num: "作-270", id: "nrt-saku-270-alt", rarity: "SR", mesmoSet: true, tvt: "s270b.jpg" },
    { num: "術-259", id: "nrt-J-259-alt", tvt: "../x.jpg", mesmoSet: true },  // tvt fora do formato: vazio
    { num: "忍-20", id: "nrt-nin-19-alt", scan: "X-1" },   // id repetido: vale a 1ª
    { num: "", id: "nrt-x-alt" },                         // sem número
    { num: "忍-4", scan: "N-004_2" }                     // sem id
  ] });
  assert.deepEqual(cartas, [
    { num: "忍-1", id: "nrt-N-001-alt", name: "うずまきナルト", scan: "N-001_2", tvt: "", rarity: "N", mesmoSet: false, set: "nrt-sp-yuki" },
    { num: "忍-19", id: "nrt-nin-19-alt", name: "うずまきナルト", scan: "", tvt: "", rarity: "N", mesmoSet: false, set: "" },
    { num: "作-270", id: "nrt-saku-270-alt", name: "", scan: "", tvt: "s270b.jpg", rarity: "SR", mesmoSet: true, set: "" },
    { num: "術-259", id: "nrt-J-259-alt", name: "", scan: "", tvt: "", rarity: "", mesmoSet: true, set: "" }
  ]);
  assert.deepEqual([...ids], ["nrt-N-001-alt", "nrt-nin-19-alt", "nrt-saku-270-alt", "nrt-J-259-alt"]);
  assert.deepEqual([...scans], ["N-001_2"]);
  assert.deepEqual(lerArtesAlternativas(null).cartas, []);
});

// ── O catálogo versionado ────────────────────────────────────────────────────
const lerCatalogo = () => {
  const s = readFileSync(new URL("../data/naruto/cards.js", import.meta.url), "utf8");
  return JSON.parse(s.slice(s.indexOf("["), s.lastIndexOf("]") + 1));
};
const cards = lerCatalogo();
const vintage = cards.filter((c) => c.vintageLine === "nrtcg");
const artesAlt = lerArtesAlternativas(JSON.parse(readFileSync(new URL("../data/vintage/naruto-arte-alternativa.json", import.meta.url), "utf8")));
// Número -> carta ORIGINAL: a arte alternativa tem o mesmo número impresso.
const porNumero = new Map(vintage.filter((c) => !artesAlt.ids.has(c.id)).map((c) => [c.number, c]));
const oficial = JSON.parse(readFileSync(new URL("../data/vintage/naruto-bandai-oficial.json", import.meta.url), "utf8"));

test("catálogo: todo número da lista oficial da Bandai está no catálogo", () => {
  const faltam = [...new Set(oficial.pages.flatMap((p) => p.cards.map((c) => c.num)))].filter((n) => !porNumero.has(n));
  assert.deepEqual(faltam, []);
});

test("catálogo: as seis Itachi do jogo (eram 2 até 2026-11-04)", () => {
  // O certificado de torneio de 2006 (TR-2006-A, イタチ＆鬼鮫) é troféu, não
  // carta de jogo: fica de fora da conta.
  const itachi = vintage.filter((c) => /イタチ/.test(c.nameJp || "") && !/カマイタチ/.test(c.nameJp) && !c.number.startsWith("TR-"))
    .map((c) => c.number).sort();
  assert.deepEqual(itachi, ["COIN-8", "忍-203", "忍-259", "忍-263", "忍-365", "忍-367"].sort());
  assert.equal(porNumero.get("忍-203").setId, "nrt-s09");
  assert.equal(porNumero.get("忍-365").setId, "nrt-s15");
});

test("catálogo: ids únicos e todo nome em inglês (o original fica no nameJp)", () => {
  const ids = new Set();
  for (const c of cards) { assert.ok(!ids.has(c.id), `id repetido: ${c.id}`); ids.add(c.id); }
  const semTraducao = vintage.filter((c) => /[぀-ヿ一-鿿]/.test(c.name)).map((c) => `${c.number} ${c.name}`);
  assert.deepEqual(semTraducao, []);
});

test("catálogo: o 術-290 tem o nome impresso na carta (百烈掌), não o da lista da Bandai (百列掌)", () => {
  const c = porNumero.get("術-290");
  assert.equal(c.id, "nrt-jutsu-290");
  assert.equal(c.nameJp, "百烈掌");
  assert.equal(c.name, "Hundred Palm Strikes");
  // a lista da Bandai segue com o erro: a correção é do sync, não do snapshot
  const naLista = oficial.pages.flatMap((p) => p.cards).find((x) => x.num === "術-290");
  assert.equal(naLista.name, "百列掌");
});

test("catálogo: scan de grupo ※確認中 do tcg-db não toma o lugar do scan do volume (作-13 do 巻ノ壱)", () => {
  const c = porNumero.get("作-13");
  assert.equal(c.id, "nrt-S-013_2");
  // S-013 é a reimpressão de 2005 (verde-claro holo); a de 2002 é a S-013_2.
  assert.doesNotMatch(c.image, /nrt%2FS-013\.jpg/);
});

test("catálogo: erros da TV Tokyo corrigidos sem trocar a carta por trás do id", () => {
  // エミナ é o 依-35 e segue com o id que as coleções marcaram.
  const emina = cards.find((c) => c.id === "nrt-saku-35");
  assert.equal(emina.number, "依-35");
  assert.equal(emina.nameJp, "エミナ");
  assert.equal(porNumero.get("作-35").nameJp, "紅き四つ葉のクローバーを探せ");
  assert.notEqual(porNumero.get("作-35").id, "nrt-saku-35");
  // 木ノ葉大旋風 é do vol. 12; o 柔拳 do vol. 11 é o 術-231.
  assert.equal(cards.find((c) => c.id === "nrt-J-232").setId, "nrt-s12");
  assert.equal(porNumero.get("術-231").nameJp, "柔拳");
  // K-7 do tcg-db = 騎-7 da Bandai: um 騎-7 só (a Temujin do vol. 13), com o
  // id de sempre, e nenhum "K-" sobrando. (Há outras Temujin com outro
  // número: 騎-1 da 拡張ファイリングシート e a promo PR騎士-1.)
  const ki7 = vintage.filter((c) => c.number === "騎-7" || /^K-/.test(c.number));
  assert.deepEqual(ki7.map((c) => [c.id, c.number, c.nameJp, c.setId]), [["nrt-K-007", "騎-7", "テムジン", "nrt-s13"]]);
});

test("catálogo: volume com a faixa inteira bate com o total oficial", () => {
  // O total oficial conta NÚMEROS: o segundo desenho de mesmo número que fica no
  // volume (as R/SR do 巻ノ十三 ao 十七, `mesmoSet`) não entra na conta.
  // O vol. 10 era a exceção (75 na faixa, total 80) até 09/12/2026: os 忍-230～
  // 233 são do 忍兵法札絵巻 弐, e o volume tem 71 (57 + 14 dos starters).
  const porSet = new Map();
  for (const c of vintage) if (!artesAlt.ids.has(c.id)) porSet.set(c.setId, (porSet.get(c.setId) || 0) + 1);
  for (const c of vintage.filter((x) => /^nrt-s\d\d$/.test(x.setId))) {
    assert.equal(porSet.get(c.setId), c.setTotal, `${c.setId}: ${porSet.get(c.setId)} de ${c.setTotal}`);
  }
});

test("catálogo: a PR忍-1-R (箔押し) é só Foil e usa o scan novo, com outro nome de arquivo", () => {
  // Até 2026-11-23 saía "Normal", com uma foto de 313 px. A imagem nova tem
  // OUTRO nome porque /assets/* é immutable: sobrescrever deixaria a velha em
  // quem já viu a carta.
  const c = porNumero.get("PR忍-1-R");
  assert.equal(c.id, "nrt-PRN-001R");
  assert.deepEqual(c.variants, ["Foil"]);
  // Raridade Promo (2026-11-24, pedido do Fernando): era "R", da lista curada.
  assert.equal(c.rarity, "Promo");
  // Prêmio de torneio (2026-11-25): a etiqueta Tournament da cápsula. Desde
  // 2026-12-02 mora no set de torneio, com as outras promos de prêmio (o
  // teste do set de torneio, abaixo, confere quem mais tem o campo).
  assert.equal(c.tournament, true);
  assert.equal(c.setId, "nrt-tournament");
  assert.equal(c.image, "/assets/cards/naruto/nrt-PRN-001R-v2.webp");
  // Só as 箔押し saem do "Normal": ela e as cinco -R de 2003, que já nasceram
  // Foil em 2026-12-01 (teste abaixo), mais os dois certificados holográficos
  // de 2006 (A e B), que já nasceram Foil em 2026-12-02. O resto da linha
  // segue "Normal". Trava de propósito: a cópia que alguém marcou fica
  // guardada pelo NOME da variante, então trocar a de uma carta publicada é
  // decisão, não efeito colateral de um sync.
  assert.deepEqual(vintage.filter((x) => x.variants.join() !== "Normal").map((x) => x.number).sort(),
    ["PR作-1-R", "PR作-2-R", "PR作-3-R", "PR忍-1-R", "PR忍-5-R", "PR忍-6-R", "TR-2006-A", "TR-2006-B"].sort());
});

test("catálogo: as cinco promos -R de 2003 são cartas próprias, Foil, ao lado da carta sem -R", () => {
  // 2026-12-01. A loja (Suruga-ya) vende "PR作-2" e "PR作-2-R" com desenhos
  // diferentes: a -R é o brinde de 2003 (NOT FOR SALE, nome em foil) e a sem
  // -R, a reimpressão de 2005 no booster 忍兵法札絵巻 弐. Até aqui o catálogo
  // só tinha a sem -R, e a foto da -R quase entrou na carta errada.
  const pares = [["PR作-1-R", "nrt-PRS-001R", "PR作-1"], ["PR作-2-R", "nrt-PRS-002R", "PR作-2"], ["PR作-3-R", "nrt-PRS-003R", "PR作-3"],
    ["PR忍-5-R", "nrt-PRN-005R", "PR忍-5"], ["PR忍-6-R", "nrt-PRN-006R", "PR忍-6"]];
  for (const [num, id, base] of pares) {
    const c = porNumero.get(num), b = porNumero.get(base);
    assert.ok(c, `${num} não está no catálogo`);
    assert.equal(c.id, id);
    // Desde 2026-12-02 no set próprio, o 巻ノ零 (teste do Vol. 0, abaixo).
    assert.equal(c.setId, "nrt-vol0");
    assert.deepEqual(c.variants, ["Foil"]);
    assert.equal(c.rarity, "Promo");
    assert.equal(c.nameJp, `${b.nameJp}（箔押し）`);
    assert.equal(c.name, `${b.name} (Foil)`);
    assert.equal(c.image, `/assets/cards/naruto/${id}.webp`);
    // A carta sem -R continua sendo outra carta, com o id e a variante de sempre.
    assert.notEqual(b.id, c.id);
    assert.deepEqual(b.variants, ["Normal"]);
    assert.notEqual(b.image, c.image);
  }
  // Não são prêmio de torneio (brinde de revista): sem o campo.
  for (const [num] of pares) assert.equal("tournament" in porNumero.get(num), false);
});

// ── Torneio e Vol. 0 (2026-12-02) ────────────────────────────────────────────
const torneio = JSON.parse(readFileSync(new URL("../data/vintage/naruto-torneio.json", import.meta.url), "utf8"));

test("catálogo: o set de torneio tem as promos de prêmio e os certificados, todos com a etiqueta", () => {
  // As promos já existiam no set de promos: mudam de set com o MESMO id (a
  // coleção de quem marcou fica intacta; o endereço antigo leva 301).
  const doSet = vintage.filter((c) => c.setId === "nrt-tournament");
  const esperadas = torneio.premios.filter((p) => !p.ficaNoSet).map((p) => p.num)
    .concat(torneio.certificados.map((c) => c.num));
  assert.deepEqual(doSet.map((c) => c.number).sort(), esperadas.sort());
  for (const c of doSet) {
    assert.equal(c.tournament, true, `${c.number} sem a etiqueta`);
    assert.equal(c.set, "Tournament & Trophy Cards");
    assert.equal(c.setTotal, doSet.length);
  }
  // A PR作-19 tem outro canal na lista oficial da Bandai (o sorteio da
  // ナルトでゲットキャンペーン2005) e só depois virou prêmio (Jump Festa 2006):
  // fica nas promos, só com a etiqueta. E o campo não aparece em mais
  // nenhuma carta.
  const gelel = porNumero.get("PR作-19");
  assert.equal(gelel.setId, "nrt-promo");
  assert.equal(gelel.tournament, true);
  assert.deepEqual(vintage.filter((c) => "tournament" in c && c.setId !== "nrt-tournament").map((c) => c.number), ["PR作-19"]);
  // Pendente (sem prova de torneio) não entra no set nem ganha a etiqueta.
  const pendentes = torneio.pendentes.flatMap((p) => p.num.split(/,\s*/)).filter((n) => porNumero.has(n));
  assert.ok(pendentes.length >= 10);
  for (const n of pendentes) assert.equal("tournament" in porNumero.get(n), false, `${n} é pendente e ganhou a etiqueta`);
});

test("catálogo: os 15 certificados (任務完遂証明書) de 2003, 2005 e 2006, sem 2004 e sem 2007", () => {
  const certs = vintage.filter((c) => c.number.startsWith("TR-"));
  assert.equal(certs.length, 15);
  for (const ano of ["2003", "2005", "2006"]) {
    assert.deepEqual(certs.filter((c) => c.number.startsWith(`TR-${ano}-`)).map((c) => c.id).sort(),
      ["S", "A", "B", "C", "D"].map((r) => `nrt-TR-${ano}-${r}`).sort());
  }
  for (const c of certs) {
    assert.equal(c.rarity, "Promo");
    assert.equal(c.nameJp.startsWith("任務完遂証明書"), true);
    assert.equal(c.name.startsWith("Mission Completion Certificate"), true);
  }
  // Os de 2006 usam a foto oficial da Bandai; os de 2003 e 2005, foto de
  // anúncio (desde 23/12/2026).
  for (const c of certs) assert.equal(c.image, `/assets/cards/naruto/${c.id}.webp`);
});

test("catálogo: torneio e promos não têm carta sem imagem, e a foto de anúncio tem procedência", () => {
  const cartas = vintage.filter((c) => c.setId === "nrt-tournament" || c.setId === "nrt-promo");
  assert.ok(cartas.length >= 83);
  assert.deepEqual(cartas.filter((c) => !c.image).map((c) => c.number), []);
  const lojas = JSON.parse(readFileSync(new URL("../data/vintage/imagens-lojas.json", import.meta.url), "utf8"));
  const daLeva = Object.entries(lojas).filter(([, v]) => /^naruto-card-game-(tournament-trophy|promotion)-cards$/.test(v.lista));
  assert.equal(daLeva.length, 53);
  const porId = new Map(cartas.map((c) => [c.id, c]));
  for (const [id, v] of daLeva) {
    assert.ok(porId.has(id), `${id} não é de torneio nem de promo`);
    assert.match(v.anuncio, /^https:\/\//);
    assert.match(v.foto, /^https:\/\//);
  }
});

test("catálogo: o Vol. 0 (巻ノ零) tem exatamente as cinco -R da Jump de 2003, sem data", () => {
  const vol0 = vintage.filter((c) => c.setId === "nrt-vol0");
  assert.deepEqual(vol0.map((c) => c.id).sort(), ["nrt-PRN-005R", "nrt-PRN-006R", "nrt-PRS-001R", "nrt-PRS-002R", "nrt-PRS-003R"]);
  for (const c of vol0) {
    assert.equal(c.set, "Vol. 0 — Legendary Ninja of the Hidden Leaf Village");
    assert.equal(c.setJp, "巻ノ零 木の葉隠れの里 伝説の忍 編");
    // Data exata desconhecida: sem data, o set não vai pra frente do Vol. 1.
    assert.equal(c.setReleaseDate || "", "");
  }
  // A PR忍-1-R NÃO veio no 巻ノ零: estreou no começo de 2003 (lista oficial de
  // 02/02/2003, canal 公認大会) e voltou como prêmio do CF 2005. Segue no set
  // de torneio.
  assert.equal(porNumero.get("PR忍-1-R").setId, "nrt-tournament");
});

test("catálogo: a PR忍-1, a normal da mesma carta, também troca de imagem e segue Normal", () => {
  const c = porNumero.get("PR忍-1");
  assert.equal(c.id, "nrt-PRN-001");
  assert.deepEqual(c.variants, ["Normal"]);
  // Raridade Promo (2026-11-24): saía sem raridade, como a maior parte das promos.
  assert.equal(c.rarity, "Promo");
  assert.equal(c.image, "/assets/cards/naruto/nrt-PRN-001-v2.webp");
});

test("catálogo: imagem curada aponta pra arquivo que existe, e é a versão mais nova dele", () => {
  const pasta = new URL("../assets/cards/naruto/", import.meta.url);
  const idx = indiceDeCuradas(readdirSync(pasta));
  const locais = vintage.filter((c) => c.image.startsWith("/assets/cards/naruto/"));
  assert.ok(locais.length >= 9);
  for (const c of locais) {
    const nome = c.image.slice("/assets/cards/naruto/".length);
    assert.ok(existsSync(new URL(nome, pasta)), `${c.number}: ${c.image} não existe`);
    assert.equal(nome, idx.get(c.id), `${c.number}: o catálogo não usa a versão mais nova`);
  }
  // A vitrine da home aponta pro arquivo à mão: tem de ser um que existe.
  const home = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const m of home.matchAll(/src="(assets\/cards\/naruto\/[^"]+)"/g)) {
    assert.ok(existsSync(new URL("../" + m[1], import.meta.url)), `index.html: ${m[1]} não existe`);
  }
});

test("catálogo: cada arte alternativa é uma carta à parte, no set do produto da reimpressão (ou no da original, se saiu no mesmo produto), com o número e o nome da original", () => {
  assert.equal(artesAlt.cartas.length, 39);
  assert.equal(artesAlt.cartas.filter((a) => a.mesmoSet).length, 30);
  // toda arte que não é do mesmo produto diz o produto (nenhuma cai no nrt-extra)
  assert.deepEqual(artesAlt.cartas.filter((a) => !a.mesmoSet && !/^nrt-sp-/.test(a.set)).map((a) => a.id), []);
  for (const a of artesAlt.cartas) {
    const c = cards.find((x) => x.id === a.id);
    const original = porNumero.get(a.num);
    assert.ok(c, `${a.id} não está no catálogo`);
    assert.ok(original && original.id !== a.id, `${a.num}: a original sumiu ou ficou com o id da alternativa`);
    assert.equal(c.setId, a.mesmoSet ? original.setId : a.set, a.id);
    assert.equal(c.number, original.number);
    assert.equal(c.nameJp, original.nameJp, a.id);
    assert.equal(c.name, original.name, a.id);
    assert.deepEqual(c.variants, ["Normal"]);
    // raridade do produto da reimpressão, não a da estreia (o 忍-19 é UR no 巻ノ壱)
    assert.equal(c.rarity, a.rarity, a.id);
    // imagem: o scan da reimpressão, a curada quando o tcg-db não tem scan, ou
    // a miniatura da TV Tokyo (as -a/-b do 巻ノ十三)
    if (a.scan) assert.ok(c.image.includes(encodeURIComponent(`/nrt/${a.scan}.jpg`)), `${a.id}: ${c.image}`);
    else if (c.image.startsWith("/assets/")) assert.equal(c.image, `/assets/cards/naruto/${a.id}.webp`);
    else assert.ok(a.tvt && c.image.includes(encodeURIComponent(`cardimg/${a.tvt}`)), `${a.id}: ${c.image}`);
    // e a original nunca fica com o scan da reimpressão
    if (a.scan) assert.ok(!original.image.includes(encodeURIComponent(`/nrt/${a.scan}.jpg`)), `${a.num} original com o scan ${a.scan}`);
  }
  assert.equal(porNumero.get("忍-19").rarity, "UR");
  assert.equal(cards.find((x) => x.id === "nrt-nin-19-alt").rarity, "N");
});

test("catálogo: o 作-22 do 巻ノ壱 mostra o scan de 2002 (S-022_2), não o da reimpressão de 2006", () => {
  // O tcg-db inverte este par: o S-022 (moldura verde-clara, BANDAI 2006) é a
  // reimpressão e o S-022_2 (moldura escura) é o original. Até 2026-11-24 a
  // carta do Vol. 1, de id nrt-S-022_2, mostrava o S-022.
  const c = porNumero.get("作-22");
  assert.equal(c.id, "nrt-S-022_2");
  assert.equal(c.setId, "nrt-s01");
  assert.ok(c.image.includes(encodeURIComponent("/nrt/S-022_2.jpg")), c.image);
  assert.ok(cards.find((x) => x.id === "nrt-S-022_2-alt").image.includes(encodeURIComponent("/nrt/S-022.jpg")));
});

// ── Auditoria de 09/12/2026 (docs/naruto-card-game/) ────────────────────────
// Produtos especiais fora dos volumes: um set por produto, com as cartas que
// estrearam nele (PRODUTOS em scripts/sync-naruto-vintage.mjs). Até aqui as
// 126 iam pro "Expansions & Specials" (nrt-extra).
test("auditoria: cada produto especial tem o seu set, com as faixas novas da página de produtos da Bandai", () => {
  const doSet = (setId) => vintage.filter((c) => c.setId === setId);
  const numeros = (setId) => doSet(setId).filter((c) => !artesAlt.ids.has(c.id)).map((c) => c.number).sort();
  const faixa = (tipo, de, ate) => Array.from({ length: ate - de + 1 }, (_, i) => `${tipo}-${de + i}`);
  const esperado = {
    "nrt-sp-higi": [...faixa("忍", 61, 66), ...faixa("術", 61, 66), ...faixa("作", 61, 66)],
    "nrt-sp-gokui": [...faixa("忍", 115, 117), ...faixa("術", 106, 108), ...faixa("作", 108, 114)],
    "nrt-sp-yuki": [...faixa("忍", 181, 185), ...faixa("術", 169, 172), ...faixa("作", 169, 173), ...faixa("依", 20, 24)],
    "nrt-sp-bs2": [...faixa("忍", 230, 233), ...faixa("術", 212, 213), ...faixa("作", 214, 219)],
    "nrt-sp-coin1": faixa("COIN", 1, 8),
    "nrt-sp-kfs": [...faixa("忍", 284, 287), ...faixa("騎", 1, 6)],
    "nrt-sp-daizen": faixa("忍", 307, 324),
    "nrt-sp-kfs2": ["忍-343", ...faixa("術", 296, 304)],
    "nrt-sp-coin2": faixa("COIN", 9, 16),
    "nrt-sp-spc2": [...faixa("忍", 393, 396), "依-43"],
    "nrt-sp-choco": []
  };
  for (const [setId, nums] of Object.entries(esperado)) assert.deepEqual(numeros(setId), [...nums].sort(), setId);
  // as artes alternativas de reimpressão, no produto delas
  const alts = (setId) => doSet(setId).filter((c) => artesAlt.ids.has(c.id)).map((c) => c.id).sort();
  assert.deepEqual(alts("nrt-sp-gokui"), ["nrt-N-021-alt", "nrt-nin-19-alt", "nrt-nin-20-alt"]);
  assert.deepEqual(alts("nrt-sp-yuki"), ["nrt-N-001-alt", "nrt-S-043-alt"]);
  assert.deepEqual(alts("nrt-sp-kfs2"), ["nrt-N-004-alt", "nrt-N-227-alt", "nrt-N-239-alt"]);
  assert.deepEqual(alts("nrt-sp-choco"), ["nrt-S-022_2-alt"]);
  // o set de antes ficou vazio (é só rede pra número fora de faixa)
  assert.deepEqual(doSet("nrt-extra").map((c) => c.number), []);
  // data só com o mês, a que a Bandai dá; a チョコ não tem mês
  const datas = Object.fromEntries(Object.keys(esperado).map((s) => [s, (doSet(s)[0] || {}).setReleaseDate]));
  assert.deepEqual(datas, {
    "nrt-sp-higi": "2003-07", "nrt-sp-gokui": "2003-12", "nrt-sp-yuki": "2004-08", "nrt-sp-bs2": "2005-02",
    "nrt-sp-coin1": "2005-05", "nrt-sp-kfs": "2005-08", "nrt-sp-daizen": "2005-11", "nrt-sp-kfs2": "2006-01",
    "nrt-sp-coin2": "2006-05", "nrt-sp-spc2": "2006-07", "nrt-sp-choco": ""
  });
  // o total do set de produto é o que o catálogo tem nele (as estreias)
  for (const setId of Object.keys(esperado)) for (const c of doSet(setId)) assert.equal(c.setTotal, doSet(setId).length, c.id);
});

test("auditoria: vol. 10 tem 71 cartas e os 忍-230～233 são do 忍兵法札絵巻 弐", () => {
  const v10 = vintage.filter((c) => c.setId === "nrt-s10");
  assert.equal(v10.length, 71);
  assert.ok(v10.every((c) => c.setTotal === 71));
  for (const n of ["忍-230", "忍-231", "忍-232", "忍-233"]) assert.equal(porNumero.get(n).setId, "nrt-sp-bs2", n);
  // a lista da Bandai: o 忍-230 nunca aparece na página do 巻ノ十 nem na do starter
  const paginas = oficial.pages.filter((p) => p.cards.some((x) => x.num === "忍-230")).map((p) => p.page).sort();
  assert.deepEqual(paginas, ["bst_nin2", "ex_nin2", "st_daizen"]);
});

test("auditoria: volume sem dia na Bandai sai só com o mês (sem dia 01 ou 25 inventado)", () => {
  const data = (setId) => vintage.find((c) => c.setId === setId).setReleaseDate;
  for (const [setId, mes] of [["nrt-s02", "2003-02"], ["nrt-s03", "2003-05"], ["nrt-s06", "2004-01"], ["nrt-s11", "2005-04"], ["nrt-s12", "2005-07"], ["nrt-s14", "2005-12"]]) {
    assert.equal(data(setId), mes, setId);
  }
  assert.equal(data("nrt-s01"), "2002-12-13", "o dia do 巻ノ壱 é da própria Bandai (2002年12月13日発売)");
  // toda data da linha é AAAA-MM ou AAAA-MM-DD (ou vazia nas promos)
  for (const c of vintage) assert.match(c.setReleaseDate, /^(\d{4}-\d{2}(-\d{2})?)?$/, c.id);
});

test("auditoria: as onze cartas de dois desenhos do 巻ノ十三 têm a segunda arte, e a カゲロウ tem a imagem dela", () => {
  const alts13 = vintage.filter((c) => c.setId === "nrt-s13" && artesAlt.ids.has(c.id)).map((c) => c.number).sort();
  assert.deepEqual(alts13, ["作-255", "作-257", "作-259", "作-262", "術-255", "術-259", "術-262", "術-264", "術-268", "術-269", "術-270"].sort());
  // as duas que não tinham imagem ficaram com o desenho -a da TV Tokyo, e a
  // -alt com o -b. Desde 2026-12-10 as três (e o 忍-302, a カゲロウ, que a
  // página da TV Tokyo mostrava com a n297.jpg do 琴姫) têm a foto da
  // impressão de 2005, casada com a miniatura pelo desenho (README das
  // imagens, 巻ノ十三).
  for (const id of ["nrt-jutsu-270", "nrt-jutsu-270-alt", "nrt-saku-257", "nrt-nin-302"])
    assert.equal(cards.find((c) => c.id === id).image, `/assets/cards/naruto/${id}.webp`, id);
  assert.match(porNumero.get("忍-297").image, /N-297|n297/);
  // o total do volume segue contando números
  assert.equal(vintage.filter((c) => c.setId === "nrt-s13").length, 58 + 11);
});

test("catálogo: os segundos desenhos dos 巻ノ十五 e 十七 e os 青箔 do 巻ノ十六 são cartas à parte, no volume, com foto própria", () => {
  // 2026-12-10: no 十五 e no 十七 o booster traz dois desenhos com o mesmo
  // número; no 十六 as SR saem em 赤箔 (a carta do catálogo) e 青箔 (a -alt). O
  // 忍-391 só existe em 赤箔, e por isso não tem -alt.
  const alts = (setId) => vintage.filter((c) => c.setId === setId && artesAlt.ids.has(c.id)).map((c) => c.number).sort();
  assert.deepEqual(alts("nrt-s15"), ["作-286", "作-288", "作-299"].sort());
  assert.deepEqual(alts("nrt-s16"), ["作-314", "忍-369", "忍-370", "忍-371", "忍-372"].sort());
  assert.deepEqual(alts("nrt-s17"), ["術-346", "術-356"].sort());
  for (const c of vintage.filter((x) => /^nrt-s1[567]$/.test(x.setId) && artesAlt.ids.has(x.id))) {
    assert.equal(c.image, `/assets/cards/naruto/${c.id}.webp`, c.id);
    assert.equal(c.rarity, porNumero.get(c.number).rarity, c.id);
  }
});

test("auditoria: nenhum nome de set se repete entre setIds no catálogo do naruto (o nome é a chave do endereço)", () => {
  const setIds = new Map();
  for (const c of cards) { if (!setIds.has(c.set)) setIds.set(c.set, new Set()); setIds.get(c.set).add(c.setId); }
  assert.deepEqual([...setIds].filter(([, v]) => v.size > 1).map(([k, v]) => `${k}: ${[...v].join(", ")}`), []);
});

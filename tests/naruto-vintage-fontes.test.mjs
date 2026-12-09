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
    { num: "忍-1", name: "うずまきナルト", id: "nrt-N-001-alt", scan: "N-001_2", rarity: "N", produto: "雪姫忍法帖" },
    { num: "忍-19", name: "うずまきナルト", id: "nrt-nin-19-alt", scan: "", rarity: "N", mesmoSet: "sim" }, // só true vale
    { num: "作-270", id: "nrt-saku-270-alt", rarity: "SR", mesmoSet: true },
    { num: "忍-20", id: "nrt-nin-19-alt", scan: "X-1" },   // id repetido: vale a 1ª
    { num: "", id: "nrt-x-alt" },                         // sem número
    { num: "忍-4", scan: "N-004_2" }                     // sem id
  ] });
  assert.deepEqual(cartas, [
    { num: "忍-1", id: "nrt-N-001-alt", name: "うずまきナルト", scan: "N-001_2", rarity: "N", mesmoSet: false },
    { num: "忍-19", id: "nrt-nin-19-alt", name: "うずまきナルト", scan: "", rarity: "N", mesmoSet: false },
    { num: "作-270", id: "nrt-saku-270-alt", name: "", scan: "", rarity: "SR", mesmoSet: true }
  ]);
  assert.deepEqual([...ids], ["nrt-N-001-alt", "nrt-nin-19-alt", "nrt-saku-270-alt"]);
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
  // O vol. 10 é a exceção conhecida: 75 números na faixa, total 80 na fonte.
  // O total oficial conta NÚMEROS: o segundo desenho de mesmo número que fica no
  // volume (as R/SR do 巻ノ十四, `mesmoSet`) não entra na conta.
  const porSet = new Map();
  for (const c of vintage) if (!artesAlt.ids.has(c.id)) porSet.set(c.setId, (porSet.get(c.setId) || 0) + 1);
  for (const c of vintage.filter((x) => /^nrt-s\d\d$/.test(x.setId) && x.setId !== "nrt-s10")) {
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
  // Só os de 2006 têm foto (a página oficial da Bandai); os outros, placeholder.
  for (const c of certs) {
    if (c.number.startsWith("TR-2006-")) assert.equal(c.image, `/assets/cards/naruto/${c.id}.webp`);
    else assert.equal(c.image, "");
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

test("catálogo: cada arte alternativa é uma carta à parte, no set de extras (ou no da original, se saiu no mesmo produto), com o número e o nome da original", () => {
  assert.equal(artesAlt.cartas.length, 18);
  assert.equal(artesAlt.cartas.filter((a) => a.mesmoSet).length, 9);
  for (const a of artesAlt.cartas) {
    const c = cards.find((x) => x.id === a.id);
    const original = porNumero.get(a.num);
    assert.ok(c, `${a.id} não está no catálogo`);
    assert.ok(original && original.id !== a.id, `${a.num}: a original sumiu ou ficou com o id da alternativa`);
    assert.equal(c.setId, a.mesmoSet ? original.setId : "nrt-extra", a.id);
    assert.equal(c.number, original.number);
    assert.equal(c.nameJp, original.nameJp, a.id);
    assert.equal(c.name, original.name, a.id);
    assert.deepEqual(c.variants, ["Normal"]);
    // raridade do produto da reimpressão, não a da estreia (o 忍-19 é UR no 巻ノ壱)
    assert.equal(c.rarity, a.rarity, a.id);
    // imagem: o scan da reimpressão, ou a curada quando o tcg-db não tem scan
    if (a.scan) assert.ok(c.image.includes(encodeURIComponent(`/nrt/${a.scan}.jpg`)), `${a.id}: ${c.image}`);
    else assert.equal(c.image, `/assets/cards/naruto/${a.id}.webp`);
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

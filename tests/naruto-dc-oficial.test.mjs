// Listas oficiais do Data Carddass NARUTO (scripts/lib/naruto-dc-oficial.mjs e
// data/vintage/naruto-dc-oficial.json). Até 04/11/2026 a Formation e a Cross
// vinham só do Suruga-ya, que lista o acervo da loja: 91 das 344 cartas da
// Formation, 243 das 344 da Cross. As listas oficiais no Wayback completam;
// estes testes travam o leitor das páginas e o que o snapshot promete.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  numeroDaCelula, nomeDaCarta, parseFormation, parseCross, parsePromosCardBattle, parseClearMission, serieDaPromoCross, SERIE, CROSS_DO_PDF_5,
  parseVolumeCardBattle, montaVolumesCardBattle, VOLUMES_CARD_BATTLE, RARIDADE_CORRIGIDA
} from "../scripts/lib/naruto-dc-oficial.mjs";
import { ehVersaoPropria } from "../scripts/lib/naruto-datacarddass.mjs";
import { CAPITULOS, capituloDaCarta, totalDoSet, chaveDoPublicado, chaveDoSet } from "../scripts/lib/naruto-dc-capitulos.mjs";
import { readGlobalVar } from "../scripts/lib/sync-common.mjs";

const snap = JSON.parse(readFileSync(new URL("../data/vintage/naruto-dc-oficial.json", import.meta.url), "utf8"));
const numeros = (lista, re) => lista.filter((c) => re.test(c.num)).map((c) => Number(c.num.replace(/^\D+-/, "")));
const faltando = (nums, de, ate) => { const s = new Set(nums); const f = []; for (let i = de; i <= ate; i++) if (!s.has(i)) f.push(i); return f; };

test("número da célula: código com alias, relistagem fora, romano e largura cheia", () => {
  assert.deepEqual(numeroDaCelula("NFP-002(DMP-019)"), { num: "NFP-002", alias: "DMP-019" });
  assert.equal(numeroDaCelula("NF-005再録"), null);
  assert.equal(numeroDaCelula("NF-011【再録】"), null);
  assert.equal(numeroDaCelula("カードNo."), null);
  assert.equal(numeroDaCelula("NXP-SP Ⅱ").num, "NXP-SPII");
  assert.equal(numeroDaCelula("ＮＦ－００１").num, "NF-001");
  for (const c of ["NFM-SP", "NFP-USJ1", "NXP-PH001", "NX-MAC001", "VJCF-2009", "NXpf-001", "DNP-030S", "NA-004", "NC-032"]) {
    assert.equal(numeroDaCelula(c).num, c);
  }
});

test("nome: parêntese e dígito da Cross em meia largura, o resto como a fonte escreveu", () => {
  assert.equal(nomeDaCarta("重吾（状態１）"), "重吾(状態1)");
  assert.equal(nomeDaCarta("うずまきナルト<br>(疾風伝)"), "うずまきナルト(疾風伝)");
  assert.equal(nomeDaCarta("撃破&quot;暁&quot;"), "撃破\"暁\"");
  assert.equal(nomeDaCarta("出撃！"), "出撃！");
});

test("Formation: nome com e sem link, nome da missão, verso (wbarcode) não vira carta", () => {
  const html = `
    <tr class="ougi"><td rowspan="6" class="cardNum s_font_b">NF-002</td>
      <td class="m_font_b"><a href="javascript:;" onclick="x">うずまきナルト<br>(疾風伝)</a></td>
      <td class="s_font">2</td><td colspan="2" class="s_font">狙え優勝???集め勝負!</td><td class="s_font">第1章</td></tr>
    <tr class="wbarcode"><td class="m_font_b"><a href="javascript:;">九尾ナルト(四本目)</a></td></tr>
    <tr class="ougi"><td rowspan="6" class="cardNum s_font_b">NF-139</td>
      <td rowspan="4" class="m_font_b">デイダラ							</td>
      <td class="s_font">2</td><td colspan="2" class="s_font">対抗レースの試練デイダラ編</td></tr>`;
  assert.deepEqual(parseFormation(html).map((c) => [c.num, c.name, c.missao]), [
    ["NF-002", "うずまきナルト(疾風伝)", "狙え優勝???集め勝負!"],
    ["NF-139", "デイダラ", "対抗レースの試練デイダラ編"]
  ]);
});

test("Cross: os dois formatos do buscador (2009 e 2017)", () => {
  const html = `
    <td rowspan="3" class="card_num card_name_num_ma">NX-242</td>
    <td nowrap="nowrap" class="card_name_num_ma">
<a href="javascript:void(0)">うずまきナルト</a></td>
    <td rowspan="3" class="card_name_num_ma">NX-032</td>
    <td nowrap="nowrap" class="card_name_num_ma"><a href="javascript:void(0)">シズネ</a></td>`;
  assert.deepEqual(parseCross(html).map((c) => [c.num, c.name]), [["NX-242", "うずまきナルト"], ["NX-032", "シズネ"]]);
  assert.equal(serieDaPromoCross("NX-MAC002"), SERIE.nxmac);
  assert.equal(serieDaPromoCross("VJCF-2009"), SERIE.vjcf2009);
  assert.equal(serieDaPromoCross("NXP-PH001"), SERIE.nxp);
});

test("Card Battle e Mission: só a seção das promos, e só NC na lista do clear card", () => {
  const cb = `<td class="s_font_wb">DN-050T</td><td><a>自来也</a></td>
    <a name="p" id="p"></a>
    <tr><td rowspan="2" class="s_font_wb">DNP-030S</td><td class="m_font"><STRONG><a href="x">うずまきナルト</a></STRONG></td>
    <td>忍術 影分身の術</td><td>2500</td><td>イルカ</td><td>雷</td><td align="center">ジャンプフェスタ2007大会4連勝ほか
</td></tr>`;
  assert.deepEqual(parsePromosCardBattle(cb), [{ num: "DNP-030S", name: "うずまきナルト", origem: "ジャンプフェスタ2007大会4連勝ほか" }]);
  const nc = `<td rowspan="5" class="s_font_wb" nowrap>NC-001</td><td><strong><a href="x">うずまきナルト</a></strong></td>
    <td>3</td><td colspan="2"><span>捜索!蟲の呼び声を聞け!</span></td>
    <td rowspan="5" class="s_font_wb" nowrap>NM-005</td><td><a href="x">うずまきナルト</a></td>`;
  assert.deepEqual(parseClearMission(nc), [{ num: "NC-001", name: "うずまきナルト", missao: "捜索!蟲の呼び声を聞け!" }]);
});

test("snapshot: a Formation tem as 344 NF e as séries à parte", () => {
  const f = snap.formation;
  assert.deepEqual(faltando(numeros(f, /^NF-\d+$/), 1, 344), []);
  assert.equal(new Set(f.map((c) => c.num)).size, f.length, "número repetido");
  assert.deepEqual(numeros(f, /^NFC-/), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.deepEqual(numeros(f, /^NFF-/), Array.from({ length: 22 }, (_, i) => i + 1));
  assert.deepEqual(numeros(f, /^NFPF-/), [1, 2, 3]);
  assert.equal(f.filter((c) => /^NFP-\d+$/.test(c.num)).length, 20);
  assert.deepEqual(f.filter((c) => /^NFM-/.test(c.num)).map((c) => c.num), ["NFM-001", "NFM-002", "NFM-003", "NFM-004", "NFM-005", "NFM-SP"]);
  // A シークレットミッションカード leva o nome da missão, não o genérico.
  assert.equal(f.find((c) => c.num === "NFM-004").name, "我愛羅奪還!");
  for (const c of f.filter((c) => /^NF-\d+$/.test(c.num))) {
    assert.ok(capituloDaCarta("nf", c.num, "") > 0, `${c.num} fora de toda faixa`);
    assert.equal(c.serie, "", `${c.num}: carta de capítulo não tem série`);
  }
});

test("snapshot: a Cross tem 342 de 344 — só a NX-172 e a NX-191 sem fonte", () => {
  const x = snap.cross;
  assert.equal(new Set(x.map((c) => c.num)).size, x.length, "número repetido");
  // NX-173–177 e 179 estão no Suruga-ya (o sync junta); 172 e 191 em lugar nenhum.
  assert.deepEqual(faltando(numeros(x, /^NX-\d+$/), 1, 344), [172, 173, 174, 175, 176, 177, 179, 191]);
  for (const [num, , rarity] of CROSS_DO_PDF_5.cartas) {
    assert.equal(x.find((c) => c.num === num).rarity, rarity, num);
  }
  assert.deepEqual(numeros(x, /^NXpf-/), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(x.filter((c) => c.serie === SERIE.nxmac).length, 4);
  assert.equal(x.filter((c) => c.serie === SERIE.nxp).length, 12);
});

test("snapshot: promos do Card Battle e 疾風クリアカード da Mission", () => {
  const p = snap.cardBattlePromos.map((c) => c.num);
  const dnp = Array.from({ length: 30 }, (_, i) => `DNP-${String(i + 1).padStart(3, "0")}`);
  assert.deepEqual(p, [...dnp, "DNP-030S", "DNP-030J", "NA-001", "NA-002", "NA-003", "NA-004"]);
  assert.ok(snap.cardBattlePromos.every((c) => c.name && c.origem), "promo sem nome ou sem origem");
  assert.deepEqual(snap.missionClear.map((c) => c.num), Array.from({ length: 32 }, (_, i) => `NC-${String(i + 1).padStart(3, "0")}`));
});

test("setTotal do capítulo: a faixa oficial inteira mais o que o set tem fora dela", () => {
  const cartas = (nums) => nums.map((num) => ({ num }));
  const quarto = Array.from({ length: 50 }, (_, i) => `NX-${142 + i}`).filter((n) => n !== "NX-172" && n !== "NX-191");
  assert.equal(totalDoSet("nx:cap4", cartas([...quarto, "NX-CAM004"])), 51);
  assert.equal(totalDoSet("nf:cap4", cartas(["NF-151"])), CAPITULOS.nf[3].faixa[1] - CAPITULOS.nf[3].faixa[0] + 1);
  assert.equal(totalDoSet("nf:プロモーションカード", cartas(["NFP-001", "NFP-002"])), 2);
});

test("o nrt-nf-s03 (\"ナルティメットフォーメーション\", sem série) é a folha de 4 do 出撃！", () => {
  assert.equal(chaveDoPublicado("nrt-nf-s03", "ナルティメットフォーメーション"), chaveDoSet("nf", 0, SERIE.nff));
});

test("catálogo: toda carta da lista oficial está publicada, no título certo", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const porNumero = new Map(cards.filter((c) => /^nrt-(dc|nf|nx)-/.test(c.id)).map((c) => [c.number, c]));
  const confere = (lista, prefixo) => {
    for (const { num } of lista) {
      const c = porNumero.get(num);
      assert.ok(c, `${num} não está no catálogo`);
      assert.ok(c.id.startsWith(prefixo), `${num} é ${c.id}, devia ser ${prefixo}*`);
    }
  };
  confere(snap.formation, "nrt-nf-");
  confere(snap.cross, "nrt-nx-");
  confere(snap.cardBattlePromos, "nrt-dc-");
  confere(snap.missionClear, "nrt-dc-");
  // NFC-016 e NFF-008 saíram juntas do Suruga-ya num set sem série; cada uma
  // foi pro da sua série, e o set velho ficou com a folha.
  assert.equal(porNumero.get("NFF-008").setId, "nrt-nf-s03");
  assert.notEqual(porNumero.get("NFC-016").setId, "nrt-nf-s03");
  assert.equal(porNumero.get("NFC-016").setId, porNumero.get("NFC-001").setId);
});

test("Sets: a promo do Card Battle (s17) fica na seção do Card Battle, o s16 e o s18 na da Mission", async () => {
  const { PROMO_CARD_BATTLE, PROMO_MISSION, CLEAR_MISSION, PAGES } = await import("../scripts/lib/naruto-datacarddass.mjs");
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const m = /"sets\.category\.dcnrCardBattle", \(id\) => (\/.+?\/)\.test\(id\)/.exec(app);
  assert.ok(m, "regra da seção Card Battle não achada no app.js");
  const re = new Function(`return ${m[1]}`)();
  const id = (seq) => `nrt-dc-s${String(seq).padStart(2, "0")}`;
  const cardBattle = [...PAGES.filter((p) => /カードバトル/.test(p.name)).map((p) => p.seq), PROMO_CARD_BATTLE.seq];
  const mission = [...PAGES.filter((p) => /ミッション/.test(p.name)).map((p) => p.seq), PROMO_MISSION.seq, CLEAR_MISSION.seq];
  for (const seq of cardBattle) assert.ok(re.test(id(seq)), `${id(seq)} devia ser Card Battle`);
  for (const seq of mission) assert.ok(!re.test(id(seq)), `${id(seq)} devia ser Mission`);
});

// ── O volume inteiro do Card Battle (01/12/2026) ────────────────────────────
// O Fernando abriu o 第３弾, viu 17 cartas e perguntou pela coleção completa.
// A lista oficial tem 41 no volume: as 17 estreias e 24 antigas que voltaram
// mudadas, 22 delas com página e imagem próprias (DN-001T3).
const linhaDoVolume = (num, codigo, nome, tecnica, poder, parceiro, elemento, nota, habilidade, descricao) => `
<tr>
<td rowspan="2" nowrap align="center" bgcolor="#663300" class="s_font_wb">${num}</td>
<td nowrap class="m_font" bgcolor="#EEEEEE" align="left"><STRONG><a href="JavaScript:;" onClick="MM_openBrWindow('http://www.carddas.com/datacarddas/naruto/cardlist/carddata//${codigo}.html','skill','scrollbars=yes,width=350,height=450')">${nome}</a></STRONG></td>
<td nowrap align="left" bgcolor="#EEEEEE">${tecnica}</td>
<td nowrap align="center" bgcolor="#EEEEEE">${poder}</td>
<td nowrap align="center" bgcolor="#EEEEEE">${parceiro}</td>
<td nowrap align="center" bgcolor="#EEEEEE">${elemento}</td>
<td nowrap align="center" bgcolor="#EEEEEE">${nota}
</td>
</tr>
<tr>
<td bgcolor="#FFFFFF" align="left">${habilidade}</td>
<td colspan="5" bgcolor="#FFFFFF" align="left">${descricao}</td>
</tr>`;
const secaoDoVolume = (ancora, titulo, linhas) => `<a name="${ancora}" id="${ancora}"></a><br>
<span class="s_font">| <a href="#3">第３弾</a> | <a href="#p">プロモーションカード</a> |</span>
<table class="s_font"><TR><td colspan="7" nowrap bgcolor="#663300" class="m_font_wb" align="left">● ${titulo}</td></TR>${linhas}</table>`;

test("Card Battle: o volume sai da seção do título, com o código da página e os dados da carta", () => {
  const html = secaoDoVolume("7", "第４弾", linhaDoVolume("DN-067", "DN-067T4", "うちはイタチ", "幻術　禍焔", "4100", "鬼鮫", "火", "4弾（背景変更）", "威圧", "x"))
    + secaoDoVolume("7", "第３弾",
      linhaDoVolume("DN-001", "DN-001T3", "うずまきナルト", "忍術　影分身の術", "2400", "イルカ", "雷", "3弾（新イラスト）", "変わり身", "最初のターンに、変わり身で攻撃を回避できる。")
      + linhaDoVolume("DN-051", "DN-051T", "九尾のナルト", "九尾の力　破壊の一撃", "4000", "ガマブン太", "雷", "3弾（ホロ柄変更再録）", "威圧", "相手チームの攻撃力がダウンする。")
      + linhaDoVolume("DN-081", "DN-081T", "うちはイタチ", "幻術　黒夢", "3600", "鬼鮫", "火", "3弾", "-", "特殊効果なし"))
    + secaoDoVolume("p", "プロモーションカード", linhaDoVolume("DNP-001", "DNP-001T", "うずまきナルト", "忍術　影分身の術", "2500", "イルカ", "雷", "初回生産限定", "-", "特殊効果なし"));
  // A âncora repetida (o 第８弾 e o 第７弾 da página real) não confunde: vale o título.
  assert.deepEqual(parseVolumeCardBattle(html, "第３弾"), [
    { num: "DN-001", codigo: "DN-001T3", name: "うずまきナルト", tecnica: "忍術 影分身の術", poder: 2400, parceiro: "イルカ", elemento: "雷", nota: "3弾（新イラスト）", habilidade: "変わり身", descricao: "最初のターンに、変わり身で攻撃を回避できる。" },
    { num: "DN-051", codigo: "DN-051T", name: "九尾のナルト", tecnica: "九尾の力 破壊の一撃", poder: 4000, parceiro: "ガマブン太", elemento: "雷", nota: "3弾（ホロ柄変更再録）", habilidade: "威圧", descricao: "相手チームの攻撃力がダウンする。" },
    { num: "DN-081", codigo: "DN-081T", name: "うちはイタチ", tecnica: "幻術 黒夢", poder: 3600, parceiro: "鬼鮫", elemento: "火", nota: "3弾", habilidade: "", descricao: "" }
  ]);
  assert.deepEqual(parseVolumeCardBattle(html, "第９弾"), []);
  // A raridade vem de fora (hinokunian), pelo número; a correção conhecida vence.
  const comRaridade = montaVolumesCardBattle(html, { 3: new Map([["DN-001", "N"], ["DN-051", "SR"]]) });
  assert.deepEqual(comRaridade.map((c) => [c.seq, c.num, c.rarity]), [[3, "DN-001", "N"], [3, "DN-051", "SR"], [3, "DN-081", undefined]]);
  assert.equal(RARIDADE_CORRIGIDA[3]["DN-026"], "R");
});

test("snapshot: o 第３弾 tem as 41 cartas da lista oficial, 22 delas versão própria", () => {
  const v3 = snap.cardBattleVolumes.filter((c) => c.seq === 3);
  assert.deepEqual(VOLUMES_CARD_BATTLE.map((v) => v.seq), [3]);
  assert.equal(snap.cardBattleVolumes.length, v3.length, "volume fora do VOLUMES_CARD_BATTLE no snapshot");
  assert.equal(v3.length, 41);
  assert.equal(new Set(v3.map((c) => c.num)).size, 41, "número repetido");
  for (const c of v3) {
    assert.ok(c.name && c.tecnica && c.poder > 0 && c.parceiro && /^[火水雷風土]$/.test(c.elemento), `${c.num} incompleta`);
    assert.equal(Boolean(c.habilidade), Boolean(c.descricao), `${c.num}: habilidade e descrição andam juntas`);
    assert.match(c.nota, /^3弾/, c.num);
  }
  // As 17 estreias: a faixa DN-066–082, com a página "T" e a nota sem parêntese.
  const estreias = v3.filter((c) => c.nota === "3弾");
  assert.deepEqual(estreias.map((c) => c.codigo), Array.from({ length: 17 }, (_, i) => `DN-0${66 + i}T`));
  // As 24 que voltam, pelo que mudou.
  const conta = (re) => v3.filter((c) => re.test(c.nota)).length;
  assert.deepEqual([conta(/新イラスト/), conta(/背景変更再録/), conta(/箔押し柄変更再録/), conta(/ホロ柄変更再録/)], [10, 8, 4, 2]);
  const proprias = v3.filter(ehVersaoPropria);
  assert.equal(proprias.length, 22);
  for (const c of proprias) assert.equal(c.codigo, `${c.num}T3`);
  // Só as duas de holo voltam com a página da original.
  assert.deepEqual(v3.filter((c) => c.nota !== "3弾" && !ehVersaoPropria(c)).map((c) => [c.codigo, c.nota]),
    [["DN-051T", "3弾（ホロ柄変更再録）"], ["DN-052T", "3弾（ホロ柄変更再録）"]]);
  // Raridade no volume: fecha com o quadro que abre a página do hinokunian
  // (ウルトラレア 2, スーパーレア 5, レア 12, ノーマル 22).
  const porRaridade = {};
  for (const c of v3) porRaridade[c.rarity] = (porRaridade[c.rarity] || 0) + 1;
  assert.deepEqual(porRaridade, { N: 22, R: 12, SR: 5, UR: 2 });
  // As quatro de estampa de foil são as raras; as de desenho e fundo novos, normais.
  for (const c of proprias) assert.equal(c.rarity, /箔押し/.test(c.nota) ? "R" : "N", c.codigo);
});

test("catálogo: o 第３弾 (nrt-dc-s03) com as 39 cartas, na ordem da lista oficial", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const porId = new Map(cards.map((c) => [c.id, c]));
  const v3 = snap.cardBattleVolumes.filter((c) => c.seq === 3);
  const s03 = cards.filter((c) => c.setId === "nrt-dc-s03");
  const esperadas = v3.filter((c) => ehVersaoPropria(c) || c.nota === "3弾");
  assert.equal(s03.length, 39);
  assert.deepEqual(s03.map((c) => c.number), esperadas.map((c) => (ehVersaoPropria(c) ? c.codigo : c.num)));
  for (const c of s03) {
    assert.equal(c.setTotal, 39, c.id);
    assert.equal(c.set, "Narutimate Card Battle — Vol. 3");
    assert.equal(c.setReleaseDate, "2006-02-25");
    assert.equal(c.id, `nrt-dc-${c.number.toLowerCase()}`);
  }
  for (const e of v3.filter(ehVersaoPropria)) {
    const versao = porId.get(`nrt-dc-${e.codigo.toLowerCase()}`);
    const original = porId.get(`nrt-dc-${e.num.toLowerCase()}`);
    assert.ok(versao && original, e.codigo);
    assert.equal(versao.nameJp, e.name);
    assert.equal(versao.rarity, e.rarity);
    // A versão tem a imagem DELA; a original segue no set em que estreou, com a dela.
    assert.equal(versao.image, `/assets/cards/naruto/nrt-dc-${e.codigo.toLowerCase()}.webp`);
    assert.ok(existsSync(new URL(`..${versao.image}`, import.meta.url)), `${versao.image} não está no repositório`);
    assert.notEqual(original.setId, "nrt-dc-s03");
    assert.notEqual(original.image, versao.image);
    assert.equal(original.name, versao.name);
  }
  // As duas de holo não viram carta: a do catálogo é a de estreia, no 第２弾.
  for (const num of ["DN-051", "DN-052"]) {
    assert.ok(!porId.has(`nrt-dc-${num.toLowerCase()}t3`));
    assert.equal(porId.get(`nrt-dc-${num.toLowerCase()}`).setId, "nrt-dc-s02");
  }
  // Duas fontes independentes: a raridade que o hinokunian dá às estreias NO
  // volume é a que o catálogo já tinha (Ameblo e hinokunian por número).
  for (const e of v3.filter((c) => c.nota === "3弾")) assert.equal(porId.get(`nrt-dc-${e.num.toLowerCase()}`).rarity, e.rarity, e.num);
});

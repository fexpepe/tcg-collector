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
  parseVolumeCardBattle, montaVolumesCardBattle, raridadeDoOitavo, VOLUMES_CARD_BATTLE, RARIDADE_CORRIGIDA, parseMission, PAGINAS_MISSION
} from "../scripts/lib/naruto-dc-oficial.mjs";
import { ehVersaoPropria, mudaNaCarta } from "../scripts/lib/naruto-datacarddass.mjs";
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
  // A raridade vem de fora (hinokunian), pelo número, e a correção conhecida
  // vence — inclusive a que deixa a carta SEM raridade (a DN-067 do 第４弾).
  const comRaridade = montaVolumesCardBattle(html, { 3: new Map([["DN-001", "N"], ["DN-051", "SR"]]), 5: new Map([["DN-067", "N"]]) });
  assert.deepEqual(comRaridade.map((c) => [c.seq, c.num, c.rarity]),
    [[3, "DN-001", "N"], [3, "DN-051", "SR"], [3, "DN-081", undefined], [5, "DN-067", undefined]]);
  assert.equal(RARIDADE_CORRIGIDA[3]["DN-026"], "R");
  assert.equal(RARIDADE_CORRIGIDA[5]["DN-067"], "");
});

test("第８弾: a raridade sai do bloco SP弾 do nao-yoshi, que recomeça num número menor", () => {
  const linhas = [
    ["DN-108T", "激", "うずまきナルト"], ["DN-155T", "激", "宗家のヒナタ"], ["DN-155T白", "激", "宗家のヒナタ"], ["DN-209T", "N", "綱手"],
    // SP弾: as duas que voltam e as estreias do 第８弾.
    ["DN-051T", "激", "九尾のナルト"], ["DN-051T白", "激", "九尾のナルト"], ["DN-155T", "N", "宗家のヒナタ"],
    ["DN-210T", "爆", "うずまきナルト"], ["DN-211T", "R", "うずまきナルト"], ["DN-212T", "-", "うずまきナルト"]
  ];
  assert.deepEqual([...raridadeDoOitavo(linhas)], [["DN-051", "SR"], ["DN-155", "N"], ["DN-210", "UR"], ["DN-211", "R"]]);
  assert.deepEqual([...raridadeDoOitavo([])], []);
});

test("snapshot: as dez seções da lista oficial, 440 linhas, e o que cada volume traz de versão própria", () => {
  const v = snap.cardBattleVolumes;
  assert.deepEqual(VOLUMES_CARD_BATTLE.map((x) => x.seq), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const porSeq = (seq) => v.filter((c) => c.seq === seq);
  assert.deepEqual(VOLUMES_CARD_BATTLE.map((x) => porSeq(x.seq).length), [50, 41, 41, 45, 41, 42, 45, 43, 42, 50]);
  assert.equal(v.length, 440);
  for (const c of v) {
    assert.ok(c.name && c.tecnica && c.poder > 0 && c.parceiro && /^[火水雷風土]$/.test(c.elemento), `${c.codigo} incompleta`);
    assert.equal(Boolean(c.habilidade), Boolean(c.descricao), `${c.codigo}: habilidade e descrição andam juntas`);
    assert.ok(c.codigo.startsWith(`${c.num}T`), `${c.codigo} não é do número ${c.num}`);
  }
  // Versão própria = página que não é a da estreia. Cada código aparece numa
  // seção só: nenhuma versão tem dois sets.
  const proprias = v.filter(ehVersaoPropria);
  assert.equal(new Set(proprias.map((c) => c.codigo)).size, proprias.length, "código de versão em duas seções");
  const sufixos = (seq) => {
    const conta = {};
    for (const c of porSeq(seq).filter(ehVersaoPropria)) { const s = c.codigo.slice(c.num.length); conta[s] = (conta[s] || 0) + 1; }
    return conta;
  };
  assert.deepEqual(VOLUMES_CARD_BATTLE.map((x) => sufixos(x.seq)), [
    {}, { T2: 10 }, { T3: 22 }, { TJ: 39, TK: 6 }, { T4: 16 }, { T5: 14 }, { TC2: 44, TCb: 1 }, { T6: 12 }, { T7: 4 }, { T8: 10 }
  ]);
  // A relistagem simples usa a página da estreia: as 16 "再録" do 第２弾 e as
  // duas de holo do 第３弾.
  const simples = v.filter((c) => !ehVersaoPropria(c) && /再録/.test(c.nota));
  assert.deepEqual([simples.filter((c) => c.seq === 2).length, simples.filter((c) => c.seq === 3).length, simples.length], [16, 2, 18]);
  // Raridade: só onde uma fonte lista o volume. Do 第一弾 ao 第四弾 (hinokunian)
  // todas, menos a DN-067 do 第４弾; no 第８弾 (nao-yoshi), as 40 estreias e 2
  // das 10 que voltam; nas folhas combo e do 第５弾 ao 第７弾, nenhuma.
  assert.deepEqual(VOLUMES_CARD_BATTLE.map((x) => porSeq(x.seq).filter((c) => c.rarity).length), [50, 41, 41, 0, 40, 0, 0, 0, 0, 42]);
  assert.equal(porSeq(5).find((c) => c.num === "DN-067").rarity, undefined);
  assert.deepEqual(porSeq(10).filter((c) => ehVersaoPropria(c) && c.rarity).map((c) => [c.codigo, c.rarity]), [["DN-051T8", "SR"], ["DN-155T8", "N"]]);
});

test("snapshot: o 第３弾 tem as 41 cartas da lista oficial, 22 delas versão própria", () => {
  const v3 = snap.cardBattleVolumes.filter((c) => c.seq === 3);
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

test("catálogo: cada set do Card Battle com o volume inteiro, na ordem da lista oficial", async () => {
  const { PAGES } = await import("../scripts/lib/naruto-datacarddass.mjs");
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const porId = new Map(cards.map((c) => [c.id, c]));
  const tamanho = {};
  for (const p of PAGES.filter((x) => x.seq <= 10)) {
    const setId = `nrt-dc-s${String(p.seq).padStart(2, "0")}`;
    const entradas = snap.cardBattleVolumes.filter((c) => c.seq === p.seq);
    const doSet = cards.filter((c) => c.setId === setId);
    // O que o set deve ter, pela lista oficial e pela faixa de estreia do
    // PAGES: a estreia com o número sem sufixo, a versão própria com o código.
    const estreia = (num) => Boolean(p.estreia) && num >= p.estreia[0] && num <= p.estreia[1];
    const esperadas = [];
    const vistas = new Set();
    for (const e of entradas) {
      if (estreia(e.num) && !vistas.has(e.num)) { vistas.add(e.num); esperadas.push(e.num); } else if (ehVersaoPropria(e) || mudaNaCarta(e)) esperadas.push(e.codigo);
    }
    assert.deepEqual(doSet.map((c) => c.number), esperadas, setId);
    tamanho[setId] = doSet.length;
    for (const c of doSet) {
      assert.equal(c.setTotal, doSet.length, c.id);
      assert.equal(c.setJp, p.name, c.id);
      assert.equal(c.setReleaseDate, p.data, c.id);
      assert.equal(c.id, `nrt-dc-${c.number.toLowerCase()}`);
      assert.equal(c.setLogo, "/assets/games/game_naruto_datacarddass.webp", c.id);
    }
    for (const e of entradas.filter((x) => (ehVersaoPropria(x) || mudaNaCarta(x)) && !estreia(x.num))) {
      const versao = porId.get(`nrt-dc-${e.codigo.toLowerCase()}`);
      const original = porId.get(`nrt-dc-${e.num.toLowerCase()}`);
      assert.ok(versao && original, e.codigo);
      assert.equal(versao.setId, setId, e.codigo);
      assert.equal(versao.nameJp, e.name, e.codigo);
      assert.equal(versao.name, original.name, e.codigo);
      assert.equal(versao.rarity, e.rarity || "", e.codigo);
      assert.notEqual(original.setId, setId, e.codigo);
      if (mudaNaCarta(e)) {
        // Só o holo muda e a lista oficial mostra a imagem da original: a
        // versão usa a mesma, sem arquivo próprio.
        assert.equal(versao.image, original.image, e.codigo);
        continue;
      }
      // A versão tem a imagem DELA; a original segue no set em que estreou, com a dela.
      assert.equal(versao.image, `/assets/cards/naruto/nrt-dc-${e.codigo.toLowerCase()}.webp`);
      assert.ok(existsSync(new URL(`..${versao.image}`, import.meta.url)), `${versao.image} não está no repositório`);
      assert.notEqual(original.image, versao.image, e.codigo);
    }
    // Duas fontes independentes: onde o volume tem fonte de raridade, a que
    // ela dá às ESTREIAS é a que o catálogo já tinha.
    for (const e of entradas.filter((x) => estreia(x.num) && x.rarity)) assert.equal(porId.get(`nrt-dc-${e.num.toLowerCase()}`).rarity, e.rarity, e.num);
  }
  // O 第２弾 fica com 25 das 41 linhas (16 voltam iguais: mesma carta física);
  // os outros têm a lista oficial inteira — o 第３弾 com as 41 desde a
  // auditoria de 02/12/2026 (as duas de holo trocado).
  assert.deepEqual(tamanho, {
    "nrt-dc-s01": 50, "nrt-dc-s02": 25, "nrt-dc-s03": 41, "nrt-dc-s04": 45, "nrt-dc-s05": 41,
    "nrt-dc-s06": 42, "nrt-dc-s07": 45, "nrt-dc-s08": 43, "nrt-dc-s09": 42, "nrt-dc-s10": 50
  });
  // As duas de holo do 第３弾 são carta do 第３弾 com o código da página
  // (DN-051T); a estreia segue no 第２弾 com o número de sempre.
  for (const num of ["DN-051", "DN-052"]) {
    const holo = porId.get(`nrt-dc-${num.toLowerCase()}t`);
    assert.equal(holo.setId, "nrt-dc-s03", num);
    assert.equal(holo.number, `${num}T`);
    assert.ok(!porId.has(`nrt-dc-${num.toLowerCase()}t3`));
    assert.equal(porId.get(`nrt-dc-${num.toLowerCase()}`).setId, "nrt-dc-s02");
  }
  // As DN-136–140 estreiam na folha combo 2 e seguem com o id de sempre.
  for (const n of [136, 137, 138, 139, 140]) {
    assert.equal(porId.get(`nrt-dc-dn-${n}`).setId, "nrt-dc-s07");
    assert.ok(!porId.has(`nrt-dc-dn-${n}tc2`));
  }
});

// ── Auditoria de 02/12/2026 ─────────────────────────────────────────────────
// Cartas que nenhuma lista oficial capturada tem, confirmadas por foto com o
// código legível (data/vintage/naruto-dc-complemento.json). Entraram sem imagem
// (as fotos dos anúncios serviram só de prova) e a ganharam em 24/12/2026, com
// a decisão do Fernando de aceitar foto de anúncio em carta sem imagem nenhuma.
test("complemento da auditoria: cada carta no catálogo, no set certo, com a prova e com a procedência da foto", async () => {
  const comp = JSON.parse(readFileSync(new URL("../data/vintage/naruto-dc-complemento.json", import.meta.url), "utf8"));
  const lojas = JSON.parse(readFileSync(new URL("../data/vintage/imagens-lojas.json", import.meta.url), "utf8"));
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const porNumero = new Map(cards.filter((c) => /^nrt-(nf|nx)-/.test(c.id)).map((c) => [c.number, c]));
  const setEsperado = {
    "NX-CAM001": "nrt-nx-s21", "NX-CAM002": "nrt-nx-s21", "NX-CAM003": "nrt-nx-s21", "NX-191": "nrt-nx-s21",
    "NX-SPII": "nrt-nx-s23", "NXP-CD1": "nrt-nx-s17", "JF-2010": "nrt-nx-s17", "NFP-021": "nrt-nf-s04"
  };
  assert.deepEqual(comp.cartas.map((c) => c.num).sort(), Object.keys(setEsperado).sort());
  // Nenhuma repete número que as outras fontes já dão (o sync não sobrescreve).
  const outras = new Set([...snap.formation, ...snap.cross].map((c) => c.num));
  for (const c of comp.cartas) {
    assert.ok(!outras.has(c.num), `${c.num} já está na lista oficial`);
    assert.ok(c.evidencia && c.fontes.length, `${c.num} sem evidência`);
    const carta = porNumero.get(c.num);
    assert.ok(carta, `${c.num} fora do catálogo`);
    assert.equal(carta.setId, setEsperado[c.num], c.num);
    assert.equal(carta.nameJp, c.name, c.num);
    assert.equal(carta.image, `/assets/cards/naruto/${carta.id}.webp`, c.num);
    assert.equal(lojas[carta.id]?.lista, "naruto-data-carddass", `${c.num} sem procedência`);
  }
  // NX-191 e NX-190 são duas cartas do 卑留呼; a 191 é SR pelo nao-yoshi.
  assert.equal(porNumero.get("NX-190").nameJp, "卑留呼");
  assert.equal(porNumero.get("NX-191").rarity, "SR");
  // O 第4章: 50 da faixa + as quatro da campanha; só a NX-172 segue sem carta.
  const quarto = cards.filter((c) => c.setId === "nrt-nx-s21");
  assert.equal(quarto.length, 53);
  assert.ok(quarto.every((c) => c.setTotal === 54));
  assert.ok(!porNumero.has("NX-172"));
  // As três SP do 10周年 juntas no 第5章.
  assert.deepEqual(cards.filter((c) => /^NX-SP/.test(c.number)).map((c) => [c.number, c.setId]).sort(),
    [["NX-SPI", "nrt-nx-s23"], ["NX-SPII", "nrt-nx-s23"], ["NX-SPIII", "nrt-nx-s23"]]);
});

// ── Auditoria da Mission (02/12/2026) ───────────────────────────────────────
// A lista oficial inteira da Mission (`mission` no snapshot): o nome das NM
// vinha do noihjp, que em 6 cartas junta ao nome o personagem da Ｗ, o
// segundo código de barras da mesma carta física. A Bandai chama a carta só
// pelo principal.
const LINHA_MISSION = `<tr><td colspan="7" class="m_font_wb">● 特別任務の章</td></tr>
<tr><td rowspan="5" bgcolor="#006DB8" class="s_font_wb" nowrap>NM-199</td>
<td rowspan="3"><strong><a href="javascript:;" onclick="MM_openBrWindow('pop_card.php?card_id=NM-199')">日向ネジ</a></strong></td>
<td><span class="s_font"> 3 </span></td><td colspan="2"><span class="s_font">疾走!近道、抜け道、回り道?</span></td><td>特別任務の章</td></tr>
<tr><td><span class="s_font">八卦・三百六十一式</span></td><td><span class="s_font"> 8200 </span></td><td><span class="s_font">ガイ</span></td><td class="s_font">メイン&amp;サポート</td></tr>
<tr><td><span class="s_font">精神集中</span></td><td colspan="3" class="s_font">戦闘前、無条件で体力が1500増加する。</td></tr>
<tr><td rowspan="2"><strong><a href="javascript:;">テンテン<br>(疾風伝)</a></strong></td><td><span class="s_font">操具・天鋼災</span></td><td><span class="s_font">6400</span></td><td><span class="s_font">リー</span></td><td class="s_font">ナルティメットミッションサポート専用</td></tr>
<tr><td><span class="s_font">効果解除</span></td><td colspan="3" class="s_font">体力が10%以下になったら、1回だけ自分にかかっている相手の特殊効果が無くなる。</td></tr>
<tr><td rowspan="3" bgcolor="#006DB8" class="s_font_wb" nowrap>NC-025</td>
<td rowspan="3"><strong><a href="javascript:;">うずまきナルト<br>（疾風伝）</a></strong></td><td></td><td colspan="2"></td><td>自販機</td></tr>
<tr><td>うずまきナルト連弾</td><td>3100</td><td>自来也</td><td>ナルティメットミッションサポート専用</td></tr>
<tr><td>体力強化</td><td colspan="3">戦闘前、味方のメインキャラがサスケのとき、体力が2500増える。</td></tr>
</table><table><tr><td>rodapé</td><td>© BANDAI</td></tr></table>`;

test("Mission: a carta com a Ｗ vira UMA linha, com o verso dentro; carta só de suporte sem nível", () => {
  const [nm, nc] = parseMission(LINHA_MISSION);
  assert.equal(nm.num, "NM-199");
  assert.equal(nm.name, "日向ネジ");
  assert.equal(nm.nivel, "3");
  assert.equal(nm.poder, 8200);
  assert.equal(nm.classe, "メイン&サポート");
  assert.equal(nm.efeito, "精神集中");
  assert.deepEqual(nm.verso && [nm.verso.name, nm.verso.ougi, nm.verso.poder], ["テンテン(疾風伝)", "操具・天鋼災", 6400]);
  // Sem a Ｗ, o rodapé da página não entra como verso.
  assert.equal(nc.num, "NC-025");
  assert.equal(nc.name, "うずまきナルト(疾風伝)");
  assert.equal(nc.nivel, "");
  assert.equal(nc.verso, undefined);
  assert.equal(parseMission(LINHA_MISSION).length, 2);
});

test("snapshot da Mission: as 291 cartas das sete páginas, no set do catálogo", async () => {
  assert.equal(PAGINAS_MISSION.length, 7);
  const porSet = {};
  for (const c of snap.mission) porSet[c.seq] = (porSet[c.seq] || 0) + 1;
  assert.deepEqual(porSet, { 11: 50, 12: 42, 13: 44, 14: 51, 15: 50, 16: 22, 18: 32 });
  // A cardlist_cc relista 16 NM dos capítulos: ficam só nos capítulos.
  assert.ok(snap.mission.filter((c) => c.seq === 18).every((c) => /^NC-/.test(c.num)));
  assert.equal(new Set(snap.mission.map((c) => c.num)).size, 291);
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const porNumero = new Map(cards.filter((c) => /^nrt-dc-s1[1-68]$/.test(c.setId)).map((c) => [c.number, c]));
  assert.equal(porNumero.size, 291);
  for (const o of snap.mission) {
    const c = porNumero.get(o.num);
    assert.ok(c, `${o.num} fora do catálogo`);
    assert.equal(c.setId, `nrt-dc-s${o.seq}`, o.num);
    // O nome da Bandai. As DMP-012/013 se chamam "？？？？？" na lista (o
    // personagem só aparece na carta) e ficam assim, sem nameJp.
    assert.equal(c.nameJp || c.name, o.name, o.num);
  }
  // Nenhum nome com o personagem da Ｗ entre colchetes.
  assert.ok(![...porNumero.values()].some((c) => /【/.test(c.nameJp || c.name)));
  assert.equal(porNumero.get("NM-199").name, "Neji Hyuga");
});

// As três DMP-000 da Mission são as mesmas cartas físicas das DNP-030 do Card
// Battle: mesma distribuição (Jump Festa 2007, 4連勝, guia 巻之二), e a imagem
// oficial da DNP-030 é a carta no layout da Mission, com o 奥義, o efeito e os
// números (1600/100/1800) que a lista e a página de detalhe da DMP-000 dão.
test("DMP-000/J/S: a imagem oficial da DNP-030/J/S, a mesma carta com os dois códigos", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const porId = new Map(cards.map((c) => [c.id, c]));
  for (const s of ["", "j", "s"]) {
    const dmp = porId.get(`nrt-dc-dmp-000${s}`);
    assert.equal(dmp.image, `/assets/cards/naruto/nrt-dc-dmp-000${s}.webp`);
    assert.deepEqual(readFileSync(new URL(`../assets/cards/naruto/nrt-dc-dmp-000${s}.webp`, import.meta.url)),
      readFileSync(new URL(`../assets/cards/naruto/nrt-dc-dnp-030${s}.webp`, import.meta.url)));
    // As duas seguem no catálogo, cada uma no set dela (ids preservados).
    assert.equal(dmp.setId, "nrt-dc-s16");
    assert.equal(porId.get(`nrt-dc-dnp-030${s}`).setId, "nrt-dc-s17");
  }
  const o = snap.mission.find((c) => c.num === "DMP-000");
  assert.deepEqual([o.ougi, o.poder, o.efeito], ["影分身の術", 2500, "対ネジ"]);
  assert.match(snap.cardBattlePromos.find((c) => c.num === "DNP-030").origem, /ジャンプフェスタ2007/);
  assert.match(o.recolhido, /ジャンプフェスタ2007/);
});

// Auditoria da Mission (02/12/2026): 88 cartas sem imagem ganharam a foto do
// Suruga-ya (regra de 28/11), com o código achado pelo anúncio do Yahoo ou
// pela ordem dos códigos da loja e cada foto conferida pelo impresso. As
// quatro que sobraram (NM-023, NM-188, DMP-011, DMP-014) vieram em 24/12/2026.
test("Mission: as 291 com imagem", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const porId = new Map(cards.map((c) => [c.id, c]));
  for (const o of snap.mission) {
    const c = porId.get(`nrt-dc-${o.num.toLowerCase()}`);
    const arquivo = new URL(`../assets/cards/naruto/${c.id}.webp`, import.meta.url);
    assert.equal(c.image, `/assets/cards/naruto/${c.id}.webp`, o.num);
    assert.ok(existsSync(arquivo), o.num);
  }
  assert.equal(snap.mission.length, 291);
});

// A checklist da Bandai traz a arte da NF-189 na célula da NF-139, e o recorte
// de 04/11 copiou o erro. A imagem de hoje é a foto do Suruga-ya, com o nome
// デイダラ impresso na carta.
test("imagem errada da checklist: a NF-139 (デイダラ) não volta a ter a arte da NF-189 (干柿鬼鮫)", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const lojas = JSON.parse(readFileSync(new URL("../data/vintage/imagens-lojas.json", import.meta.url), "utf8"));
  const nf139 = cards.find((c) => c.id === "nrt-nf-nf-139");
  assert.equal(nf139.nameJp, "デイダラ");
  assert.equal(nf139.image, "/assets/cards/naruto/nrt-nf-nf-139.webp");
  assert.match(lojas["nrt-nf-nf-139"].anuncio, /suruga-ya\.jp\/product\/detail\/GL344271$/);
});

// ── As que faltavam (24/12/2026) ────────────────────────────────────────────
// Foto de anúncio (Suruga-ya, Mercari, Yahoo) nas cartas do arcade que não
// tinham imagem nenhuma. As que sobram estão listadas aqui: carta que perder a
// imagem num sync, ou nova sem imagem, aparece neste teste.
test("Data Carddass: só estas seguem sem imagem, e cada foto de anúncio tem procedência", async () => {
  const SEM = ["NFF-005", "NFF-006", "NFF-014", "NFF-016", "NFF-018", "NFP-USJ1"];
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const lojas = JSON.parse(readFileSync(new URL("../data/vintage/imagens-lojas.json", import.meta.url), "utf8"));
  const arcade = cards.filter((c) => /^nrt-(dc|nf|nx)-/.test(c.id));
  assert.deepEqual(arcade.filter((c) => !c.image).map((c) => c.number).sort(), SEM);
  const porId = new Map(arcade.map((c) => [c.id, c]));
  const leva = Object.entries(lojas).filter(([, v]) => v.lista === "naruto-data-carddass");
  assert.equal(leva.length, 133);
  for (const [id, v] of leva) {
    assert.equal(porId.get(id)?.image, `/assets/cards/naruto/${id}.webp`, id);
    assert.ok(existsSync(new URL(`../assets/cards/naruto/${id}.webp`, import.meta.url)), id);
    assert.match(v.anuncio, /^https:\/\//, id);
    assert.match(v.foto, /^https:\/\//, id);
  }
});

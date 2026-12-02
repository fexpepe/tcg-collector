// Data Carddass NARUTO — Card Battle e Mission (scripts/lib/
// naruto-datacarddass.mjs). O caso é o de 02/11/2026: o noihjp dá o título
// "第１弾" à página do 第2弾 e vice-versa, e como a carta é do set em que
// estreou, o 第１弾 publicado tinha DN-051–065 e o 第２弾 só as sobras do
// DN-001–050. O 第1弾 é DN-001–050 inteiro (cardcheckbox e hinokunian).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PAGES, estreias, estreiasForaDaFaixa, montaVolume, ehVersaoPropria, mudaNaCarta, dataDoSet, PROMO_MISSION, parsePromoMission } from "../scripts/lib/naruto-datacarddass.mjs";
import { CAPITULOS } from "../scripts/lib/naruto-dc-capitulos.mjs";
import { readGlobalVar } from "../scripts/lib/sync-common.mjs";

const snap = JSON.parse(readFileSync(new URL("../data/vintage/naruto-datacarddass.json", import.meta.url), "utf8"));
const faixa = (prefixo, de, ate) => Array.from({ length: ate - de + 1 }, (_, i) => `${prefixo}-${String(de + i).padStart(3, "0")}`);
const codigos = (cartas) => cartas.map((c) => c.code || c.number).sort();

test("faixas oficiais contíguas em cada título, na ordem das páginas", () => {
  assert.deepEqual(PAGES.map((p) => p.seq), Array.from({ length: PAGES.length }, (_, i) => i + 1));
  assert.equal(new Set(PAGES.map((p) => p.page)).size, PAGES.length, "página repetida");
  const fim = {}; // prefixo -> último número da faixa anterior
  for (const { name, estreia } of PAGES) {
    if (!estreia) continue;
    const [[p, de], [p2, ate]] = estreia.map((c) => [c.split("-")[0], Number(c.split("-")[1])]);
    assert.equal(p, p2, `${name}: faixa com dois prefixos`);
    assert.equal(de, (fim[p] || 0) + 1, `${name}: buraco ou sobreposição antes de ${estreia[0]}`);
    assert.ok(ate >= de);
    fim[p] = ate;
  }
  assert.deepEqual(fim, { DN: 249, NM: 237 });
});

test("o 第1弾 é DN-001–050 inteiro e o 第2弾 estreia DN-051–065", () => {
  const [primeiro, segundo] = estreias(snap.sets);
  assert.equal(primeiro.set.name, "ナルティメットカードバトル 第１弾");
  assert.deepEqual(codigos(primeiro.estreias), faixa("DN", 1, 50));
  assert.equal(segundo.set.name, "ナルティメットカードバトル 第２弾");
  assert.deepEqual(codigos(segundo.estreias), faixa("DN", 51, 65));
});

test("snapshot: nome e ordem das páginas, e nenhuma estreia fora da faixa", () => {
  const porSeq = new Map(PAGES.map((p) => [p.seq, p.name]));
  for (const s of snap.sets) assert.equal(s.name, porSeq.get(s.seq), `seq ${s.seq} com nome de outra página`);
  assert.deepEqual(estreiasForaDaFaixa(snap.sets), []);
});

test("a trava pega o título trocado da fonte", () => {
  // O snapshot como era até 02/11/2026: a 01.php do noihjp no seq 1.
  const [a, b, ...resto] = snap.sets;
  const trocado = [{ ...a, cards: b.cards }, { ...b, cards: a.cards }, ...resto];
  const fora = estreiasForaDaFaixa(trocado);
  assert.ok(fora.includes("ナルティメットカードバトル 第１弾: DN-051"));
  assert.ok(fora.includes("ナルティメットカードバトル 第２弾: DN-005"));
  assert.equal(fora.length, 15 + 24);
});

test("catálogo versionado: DN-001–050 no nrt-dc-s01 (第１弾) e DN-051–065 no s02", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const doSet = (setId) => cards.filter((c) => c.setId === setId);
  const s01 = doSet("nrt-dc-s01");
  assert.deepEqual(codigos(s01), faixa("DN", 1, 50));
  // Sem "Data Carddass — " na frente desde o contrato 7 do docs/CATALOGO.md.
  // O `set` é o inglês desde 14/11/2026 (translate-naruto-names.mjs traduz o
  // set como já traduzia a carta); o nome da fonte fica no `setJp`.
  for (const c of s01) {
    assert.equal(c.set, "Narutimate Card Battle — Vol. 1");
    assert.equal(c.setJp, "ナルティメットカードバトル 第１弾");
    assert.equal(c.setTotal, 50);
  }
  // Desde 01/12/2026 o set do 第２弾 tem também as 10 cartas do 第１弾 que
  // voltaram nele com desenho novo (DN-002T2…): as ESTREIAS seguem as 15.
  const s02 = doSet("nrt-dc-s02");
  assert.deepEqual(codigos(s02.filter((c) => /^DN-\d{3}$/.test(c.number))), faixa("DN", 51, 65));
  for (const c of s02) {
    assert.equal(c.set, "Narutimate Card Battle — Vol. 2");
    assert.equal(c.setJp, "ナルティメットカードバトル 第２弾");
    assert.equal(c.setTotal, 25);
  }
  // Id de carta não muda com a correção: nrt-dc-<código>.
  for (const c of [...s01, ...s02]) assert.equal(c.id, `nrt-dc-${c.number.toLowerCase()}`);
});

// Data curada por página (02/11/2026): até aqui o sync gravava "" e a tela
// dizia "Data de lançamento: N/A". Fonte: o 発売日 do cardcheckbox.
test("datas: dia válido em toda página e crescentes na ordem do seq", () => {
  let anterior = "";
  for (const { name, data } of PAGES) {
    assert.match(data, /^\d{4}-\d{2}-\d{2}$/, `${name}: data fora do AAAA-MM-DD`);
    assert.equal(new Date(`${data}T00:00:00Z`).toISOString().slice(0, 10), data, `${name}: dia que não existe`);
    assert.ok(data > anterior, `${name}: ${data} não vem depois de ${anterior}`);
    anterior = data;
  }
  // Os dois primeiros títulos do arcade vêm antes do terceiro (Formation).
  assert.ok(anterior < CAPITULOS.nf[0].data, "a Mission termina depois do 第1章 da Formation");
  // As âncoras da régua: 下旬 = 25, 中旬 = 15, 上旬 = 5, e o dia do 確認 vence o 旬.
  assert.equal(dataDoSet(1), "2005-10-25"); // 第1弾: 2005年10月下旬
  assert.equal(dataDoSet(2), "2005-12-15"); // 第2弾: 2005年12月中旬
  assert.equal(dataDoSet(8), "2006-08-05"); // 第6弾: 2006年8月上旬
  assert.equal(dataDoSet(11), "2007-02-23"); // 第1章: 2007年2月下旬(…2月23日 確認)
  assert.equal(dataDoSet(99), "");
});

test("catálogo versionado: toda carta do Card Battle e da Mission com a data do set", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const dc = cards.filter((c) => /^nrt-dc-s\d+$/.test(c.setId));
  assert.ok(dc.length > 400, "o Data Carddass sumiu do catálogo");
  for (const c of dc) assert.equal(c.setReleaseDate, dataDoSet(Number(c.setId.slice(8))), `${c.id} (${c.setId})`);
});

// ── Promos da Mission (04/11/2026) ──────────────────────────────────────────
// A DMP-000 é o PSA do Fernando ("2006 DCD NARUTO SHIPPUDEN #000 ... PR-TNMT
// PARTICIPATION"), que não tinha onde ser cadastrado. Fonte: a promocard.shtml
// oficial, no Wayback (PROMO_MISSION na lib).
test("promos da Mission: o parser lê código, nome, missão e origem da lista oficial", () => {
  // Recorte da estrutura real (a carta tem frente e verso — o "（疾風伝）" —
  // e só a frente vira carta; a variante J vem sem o 入手方法).
  const linha = (code, nome, lv, missao, origem) => `
    <tr>
      <td rowspan="5" bgcolor="#006DB8" class="s_font_wb" align="center" nowrap>${code}</td>
      <td rowspan="3" bgcolor="#EEFFFF"><strong><a href="javascript:;" onclick="MM_openBrWindow('http://www.carddas.com/naruto/mission/cardlist/carddata/${code}_p.html','skill')">${nome}</a></strong></td>
      <td bgcolor="#EEFFFF" align="center" nowrap>${lv}</td>
      <td colspan="2" bgcolor="#EEFFFF" nowrap>${missao}</td>
      <td bgcolor="#EEFFFF" align="left" class="s_font">${origem}</td>
    </tr>
    <tr><td bgcolor="#EEFFFF" align="center" nowrap>影分身の術</td><td bgcolor="#EEFFFF" align="center" nowrap class="s_font">メイン＆サポート</td></tr>
    <tr><td rowspan="2" bgcolor="#FFFFEE" nowrap><strong><a href="javascript:;">うずまきナルト<br>（疾風伝）</a></strong></td></tr>`;
  const html = linha("DMP-000", "うずまきナルト", "Lv2", "探索！　ウワサの人物！", "ジャンプフェスタ2007、公認大会参加賞2007など")
    + linha("DMP-000J", "うずまきナルト", "Lv2", "探索！　ウワサの人物！", "")
    + linha("DMP-012", "？？？？？", "Lv3", "突破！　残された脱出ルート", "週刊少年ジャンプ2007年2月19日号付録（終了しました）");
  assert.deepEqual(parsePromoMission(html), [
    { code: "DMP-000", name: "うずまきナルト", missao: "Lv2 探索！ ウワサの人物！", origem: "ジャンプフェスタ2007、公認大会参加賞2007など" },
    { code: "DMP-000J", name: "うずまきナルト", missao: "Lv2 探索！ ウワサの人物！", origem: "" },
    { code: "DMP-012", name: "？？？？？", missao: "Lv3 突破！ 残された脱出ルート", origem: "週刊少年ジャンプ2007年2月19日号付録（終了しました）" }
  ]);
  assert.deepEqual(parsePromoMission(""), []);
});

test("promos da Mission: o snapshot tem a lista oficial inteira, sem buraco", () => {
  const promos = JSON.parse(readFileSync(new URL("../data/vintage/naruto-dc-promos.json", import.meta.url), "utf8"));
  assert.equal(promos.captura, PROMO_MISSION.captura);
  const esperado = ["CAN-001", "DMP-000", "DMP-000J", "DMP-000S", ...faixa("DMP", 1, 18)];
  assert.deepEqual(promos.cards.map((c) => c.code), esperado);
  for (const c of promos.cards) assert.ok(c.name, `${c.code} sem nome`);
  const dmp000 = promos.cards.find((c) => c.code === "DMP-000");
  assert.equal(dmp000.name, "うずまきナルト");
  assert.match(dmp000.origem, /公認大会参加賞/);
});

test("promos da Mission no catálogo: set nrt-dc-s16, id pelo código, CAN-001 com o id novo", async () => {
  const cards = await readGlobalVar(new URL("../data/naruto/cards.js", import.meta.url), "TCG_CARDS");
  const promo = cards.filter((c) => c.setId === "nrt-dc-s16");
  assert.equal(promo.length, 22);
  for (const c of promo) {
    assert.equal(c.id, `nrt-dc-${c.number.toLowerCase()}`);
    // O sync grava o nome da fonte; o passo de tradução o leva pro `setJp`.
    assert.equal(c.setJp, PROMO_MISSION.name);
    assert.equal(c.set, "Narutimate Mission — Promotional Cards");
    assert.equal(c.setTotal, 22);
    assert.equal(c.setReleaseDate, "2006-12");
    assert.equal(c.rarity, "P");
    assert.equal(c.vintageLine, "dc");
  }
  // J e S são cartas próprias, com o código impresso delas.
  for (const id of ["nrt-dc-dmp-000", "nrt-dc-dmp-000j", "nrt-dc-dmp-000s"]) assert.ok(promo.some((c) => c.id === id), id);
  // O nome do set é a chave dele no Naruto: não pode repetir o de outro setId.
  assert.ok(!cards.some((c) => c.set === PROMO_MISSION.name && c.setId !== "nrt-dc-s16"));
  // A CAN-001 que o Suruga-ya punha na Formation: id novo, imagem curada junto,
  // e o velho fora do catálogo, com de-para pra conta de quem marcou.
  const can = promo.find((c) => c.number === "CAN-001");
  assert.equal(can.id, "nrt-dc-can-001");
  assert.equal(can.image, "/assets/cards/naruto/nrt-dc-can-001.webp");
  assert.ok(!cards.some((c) => c.id === "nrt-nf-can-001" || c.setId === "nrt-nf-s02"));
  const merges = JSON.parse(readFileSync(new URL("../data/card-id-merges.json", import.meta.url), "utf8"));
  assert.equal(merges.cards["nrt-nf-can-001"], "nrt-dc-can-001");
  assert.ok(merges.sets.some((s) => s.from === "nrt-nf-s02" && s.to === "nrt-dc-s16"));
});

// ── O volume inteiro (01/12/2026) ───────────────────────────────────────────
// Carta que volta num 弾 com página própria na lista oficial (DN-001T3) é
// carta do volume; a que volta com a página da original segue na estreia.
test("volume inteiro: a versão própria entra na ordem da lista, a relistagem simples não", () => {
  const carta = (number) => ({ id: `nrt-dc-${number.toLowerCase()}`, number });
  const doSet = [carta("DN-066"), carta("DN-067"), carta("DN-999")];
  const entradas = [
    { num: "DN-001", codigo: "DN-001T3" }, // desenho novo: carta do volume
    { num: "DN-051", codigo: "DN-051T" }, // só o holo muda, página da original: fica no set de estreia
    { num: "DN-066", codigo: "DN-066T" }, // estreia
    { num: "DN-062", codigo: "DN-062T3" },
    { num: "DN-067", codigo: "DN-067T" }
  ];
  assert.deepEqual(entradas.map(ehVersaoPropria), [true, false, false, true, false]);
  const completo = montaVolume(doSet, entradas, (e) => carta(e.codigo));
  // DN-999: estreia que a lista não traz não some, vai pro fim.
  assert.deepEqual(completo.map((c) => c.number), ["DN-001T3", "DN-066", "DN-062T3", "DN-067", "DN-999"]);
  assert.equal(completo[1], doSet[0], "a estreia é a mesma carta, não uma cópia");
  // Sem lista do volume, o set fica como estava.
  assert.deepEqual(montaVolume(doSet, [], () => null), doSet);
  assert.deepEqual(montaVolume(doSet, undefined, () => null), doSet);
});

// Auditoria de 02/12/2026: a "ホロ柄変更再録" usa a página da original, mas a
// nota da lista oficial diz que o holo mudou — outra impressão, carta do
// volume. O "再録" simples segue sendo a mesma carta.
test("volume inteiro: holo trocado com a página da original vira carta do volume", () => {
  const carta = (number) => ({ id: `nrt-dc-${number.toLowerCase()}`, number });
  const entradas = [
    { num: "DN-001", codigo: "DN-001T", nota: "2弾（再録）" },
    { num: "DN-051", codigo: "DN-051T", nota: "3弾（ホロ柄変更再録）" },
    { num: "DN-047", codigo: "DN-047T3", nota: "3弾（箔押し柄変更再録）" },
    { num: "DN-066", codigo: "DN-066T", nota: "3弾" }
  ];
  assert.deepEqual(entradas.map(mudaNaCarta), [false, true, false, false]);
  const completo = montaVolume([carta("DN-066")], entradas, (e) => carta(e.codigo));
  assert.deepEqual(completo.map((c) => c.number), ["DN-051T", "DN-047T3", "DN-066"]);
});

test("volume inteiro: folha combo — estreia com código de folha, a mesma carta em duas folhas e set sem estreia", () => {
  const carta = (number) => ({ id: `nrt-dc-${number.toLowerCase()}`, number });
  // A スペシャルコンボシート２: as DN-136–140 estreiam nela e só existem como
  // TC2; a DN-025 vem em duas folhas (TC2 e TCb).
  const doSet = [carta("DN-136"), carta("DN-137")];
  const folha2 = [
    { num: "DN-022", codigo: "DN-022TC2" },
    { num: "DN-025", codigo: "DN-025TC2" },
    { num: "DN-136", codigo: "DN-136TC2" }, // estreia: é a nrt-dc-dn-136, não uma versão
    { num: "DN-137", codigo: "DN-137TC2" },
    { num: "DN-025", codigo: "DN-025TCb" },
    { num: "DN-025", codigo: "DN-025TCb" } // código repetido na lista não vira duas cartas
  ];
  const completo = montaVolume(doSet, folha2, (e) => carta(e.codigo));
  assert.deepEqual(completo.map((c) => c.number), ["DN-022TC2", "DN-025TC2", "DN-136", "DN-137", "DN-025TCb"]);
  assert.equal(completo[2], doSet[0]);
  // A 1ª folha não tem estreia nenhuma: o set nasce só das versões (TJ e TK).
  const folha1 = [{ num: "DN-002", codigo: "DN-002TJ" }, { num: "DN-039", codigo: "DN-039TJ" }, { num: "DN-002", codigo: "DN-002TK" }];
  assert.deepEqual(montaVolume([], folha1, (e) => carta(e.codigo)).map((c) => c.id), ["nrt-dc-dn-002tj", "nrt-dc-dn-039tj", "nrt-dc-dn-002tk"]);
});

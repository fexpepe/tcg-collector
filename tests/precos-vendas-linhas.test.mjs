// Leitor de título das linhas vintage varridas em 2026-12-26 (linhas.js): os
// casos são títulos que apareceram na coleta, e cada um já deu, ou daria, preço
// na carta errada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { carregaNucleo, exportaVarredura, leituraDaFoto, preparaColeta } from "../scripts/precos-vendas/exporta.mjs";
import { escolhePelaCor } from "../scripts/precos-vendas/fotos.mjs";
import { JOGOS_DO_PREFIXO } from "../scripts/precos-vendas.mjs";

const N = await carregaNucleo();
const LISTAS = {
  dbsb: ["dbsb", "dbc-", "dbc-sb*"], dbva: ["dbva", "dbc-", "dbc-va*"], dbbw: ["dbbw", "dbc-", "dbc-bw*"],
  nrtscg: ["naruto", "nrt-", "nrt-scg-*"], sdg: ["gcd", "gcd-", "--todos-menos", "x"], seiya: ["seiya", "ss-", "--todos-menos", "x"],
  seiyacr: ["seiyacr", "sscr-", "--todos-menos", "x"], cdm: ["cdm", "cdm-", "--todos-menos", "x"],
  fma: ["fma", "fma-", "--todos-menos", "x"], pcda: ["pcda", "pcda-", "--todos-menos", "x"],
  op2002: ["onepiece", "op2002-", "--todos-menos", "x"], gw: ["gw", "gw-", "--todos-menos", "x"],
  pcd: ["pcd", "pcd-", "--todos-menos", "x"], seiyatc: ["seiyatc", "sstc-", "--todos-menos", "x"],
  narutotc: ["narutotc", "ntc-", "--todos-menos", "x"],
  // Quatro séries, cada uma com o seu prefixo de id: a chave é o id inteiro.
  mbc: ["mbc", "", "--todos-menos", "x"]
};
const feitas = {};
function coleta(perfil) {
  if (feitas[perfil]) return feitas[perfil];
  const json = execFileSync(process.execPath, ["scripts/precos-vendas/lista.mjs", ...LISTAS[perfil], "--perfil", perfil, "--nome", perfil], { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] });
  const lista = N.leLista(json);
  return (feitas[perfil] = { lista, S: preparaColeta(N, lista) });
}
// As cartas que levam a venda avulsa daquele título.
const levam = (perfil, titulo) => { const { S } = coleta(perfil); return Array.from(S.cartasDo(titulo)).filter((c) => S.classifica(titulo, c).b === "r").map((c) => c.k); };
const confere = (perfil, casos) => { for (const [titulo, ...ks] of casos) assert.deepEqual(levam(perfil, titulo), ks, titulo); };

test("linhas: Super Battle, o número de cada jeito e o que não é número", () => {
  confere("dbsb", [
    ["【状態A】ドラゴンボールカードダス スーパーバトル No.25 怒りのタックル 1991年", "sb01-25"],
    ["ドラゴンボールZ カードダス スーパーバトル 第5弾180 クリリン くらえ元気玉!!", "sb05-180"],
    // Três dígitos: pelo título vale o número; quem desmente o nome é a foto.
    ["ドラゴンボールZ スーパーバトル 294 孫悟空", "sb07-294"],
    // O zero na frente é outra carta: a "01" do 第20弾 não é a "1".
    ["ドラゴンボール カードダス スーパーバトル No.1 孫悟空 1991年", "sb01-1"],
    ["ドラゴンボール スーパーバトル カード 第16弾661〜669"],
    ["ドラゴンボール カードダス スーパーバトル 特別弾 No.82 超サイヤ人4ゴジータ"],
    ["ドラゴンボールZ カードダス スーパーバトル No.12 1996年 トランクス"],
    ["ドラゴンボールGT スーパーバトルカード258グッドバイ！"],
    ["ドラゴンボールZ スーパーバトル 人造人間18号"]
  ]);
});

test("linhas: Visual Adventure, os sets de mesmo número", () => {
  confere("dbva", [
    ["ドラゴンボール カードダス ビジュアルアドベンチャー No.85 神龍に乗って 1991年製", "va03-85"],
    ["ドラゴンボール カードダス ビジュアルアドベンチャー スペシャル 35 1993年", "va06-35"],
    ["95年 ドラゴンボール ビジュアルアドベンチャー 253 奇想天外な冒険", "va08-253"],
    ["ドラゴンボール ビジュアルアドベンチャー NO.66 71 1991年製"]
  ]);
});

test("linhas: Barcode Wars não leva o キャラクターズコレクション de 1994", () => {
  confere("dbbw", [
    ["ドラゴンボール カードダス スーパーバーコードウォーズ No.65 1993年", "bw02-65"],
    ["ドラゴンボールZ カードダス キャラクターズコレクション 65 超サイヤ人ベジータ キラ 1994年 旧スーパーバーコードウォーズ"]
  ]);
});

test("linhas: NARUTO 疾風伝, o código por inteiro e o número só com o nome", () => {
  confere("nrtscg", [
    ["NARUTO 疾風伝 カードゲーム うちはイタチ PR忍伝-7 プロモ 非売品", "scg-pr-nin-007"],
    ["NARUTO 疾風伝 カードゲーム 日向ヒナタ 245", "scg-nin-245"],
    // Palavra-chave no fim do título, e carta com o nome de uma série.
    ["NARUTO 疾風伝 カードゲーム 忍伝-176 うちはイタチ ナルティメット データカードダス", "scg-nin-176"],
    ["NARUTO -ナルト- 疾風伝 カードゲーム 百花繚乱 術伝-166", "scg-jutsu-166"],
    ["NARUTO 疾風伝 カードゲーム うちはイタチ 055/102 ミラバト ミラクルバトルカードダス"],
    ["NARUTOカードゲーム デイダラ 忍伝-057 術伝-036"]
  ]);
});

test("linhas: SDガンダム, o número sozinho não diz a carta", () => {
  confere("sdg", [
    ["SDガンダムカードダス No.414 XM-07 ビギナ・ギナ", "wd11-414"],
    // Linhas irmãs que o catálogo não tem, com o mesmo número.
    ["SDガンダム カードダス No.5 火炎の駄舞留精太"],
    ["SDガンダム外伝 カードダス No.296 選ばれし五人のガンダム キラ"],
    ["SDガンダム カードダス ネオバトル パート7 No.287 海賊騎士キャプテンレッド"]
  ]);
});

test("linhas: Saint Seiya, o Saint Paradise de 1991 e o 新生 de 2022", () => {
  confere("seiya", [
    // O arco "12宮" não é a carta 12: isto é um joguinho eletrônico.
    ["聖闘士星矢 セイントパラダイス 12宮最後の聖戦"],
    ["聖闘士星矢 セイントパラダイス 12 氷河 ポケットクラブ"],
    ["聖闘士星矢 カードダス セイントパラダイス No.45 牡羊座 ムウ キラ", "sp02-45"],
    ["新規イラスト/108/乙女座/シャカ/カードダス/キラ/新生セイントパラダイス/聖闘士星矢", "rb03-108"],
    ["聖闘士星矢 カードダス No 34 アンドロメダ 瞬 バンダイ キラ 当時物"]
  ]);
});

test("linhas: código com letra vem da própria lista", () => {
  confere("op2002", [
    ["ワンピースカードゲーム ルフィ 海賊の道標 MS-C10", "MS-C10"],
    // A LK-C03b é a LK-C03 no starter: a venda é da principal.
    ["ワンピース カードダス サンジ LK-C03", "LK-C03"],
    ["ワンピースカードゲーム OP01-016 ナミ"]
  ]);
  confere("seiyacr", [
    ["【中古】クルセイド U-007[M]：乙女座のシャカ", "01-r-u-007"],
    ["【中古】クルセイド U-004[M]：射手座の星矢(金箔押し)"],
    ["【中古】クルセイド U-028[P]:アンドロメダ星座の瞬 3枚"],
    // [P] é a paralela, com outro desenho.
    ["【中古】クルセイド U-007[P]：乙女座のシャカ"]
  ]);
  confere("gw", [
    ["ガンダムウォー レア 青 オペレーション O-122 不可視の盾", "eb1-b-o-122"],
    ["ガンダムウォー ウイングガンダムゼロ U-120 AR"],
    ["ガンダムウォー シャイニングガンダム スターター版パラレル絵 3枚"]
  ]);
});

test("linhas: Fullmetal, a versão da máquina e a do pacote juntas são um par", () => {
  confere("fma", [
    ["鋼の錬金術師 アルケミックカードバトル ロイ・マスタング C-020 ブースター版", "f1-c-020"],
    ["ハガレンACB ロイ・マスタング C-020 ガチャ版 ブースタ版 美品"],
    ["鋼の錬金術師 カードダスマスターズ C-020"]
  ]);
});

test("linhas: Anime Collection do Pokémon, a série de 2000 repete os números", () => {
  confere("pcda", [
    ["ポケモン カードダス アニメコレクション MOVIE1 サトシと仲間たち プリズム キラ", "movie01"],
    ["ポケモンカードダス アニメコレクション NO.110 サトシ&ピカチュウ キラ プリズム加工", "110"],
    ["☆2000年 カードダス ポケットモンスター アニメコレクション SPカード MOVIE 25 『ピカチュウ&ピチュー兄弟』"],
    ["ポケモン アニメ コレクション カードダス MOVIE6 ピカチュウ&ピチュー"]
  ]);
});

test("linhas: Carddass Masters, só as séries do catálogo", () => {
  confere("cdm", [
    // O número 15 existe em doze sets: o nome diz qual.
    ["HUNTER×HUNTER キルア カードダスマスターズ 初版 No.15", "hxh-p2-15"],
    ["カードキャプターさくら カードダスマスターズ No.60 初版 ユエ"],
    ["HUNTER×HUNTER キルア カードダスマスターズ 第2版 No.15"]
  ]);
});

test("linhas: a etiqueta do vendedor não é número, e a promo numerada do One Piece não é a comum", () => {
  confere("cdm", [
    ["[35]HUNTER×HUNTER 旧 キルア カードダスマスターズ 初版 No.15", "hxh-p2-15"],
    ["[15]HUNTER×HUNTER 旧 キルア カードダスマスターズ"],
    // Outra série do Masters: o catálogo só tem quatro, e a Parte 4 do Fullmetal
    // está sem nome de carta.
    ["カードキャプターさくら カードダスマスターズ 第4弾 No.74"],
    ["BANDAI カードダスマスターズ 四集 綾波レイ/貞本義行イラストワーク2 SP2"],
    ["1 新世紀エヴァンゲリオン カードダスマスターズ 第1集"],
    ["初版 新世紀エヴァンゲリオン カードダスマスターズ2 GR19〜27 綾波レイ"]
  ]);
  confere("op2002", [["ワンピース カードゲーム 2002 ルフィ LK-C01", "LK-C01"], ["ワンピース カードダス ルフィ PR-001"]]);
});

test("Gundam War: as levas de comuns a ¥100 mil não são preço, e a medalha de torneio é", () => {
  const { lista } = coleta("gw");
  const vendas = [["ガンダムウォー ガンダムF90 U-256", 116666], ["ガンダムウォー 十字英雄勲章 赤 SPG-28 BANDAI 2006", 49800]]
    .map(([t, jpy], i) => ({ id: "v" + i, t, jpy, ms: Date.parse("2026-12-01T00:00:00Z") }));
  const r = exportaVarredura(N, lista, { yahoo: vendas }, Date.parse("2026-12-26T12:00:00Z"));
  assert.equal(r.conta["preco-suspeito"], 1);
  assert.match(r.textos.yahoo, /promo-r-spg-28\|/);
});

test("foto nas linhas: a cena repetida não desmente, e a caixa fechada não dá preço", () => {
  const { lista, S } = coleta("dbva");
  const v = (t, jpy, id = "a") => ({ id, t, jpy, ms: Date.parse("2026-12-20T00:00:00Z") });
  // A No.1 (va01) e a No.6 do スペシャル têm o mesmo desenho.
  const t = "ドラゴンボール カードダス ビジュアルアドベンチャー No.1 宝ものはいただきだ! 1991年";
  assert.equal(leituraDaFoto(N, S, v(t, 60000), { k: "va06-6", mesma: [], nota: 0.72, folga: 0.36 }).fora, undefined);
  // "カードダス100" sem número nem nome: a foto é a carta de cima da caixa.
  const caixa = "BANDAI 【ドラゴンボール ビジュアルアドベンチャー'95EX】 1995 当時物 カードダス100";
  const foto = new Map([["c", { k: "va08-283", mesma: [], nota: 0.62, folga: 0.23 }]]);
  const de = (jpy) => exportaVarredura(N, lista, { yahoo: [v(caixa, jpy, "c")] }, Date.parse("2026-12-26T12:00:00Z"), { fotos: foto });
  assert.equal(de(296000).conta["foto-preco"], 1);
  assert.equal(de(800).conta.porFoto, 1);
});

test("foto no One Piece de 2002: arte igual com o mesmo número é da principal", () => {
  const { S } = coleta("op2002");
  const f = leituraDaFoto(N, S, { t: "ワンピース カードゲーム 2002 エース 高みで待つ者" }, { k: "LK-C05b", mesma: ["LK-C05"], nota: 0.8, folga: 0.3 });
  assert.equal(f.porFoto, true);
  assert.match(f.titulo, /⟦LK-C05⟧/);
});

// Visto nas fotos em 2026-12-26: a 294, a 612 e a 117 "孫悟空" eram do 本弾, e a
// "No.18 セル" do Barcode Wars é da série da Amada, que o catálogo não tem.
test("foto que não confirma: número de uma carta com o nome de outra não dá preço", () => {
  const { S } = coleta("dbsb");
  const outra = { k: "sb12-507", mesma: [], nota: 0.29, folga: 0.09 };
  const fora = (t, foto) => leituraDaFoto(N, S, { t }, foto).fora;
  assert.equal(fora("ドラゴンボールZ スーパーバトル 294 孫悟空", outra), "foto-nao-confirma");
  assert.equal(fora("ドラゴンボールZ スーパーバトル 294 フリーザ", outra), undefined);
  assert.equal(fora("ドラゴンボールZ スーパーバトル 294 孫悟空", { ...outra, k: "sb07-294" }), undefined);
  // ベジット é a carta que o catálogo chama de 悟空＆ベジータ.
  assert.equal(fora("ドラゴンボールZ スーパーバトル 622 ベジット", outra), undefined);
  // A carta escondida, já descascada, não é a do número.
  const oculta = "[剥がし済み] ドラゴンボール スーパーバトル 1弾 No.6 超ド級かめはめ波!!! 孫悟空 隠れ キラ 1991年";
  assert.equal(fora(oculta, outra), "foto-nao-confirma");
  assert.equal(fora(oculta, { ...outra, k: "sb01-6" }), undefined);
  const bw = coleta("dbbw").S, sel = { t: "ドラゴンボール カードダス スーパーバーコードウォーズ No.18 セル" };
  assert.equal(leituraDaFoto(N, bw, sel, undefined).fora, "foto-nao-confirma");
  assert.equal(leituraDaFoto(N, bw, sel, { k: "bw01-18", mesma: [], nota: 0.5, folga: 0.1 }).fora, undefined);
});

test("foto forte do outro volume vence o set escrito, e o nome vence no 疾風伝", () => {
  const { S } = coleta("cdm");
  const f = leituraDaFoto(N, S, { t: "【初版】新世紀エヴァンゲリヲン カードダスマスターズ第2集SP2 綾波レイ" }, { k: "eva-p1-sp2", mesma: [], nota: 0.786, folga: 0.452 });
  assert.equal(f.fora, "foto-desmente");
  confere("nrtscg", [["ナルト疾風伝カードゲーム 目的の為に 忍伝-047"], ["ナルト疾風伝カードゲーム 目的の為に 作伝-047", "scg-saku-047"]]);
});

test("linhas: Pokémon Carddass, o nome da espécie diz a carta, e o ano e a cor dizem a versão", () => {
  confere("pcd", [
    ["ポケモン カードダス ライチュウ FILE No.026 でんきショック バンダイ 1997年 当時物", "p3-026"],
    ["ポケモン カードダス カイリュー No.149 1997年 キラ 当時物", "p4-149"],
    ["ポケモン カードダス ウツドン No.070 緑版 MONSTERS COLLECTION", "p1-g-070"],
    ["ポケモン カードダス メノクラゲ 072 モンスターズコレクション 赤", "p1-r-072"],
    // Sem número: o nome basta quando o título diz a versão.
    ["ミュウツー カードダス 緑 バンダイ BANDAI ポケモン", "p2-g-150"],
    ["ポケモン カードダス ワンリキー 赤版", "p1-r-066"],
    // A vermelha traz impresso "EXCHANGED from GREEN VERSION": a frase não é a cor.
    ["ポケモンカードダス ゲンガー No.094 プリズム EXCHANGED from GREEN VERSION"],
    ["ポケモンカードダス 赤 ゲンガー No.094 プリズム EXCHANGED from GREEN VERSION", "p2-r-094"],
    // Existe na verde, na vermelha e na de 1997: só a foto diz.
    ["ポケモン カードダス リザードン 006 バンダイ 当時物"],
    // Outras séries com os mesmos números.
    ["ポケモンカードダス アニメコレクション NO.110 サトシ&ピカチュウ キラ プリズム加工"],
    ["ポケモン アニメ　ミニカードダス 第13話 カイリュー 65 #M2264"],
    ["希少 裏青 ポケモン トップサン カードダス カビゴン 143 当時物"],
    ["海外製ポケモン カードダス リザードン FILE No.006 ホログラム キラ"],
    ["ポケモン カードダス メノクラゲ ドククラゲ 2枚セット"]
  ]);
});

test("foto no Pokémon Carddass: a faixa verde ou vermelha escolhe entre as duas versões da mesma arte", () => {
  const { S } = coleta("pcd");
  const chave = new Map(S.cards.map((c) => ["id-" + c.k, c.k]));
  const le = (achados, cor) => { const r = escolhePelaCor(S, chave, { ids: ["id-" + achados[0][0]], achados: achados.map(([k, n]) => ["id-" + k, n]), nota: achados[0][1], folga: 0.02, k2: "", cor }); return [chave.get(r.ids[0]), +r.folga.toFixed(2)]; };
  const par = [["p2-g-094", 0.55], ["p2-r-094", 0.54], ["p2-g-091", 0.37]];
  // A folga passa a ser até a primeira carta de fora do par.
  assert.deepEqual(le(par, [0.21, 0.02]), ["p2-g-094", 0.18]);
  assert.deepEqual(le(par, [0.01, 0.2]), ["p2-r-094", 0.18]);
  // Cor que não se decide: fica a leitura como veio.
  assert.deepEqual(le(par, [0.18, 0.17]), ["p2-g-094", 0.02]);
  // As de 1997 não têm par de cor.
  assert.deepEqual(le([["p4-094", 0.7], ["p3-004", 0.4]], [0.2, 0]), ["p4-094", 0.02]);
});

test("linhas: Naruto Trading Cards, os especiais e as outras coleções de エッチング", () => {
  confere("narutotc", [
    ["NARUTO ナルト エッチングカード はたけカカシ うちはサスケ ホロ仕様 No.77 アマダ", "ecc2-77"],
    ["NARUTO　エッチングカード　はたけカカシ　海野イルカ　Pa.003　出品17", "ecc2-pa3"],
    ["2005 AMADA NARUTO-ナルト- エッチングカード V-07 ITACHI SASUKE イタチ サスケ", "ecc3-v7"],
    ["NARUTO 忍術大全 カード NO.53 秋道チョウジ ", "ntz1-53"],
    ["【本日最終販売】NARUTO エッチングカード パラレル No.13はたけカカシ", "ecc2-pa13"],
    // Do 忍術大全, com o nome da outra coleção: o Iruka é que é o No.28 dela.
    ["NARUTO エッチングカード NO.28 うちはイタチ", "ntz1-28"],
    ["NARUTO エッチングカード No.28 うみのイルカ", "ecc1-28"],
    // Quatro cartas especiais, e não a SP.04.
    ["NARUTO エッチングカード　SP4枚　2005年"],
    // A 疾風絵巻集 é de 2008, e o カードガム é outro produto: números próprios.
    ["【中古】 NARUTO - ナルト - エッチングカード 疾風絵巻集 サスケ No.69"],
    ["NARUTO 日向ネジ コレクションカードガム SP14 エッチングカード"],
    ["NARUTO エッチングカードコレクション3 未開封パック 1パック"]
  ]);
});

test("linhas: Saint Seiya Trading Collection, a letra e a coleção juntas dizem a carta", () => {
  confere("seiyatc", [
    ["聖闘士星矢　トレーディングコレクション　ホロカード　H13 キャンサー　デスマスク　劇場版　第２弾　アマダ トレカ", "m2-h-13"],
    ["聖闘士星矢　トレーディングコレクション　ホロカード　H27 教主ドルバル　劇場版　第1弾　アマダ トレーディングカード　トレカ", "m1-h-27"],
    ["聖闘士星矢　トレーディングコレクション　SP-02 シャカ　SP アマダ トレーディングカード　トレカ　冥王ハーデス十二宮編完全版より", "hd-sp-02"],
    ["聖闘士星矢　トレーディングコレクション　S-02 初代エンディング　S スペシャル　アマダ トレーディングカード　トレカ　AMADA2000より", "2000-s-02"],
    ["即決A◆139 聖闘士星矢 SAINT SEIYA THE MOVIE 真紅の少年伝説 トレーディングカード カードダス トレカ アマダ AMADA セイントパラダイス", "m2-iii-139"],
    // As de arte nova: o vendedor conta 1–3 em cada metade, e o catálogo 1–6.
    ["聖闘士星矢　描き起こし　ホロカード　02 シャカ　トレーディングカード　トレカ　TVシリーズ＆冥王ハーデス十二宮編より", "tv-sp-2"],
    ["聖闘士星矢　TVシリーズ　描き起こし　ホロカード　03 マリンクロス潮　トレーディングカード　TVシリーズ＆冥王ハーデス十二宮編より", "tv-sp-6"],
    ["聖闘士星矢　トレーディングコレクション　ボックス特典 01 アマダ トレーディングカード　トレカ　TVシリーズ＆冥王ハーデス十二宮編より", "tvp-box-1"],
    ["[まとめ] アマダ 聖闘士星矢 トレーディングコレクション ホロカード 計4枚 / S-01 S-02 S-03 S-04 | トレカ sB987s"]
  ]);
  // O holo brilha e a foto não confirma: com a letra e a coleção, o título basta.
  const { S } = coleta("seiyatc"), outra = { k: "hd-69", mesma: [], nota: 0.4, folga: 0.06 };
  assert.equal(leituraDaFoto(N, S, { t: "聖闘士星矢　トレーディングコレクション　MOVIE Part.2 S-10 S スペシャル　アマダ　AMADA2000より" }, outra).fora, undefined);
  assert.equal(leituraDaFoto(N, S, { t: "聖闘士星矢 カードダス 天馬星座の星矢 1" }, outra).fora, "foto-nao-confirma");
});

test("foto: carta cara sem número impresso vale pela foto; a que tem número precisa caber no preço", () => {
  const { lista } = coleta("pcd");
  const v = { id: "x1", t: "ポケモン カードダス CARDDASS イトーヨーカドー限定", jpy: 92976, ms: Date.parse("2026-12-19T00:00:00Z") };
  const foto = (k) => new Map([["x1", { id: "x1", k, mesma: [], nota: 0.9, folga: 0.6 }]]);
  const conta = (k) => exportaVarredura(N, lista, { yahoo: [v] }, Date.parse("2026-12-26T12:00:00Z"), { fotos: foto(k) }).conta;
  assert.equal(conta("p4-carddass").porFoto, 1);
  assert.equal(conta("p4-150")["foto-preco"], 1);
});

test("linhas: Miracle Battle, a promo pelo código e a fração do pacote", () => {
  confere("mbc", [
    ["【最終値下げ】ミラバト NARUTO うずまきナルト AS-014", "mb-as-as-014"],
    ["ミラクルバトルカードダス うずまきナルト P NR 02", "nrt-mb-nr-nr-02"],
    ["た*き様 【NARUTO】 ミラバト お色気の術 16/19", "nrt-mb-nrs01-16"]
  ]);
  // A versão de prêmio, em folha metálica, não é a do catálogo.
  confere("mbc", [["ミラバト 箔押し P AS-052 モンキー・D・ルフィ"]]);
  // O catálogo tem parte dos pacotes: sem a foto confirmar, não dá preço.
  const { S } = coleta("mbc");
  assert.equal(leituraDaFoto(N, S, { t: "ミラクルバトルカードダス ワンピース ボア・ハンコック 01" }, undefined).fora, "foto-nao-confirma");
  // O palpite fraco da foto por outra carta de mesmo número não confirma nada.
  assert.equal(leituraDaFoto(N, S, { t: "ミラバト ミラクルバトルカードダス ナミ①" }, { k: "mb-db17-01", mesma: [], nota: 0.32, folga: 0.02 }).fora, "foto-nao-confirma");
});

test("linhas: anúncio que alguém abriu e descartou não entra", () => {
  const { lista } = coleta("sdg");
  const v = { id: "x1", t: "SDガンダム カードダス ガンダム試作3号機 No.515 G13", jpy: 15000, ms: Date.parse("2026-12-01T00:00:00Z") };
  const conta = (descartes) => exportaVarredura(N, lista, { yahoo: [v] }, Date.parse("2026-12-26T12:00:00Z"), { descartes }).conta.descartado;
  assert.equal(conta({}), 0);
  assert.equal(conta({ x1: "foto: jogo de 5 cartas" }), 1);
});

test("linhas: todo jogo com coleta lê a tabela de preços no build", async () => {
  const syncs = { seiya: "saint-seiya", seiyacr: "saint-seiya", fma: "fma", cdm: "carddass-masters", gw: "gundam-war", pcda: "pokemon-anime-collection", pcd: "pokemon-carddass", seiyatc: "saint-seiya", narutotc: "naruto-trading-cards", mbc: "miracle-battle", dbsb: "dbc-carddass", dbva: "dbc-carddass", dbbw: "dbc-carddass", dbc: "dbc-carddass", gcd: "gundam-carddass", hxh: "hxh-hyper-battle", naruto: "naruto-shippuden", onepiece: "onepiece-2002" };
  for (const [, jogo] of JOGOS_DO_PREFIXO) {
    assert.ok(syncs[jogo], `diga aqui qual sync grava o ${jogo}`);
    assert.match(await readFile(new URL(`../scripts/sync-${syncs[jogo]}.mjs`, import.meta.url), "utf8"), /(?:renova|aplica)PrecosVendas\(/, `sync-${syncs[jogo]}.mjs sem os preços de vendas: o build apagaria os do ${jogo}`);
  }
});

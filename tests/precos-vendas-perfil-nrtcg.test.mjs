// Perfil do NARUTO カードゲーム (2002–2006) no coletor de vendas
// (scripts/precos-vendas/extensao/perfis.js, 2026-12-08): o classificador
// com títulos de verdade do Yahoo e do Mercari medidos no 巻ノ壱 (nrt-s01,
// Vol. 1, 2002), a busca de cada loja e o caminho até a CLI.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { lerExportacao } from "../scripts/lib/precos-vendas.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(raiz, "scripts/precos-vendas/extensao");
const ler = (p) => readFileSync(join(EXT, p), "utf8").replace(/\r\n/g, "\n");
const ctx = vm.createContext({});
vm.runInContext(ler("nucleo.js"), ctx);
vm.runInContext(ler("perfis.js"), ctx);
const N = ctx.SLVNucleo;
const js = (v) => JSON.parse(JSON.stringify(v));

// A lista de verdade do 巻ノ壱, do jeito que o popup lê.
const saida = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "naruto", "nrt-", "nrt-s01"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const lista = N.leLista(saida);
const col = N.criaColeta(lista.cartas, lista.perfil);
const carta = (k) => col.cards.find((c) => c.k === k);
const cl = (titulo, k) => js(col.classifica(titulo, carta(k)));
const nums = (titulo) => js(col.nums(col.N(titulo)));

test("lista do Naruto Vol. 1: 70 cartas, perfil nrtcg, número com a categoria", () => {
  assert.equal(lista.perfil, "nrtcg");
  assert.equal(lista.prefixo, "nrt-");
  assert.equal(lista.cartas.length, 70);
  // A chave é o id sem o "nrt-" (o id não é o número); o número vai à parte.
  assert.deepEqual(js(lista.cartas[0]), ["S-001", "作-1", "Ichiraku Ramen", "ラーメン一楽", "s01", 2002]);
  assert.deepEqual(js(lista.cartas.find((c) => c[0] === "nin-3")), ["nin-3", "忍-3", "Sakura Haruno", "春野サクラ", "s01", 2002]);
  const porCategoria = {};
  for (const c of lista.cartas) porCategoria[c[1][0]] = (porCategoria[c[1][0]] || 0) + 1;
  assert.deepEqual(porCategoria, { 作: 22, 術: 24, 忍: 24 });
  // Sem o perfil, o número com kanji não passa (o Hyper Battle exige C/S/H/FP).
  assert.throws(() => N.leLista(JSON.stringify({ cartas: lista.cartas })), /fora do formato/);
});

test("nrtcg: o número de cada jeito que os títulos escrevem", () => {
  assert.deepEqual(nums("NARUTO ナルト カードゲーム 春野サクラ 忍-3 BANDAI 2002"), ["忍-3"]);
  assert.deepEqual(nums("【初期】NARUTO カードゲーム 春野サクラ 忍3"), ["忍-3"]);
  assert.deepEqual(nums("NARUTO カードゲーム 忍ー21 春野サクラ"), ["忍-21"]);
  assert.deepEqual(nums("NARUTO カードゲーム 作戦-16 うずまきナルト 木ノ葉丸"), ["作-16"]);
  assert.deepEqual(nums("【美品】NARUTO ナルト カードゲーム 初期 ・術-4 ハーレムの術"), ["術-4"]);
  // Promo é outra carta: o prefixo fica no número.
  assert.deepEqual(nums("★NARUTOカードゲーム★巻ノ壱 初期 PR忍-1プロモ台紙付き★うずまきナルト★"), ["PR忍-1"]);
  assert.deepEqual(nums("NARUTO ナルトカード 二代目火影 PR忍-6"), ["PR忍-6"]);
  // O 疾風伝 numera 忍伝-N: não é número do Card Game. "術" de nome seguido de
  // quantidade também não.
  assert.deepEqual(nums("【当時品/希少】NARUTO カードゲーム 忍伝-100 サソリ"), []);
  assert.deepEqual(nums("NARUTO カードゲーム お色気の術 5枚"), []);
  // Promo com hífen ou traço antes da categoria, e "作戦" por extenso.
  assert.deepEqual(nums("非売品 NARUTOカードゲーム 君麻呂 PR-忍14"), ["PR忍-14"]);
  assert.deepEqual(nums("★1円〜NARUTO ナルトカードゲーム★PRー忍6★二代目火影★BANDAI 2005★貴重★"), ["PR忍-6"]);
  assert.deepEqual(nums("【希少】NARUTO ナルト カードゲーム うちはイタチ 暁の狙い 非売品PR作戦-14"), ["PR作-14"]);
  // Traço tipográfico (U+2010) entre a categoria e o número.
  assert.deepEqual(nums("NARUTO ナルト カードゲーム うずまきナルト 2002 忍‐1"), ["忍-1"]);
});

test("nrtcg: avulsa do 巻ノ壱 vale", () => {
  assert.deepEqual(cl("NARUTO ナルト カードゲーム 春野サクラ 忍-3 BANDAI 2002", "nin-3"), { b: "r" });
  assert.deepEqual(cl("NARUTO ナルト カードゲーム うちはサスケ 忍-2 BANDAI 2002 巻ノ壱 初期", "N-002"), { b: "r" });
  assert.deepEqual(cl("【美品】旧NARUTOカードゲーム 忍-21 春野サクラ スーパーレア 最初期 第1弾 巻ノ壱 マグネットローダー付き（未使用/暗所保管）", "N-021"), { b: "r" });
  assert.deepEqual(cl("【1円スタート】旧NARUTOカードゲーム 忍-20 うちはサスケ スーパーレア 最初期 第1弾 巻ノ壱（プレイ用/ローダー付き）", "nin-20"), { b: "r" });
  assert.deepEqual(cl("NARUTO カードゲーム 作戦-16 うずまきナルト 木ノ葉丸", "S-016"), { b: "r" });
  assert.deepEqual(cl("【美品】NARUTO ナルト カードゲーム 初期 ・術-4 ハーレムの術", "J-004"), { b: "r" });
  // Sem ano nenhum: o número já diz o volume.
  assert.deepEqual(cl("【初期】NARUTO カードゲーム 春野サクラ 忍-3", "nin-3"), { b: "r" });
});

test("nrtcg: reimpressão, promo, lote e graduada saem", () => {
  // Ano que não é o do volume: a reimpressão de 2003 (mesmo desenho) e as de
  // desenho novo (極意忍法帖 2003, 雪姫忍法帖 2004).
  assert.deepEqual(cl("NARUTO ナルト カードゲーム はたけカカシ 忍-11 BANDAI 2003", "N-011"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl("NARUTO ナルト カードゲーム うずまきナルト 忍-1 BANDAI 2004", "N-001"), { b: "x", w: "ano-diferente" });
  // Promo escrita sem o "PR".
  assert.deepEqual(cl("NARUTO カードゲーム 春野サクラ 忍-3 プロモ", "nin-3"), { b: "x", w: "promo" });
  assert.deepEqual(cl("非売品！NARUTO ナルト 春野サクラ 忍-3 プロモカード 2002", "nin-3"), { b: "x", w: "promo" });
  // Com o "PR", o número é outro.
  assert.deepEqual(cl("★NARUTOカードゲーム★巻ノ壱 初期 PR忍-1プロモ台紙付き★うずまきナルト★BANDAI 2002年★", "N-001"), { b: "x", w: "sem-numero" });
  // Vários números, lote e cartela.
  assert.deepEqual(cl("NARUTO 巻ノ壱 忍-1 忍-2 忍-3 ナルト サスケ サクラ 2002", "N-001"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("NARUTO ナルト カードゲーム 忍-1 初期 14枚セット バンダイ 2002", "N-001"), { b: "x", w: "lote" });
  assert.deepEqual(cl("NARUTO ナルト カードゲーム 巻ノ壱 忍-1 2002年 バンダイ 台紙", "N-001"), { b: "x", w: "outro-produto" });
  // Graduada guarda a nota.
  assert.deepEqual(cl("【ARS鑑定7】うずまきナルト 忍-1 巻ノ壱 NARUTO CARD GAME ナルトカードゲーム 鑑定書", "N-001"), { b: "g", g: "ARS7" });
});

test("nrtcg: casos do Yahoo de 2026-12-08", () => {
  // Zero na frente é o 疾風伝 Card Game (2007): o 術-024 é o 白眼 do Neji,
  // não o 倍化の術 (術-24) do 巻ノ壱; o 忍-014 é a Naruto, não o 業頭 (忍-14).
  assert.deepEqual(cl("NARUTO ナルト カードゲーム 日向ネジ 白眼 術-024 BANDAI", "jutsu-24"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("NARUTO ナルト カードゲーム 忍-014 うずまきナルト", "N-014"), { b: "x", w: "outro-set" });
  // Redesenho da folha do filme sem o ano no título, e a edição coreana.
  assert.deepEqual(cl("【当時物】NARUTO カードゲーム うずまきナルト 忍-1 劇場版 BANDAI", "N-001"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("【韓国版】NARUTO カードゲーム うずまきナルト 忍-1 BANDAI", "N-001"), { b: "x", w: "outro-set" });
  // Defeito nas grafias do Naruto.
  assert.deepEqual(cl("【ダメージ品】NARUTO ナルト カードゲーム うずまきナルト 忍-1 BANDAI 2002", "N-001"), { b: "x", w: "danificada" });
  assert.deepEqual(cl("［傷有り］NARUTO ナルト カードゲーム うずまきナルト 忍-1 BANDAI 2002", "N-001"), { b: "x", w: "danificada" });
  assert.deepEqual(cl("NARUTO カードゲーム 忍-1 うずまきナルト 最初期 当時品 傷あり 100円〜", "N-001"), { b: "x", w: "danificada" });
  // Nota da PCG.
  assert.deepEqual(cl("NARUTO ナルト カードゲーム うずまきナルト 忍-19 PCG9 BANDAI 2002", "nin-19"), { b: "g", g: "PCG9" });
  // Comuns de verdade continuam valendo.
  assert.deepEqual(cl("[当時物] NARUTO -ナルト- カードゲーム うちはサスケ 忍-2 R / 巻ノ一 | トレカ sB527s", "N-002"), { b: "r" });
  assert.deepEqual(cl("【ナルト】カードゲーム/エビス(・レア)忍-10", "N-010"), { b: "r" });
  assert.deepEqual(cl("NARUTO カードゲーム シカマル（忍-5）BANDAI2002", "N-005"), { b: "r" });
  // Os números seguintes sem a categoria: lote dos cinco UR.
  assert.deepEqual(cl("NARUTO カードゲーム 忍-19,20,21,22,23初期UR 貴重 ナルト うずまきナルト うちはサスケ はるのサクラ イルカはたけカカシ BANDAI", "nin-19"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("☆★NARUTOカードゲーム★巻ノ壱 忍-16・17 Nノーマル・Rレア★白★", "N-016"), { b: "x", w: "varios-numeros" });
  // Outro ninja do volume no título, sem o desta carta: número trocado.
  assert.deepEqual(cl("NARUTO カードゲーム はたけカカシ 忍-2", "N-002"), { b: "x", w: "outra-carta" });
  // O mesmo nome em dois números (忍-1 e 忍-19 são a Naruto) não atrapalha.
  assert.deepEqual(cl("NARUTO ナルトカードゲーム 忍-19 UR うずまきナルト BANDAI 2002", "nin-19"), { b: "r" });
});

test("nrtcg: casos do Mercari de 2026-12-08", () => {
  // Zero com DOIS dígitos é vendedor deste jogo escrevendo o zero: vale.
  assert.deepEqual(cl("NARUTO カードゲーム ラーメン一楽 作-01", "S-001"), { b: "r" });
  // "お色気の術 3": o 術 é o fim do nome e o 3, a quantidade (¥20.000 por três).
  assert.deepEqual(nums("ロ*氏様 2002年 当時物 NARUTOカード ナルト・サクラ・お色気の術 3"), []);
  // Colado e com hífen separado continuam número.
  assert.deepEqual(nums("2*3様 NARUTO ナルト カードゲーム 術4 ハーレムの術"), ["術-4"]);
  assert.deepEqual(nums("NARUTO ナルト カード 初期、作 -8ハプニング BANDAI 2002"), ["作-8"]);
  // Reimpressão da Best Selection Booster, sem ano no título.
  assert.deepEqual(cl("BANDAI NARUTOカードゲーム ベストセレクションブースター 忍兵法札絵巻 ハプニング 作-8", "saku-8"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("d*3様 NARUTOカード、 作-8レア、復刻版ハプニング BANDAI 20", "saku-8"), { b: "x", w: "reedicao" });
  // "イラスト違い" é o desenho novo do 極意忍法帖 (¥3.000–4.900 contra
  // ¥30.000+ da UR), e "偽物" é falsa.
  assert.deepEqual(cl("h*a様 NARUTO カードゲーム うずまきナルト 忍-19 初期 イラスト違", "nin-19"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("NARUTO カードゲーム うちはサスケ 忍-20 初期 イラスト違い", "nin-20"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("NARUTO カード うずまきナルト 忍-19 偽物だってばよ", "nin-19"), { b: "x", w: "replica" });
  // Mercari Shops e a reserva "様" valem.
  assert.deepEqual(cl("BANDAI NARUTOカードゲーム 巻ノ一 お色気の術 術-3", "J-003"), { b: "r" });
  assert.deepEqual(cl("M*o様 NARUTO ナルトカードゲーム 遠眼鏡の術 術-8 2002年 初期", "J-008"), { b: "r" });
});

test("nrtcg: busca de cada loja", () => {
  const P = N.perfil("nrtcg");
  // Mercari: nome + número (só o número casa o jogo inteiro).
  assert.equal(P.consulta("mercari", carta("nin-3")), "NARUTO カードゲーム 春野サクラ 忍-3");
  assert.equal(P.consulta("mercari", carta("S-006")), "NARUTO カードゲーム 迷子ペット トラ 捕獲任務 作-6");
  // Yahoo varre o jogo inteiro: o número diz o volume.
  assert.equal(P.termo("yahoo", col.cards), "NARUTO カードゲーム");
});

test("nrtcg: da exportação ao id do catálogo", () => {
  // A chave com hífen e sublinhado volta inteira (nrt- + S-013_2).
  const db = { "S-013_2": { q: "x", ok: 1, rows: [[Date.parse("2026-12-01"), 10, "NARUTO カードゲーム ガトーカンパニー 作-13 2002", "a1"]] } };
  const txt = col.exporta(db, Date.parse("2026-12-08"));
  assert.match(txt, /^S-013_2\|/);
  assert.deepEqual(Object.keys(lerExportacao(txt)), ["S-013_2"]);
});

// O jogo inteiro (2026-12-10): os 17 volumes, as promos (PR/OP/CAN), os
// produtos especiais (nrt-sp-*: COIN, 極意, 秘儀, ベストセレクション…; até a
// auditoria #468 eram um set só, nrt-extra), o torneio, o Vol. 0 e as あたり.
const SETS_TODOS = [...Array.from({ length: 17 }, (_, i) => "nrt-s" + String(i + 1).padStart(2, "0")), "nrt-sp-bs2", "nrt-tournament", "nrt-vol0", "nrt-promo",
  ...["coin1", "coin2", "yuki", "spc2", "kfs", "choco", "higi", "gokui", "kfs2", "daizen"].map((p) => "nrt-sp-" + p), "nrt-atari"];
const todoJogo = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "naruto", "nrt-", ...SETS_TODOS], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const listaTodo = N.leLista(todoJogo);
const colTodo = N.criaColeta(listaTodo.cartas, listaTodo.perfil);
const doJogo = (titulo) => js(colTodo.cartasDo(titulo).map((c) => c.n));
const clTodo = (titulo, n) => js(colTodo.classifica(titulo, colTodo.cards.find((c) => c.n === n)));

test("nrtcg jogo inteiro: lista sem as cartas que o título não separa", () => {
  // 1.304 no catálogo; fora 15 TR-20xx, 4 忍-n(PS), 2 あたり, as 9 "-alt" dos
  // produtos especiais com o número de uma carta de volume e as 20 "-alt" do
  // Vol. 13 e do Vol. 14 (2º desenho com o mesmo número e o mesmo nome).
  assert.equal(listaTodo.cartas.length, 1254);
  assert.ok(!listaTodo.cartas.some((c) => /-alt$/.test(c[0])));
  assert.deepEqual(js(listaTodo.cartas.filter((c) => c[1] === "作-270").map((c) => c[0])), ["saku-270"]);
  const ns = new Set(listaTodo.cartas.map((c) => c[1]));
  for (const n of ["PR忍-1", "PR忍-1-R", "OP忍-2", "CAN-5", "COIN-8", "PR騎士-1", "忍-61", "依-37"]) assert.ok(ns.has(n), n);
  assert.ok(![...ns].some((n) => /^TR-|^あたり-|\(PS\)$/.test(n)));
  // O 忍-1 é um só: o do 巻ノ壱 (a "-alt" do extra ficou fora).
  assert.deepEqual(js(listaTodo.cartas.filter((c) => c[1] === "忍-1").map((c) => c[4])), ["s01"]);
  // Ano: o do volume ou do produto especial; promo sem ano.
  const ano = (n) => listaTodo.cartas.find((c) => c[1] === n)[5];
  assert.deepEqual([ano("忍-44"), ano("忍-118"), ano("忍-234"), ano("忍-397"), ano("COIN-1"), ano("忍-61"), ano("PR忍-1")], [2003, 2004, 2005, 2006, 2005, 2003, 0]);
});

test("nrtcg jogo inteiro: PR忍-1 não vira o 忍-1 do Vol. 1, nem o contrário", () => {
  // Títulos do Yahoo de 2026-12-08.
  assert.deepEqual(doJogo("NARUTO ナルト カードゲーム 最初期 PR忍-1 うずまきナルト プロモ"), ["PR忍-1"]);
  assert.deepEqual(doJogo("NARUTO カードゲーム 忍-1 うずまきナルト 最初期 当時品"), ["忍-1"]);
  // A de prêmio em folha é uma terceira carta.
  assert.deepEqual(doJogo("NARUTO ナルト カードゲーム PR忍-1-R うずまきナルト　箔押し　初期プロモ"), ["PR忍-1-R"]);
  assert.deepEqual(doJogo("NARUTO ナルトカードゲーム 最初期上位入賞者プロモ(PR忍-1-R)うずまきナルト　箔押し"), ["PR忍-1-R"]);
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム 最初期 PR忍-1 うずまきナルト プロモ", "忍-1"), { b: "x", w: "sem-numero" });
  assert.deepEqual(clTodo("NARUTO カードゲーム 忍-1 うずまきナルト 最初期 当時品", "PR忍-1"), { b: "x", w: "sem-numero" });
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム PR忍-1-R うずまきナルト　箔押し　初期プロモ", "PR忍-1"), { b: "x", w: "sem-numero" });
  // "R" solto depois do número de volume é a raridade, não a folha.
  assert.deepEqual(doJogo("NARUTO カードゲーム 忍-1 R うずまきナルト"), ["忍-1"]);
});

test("nrtcg jogo inteiro: a promo é anunciada como プロモ/非売品 e vale", () => {
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム 最初期 PR忍-1 うずまきナルト プロモ", "PR忍-1"), { b: "r" });
  assert.deepEqual(clTodo("【非売品】NARUTO ナルト カードゲーム うずまきナルト PR忍-1 BANDAI", "PR忍-1"), { b: "r" });
  // O ano no título da promo é o da própria carta (a lista não tem ano).
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム うちはサスケ OP忍-2 プロモ 非売品 BANDAI 2004 ほっかほか亭", "OP忍-2"), { b: "r" });
  assert.deepEqual(clTodo("NARUTO-ナルト- カードゲーム　PR術-1 雷切弐連突　Vジャンプ プロモカード　バンダイ 2004　はたけカカシ", "PR術-1"), { b: "r" });
  // CAN e COIN: número sem kanji, com zero na frente ou não.
  assert.deepEqual(doJogo("食玩カード CAN-5 師から弟子へ NARUTO ナルト CARD GAME カードゲーム プロモ カード トレカ カードダス CARDDASS はたけカカシ"), ["CAN-5"]);
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム うちはイタチ COIN-8 ホロ", "COIN-8"), { b: "r" });
  assert.deepEqual(clTodo("【未開封】NARUTO カード　ゲーム　プロモ　ナルト CAN-001 3D", "CAN-1"), { b: "x", w: "outro-set" });
  // Duas promos no título: lote.
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム うずまきナルト OP忍-1 うちはサスケ OP忍-2 BANDAI 2005 プロモ", "OP忍-1"), { b: "x", w: "varios-numeros" });
  // "CAN-001" (três dígitos) é a 3D da Data Carddass, não a CAN-1 deste jogo.
  assert.deepEqual(clTodo("NARUTO うずまきナルト CAN-001 3D レンチキュラー　プロモ", "CAN-1"), { b: "x", w: "outro-set" });
  assert.deepEqual(clTodo("NARUTO カードゲーム うずまきナルト＆うちはサスケ CAN-1", "CAN-1"), { b: "r" });
  // "難あり" é carta danificada (Mercari, PR作-9 a ¥299 contra ¥800+).
  assert.deepEqual(clTodo("【難あり】ナルトカードゲーム PR 作-9 強者、集う", "PR作-9"), { b: "x", w: "danificada" });
  // Carta de volume com "プロモ" no título continua saindo.
  assert.deepEqual(clTodo("NARUTO カードゲーム 春野サクラ 忍-3 プロモ", "忍-3"), { b: "x", w: "promo" });
});

test("nrtcg jogo inteiro: nome da dupla por partes e 砂漠 = 砂瀑", () => {
  // Títulos da Mercari de 2026: o catálogo diz "うずまきナルト＆サクラ" e
  // "砂漠の我愛羅"; o anúncio, "春野サクラ" e "砂瀑".
  assert.deepEqual(clTodo("NARUTOカードゲーム うずまきナルト＆春野サクラ 忍-306", "忍-306"), { b: "r" });
  assert.deepEqual(clTodo("【美品】NARUTOカードゲーム UR砂瀑の我愛羅 忍-58 UR ナルト", "忍-58"), { b: "r" });
  assert.deepEqual(clTodo("NARUTOカードゲーム 砂瀑の我愛羅 忍-295", "忍-295"), { b: "r" });
  // Número trocado continua saindo: só a ナルト, sem a サクラ, no 忍-306.
  assert.deepEqual(clTodo("NARUTOカードゲーム はたけカカシ 忍-306", "忍-306"), { b: "x", w: "outra-carta" });
});

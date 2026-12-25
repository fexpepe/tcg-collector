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

// O 巻ノ弐 (nrt-s02, Vol. 2, fev/2003) com a lista de verdade: o ano do
// volume é 2003 ("BANDAI 2003" nos scans) e os números continuam os do
// 巻ノ壱 (作-23, 術-25, 忍-25). Títulos do Yahoo medidos em 2026-12-09.
const saida2 = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "naruto", "nrt-", "nrt-s02"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const lista2 = N.leLista(saida2);
const col2 = N.criaColeta(lista2.cartas, lista2.perfil);
const cl2 = (titulo, k) => js(col2.classifica(titulo, col2.cards.find((c) => c.k === k)));

test("lista do Naruto Vol. 2: 57 cartas de 2003, numeração seguindo o Vol. 1", () => {
  assert.equal(lista2.perfil, "nrtcg");
  assert.equal(lista2.cartas.length, 57);
  assert.deepEqual(js(lista2.cartas.find((c) => c[0] === "nin-43")), ["nin-43", "忍-43", "Haku", "白", "s02", 2003]);
  const porCategoria = {};
  for (const c of lista2.cartas) porCategoria[c[1][0]] = (porCategoria[c[1][0]] || 0) + 1;
  assert.deepEqual(porCategoria, { 作: 20, 術: 18, 忍: 19 });
});

test("nrtcg Vol. 2: 2003 ou sem ano vale; 2004 e 2005 são reimpressão", () => {
  assert.deepEqual(cl2("NARUTO ナルト カードゲーム 白 忍-43 BANDAI 2003 キラ", "nin-43"), { b: "r" });
  assert.deepEqual(cl2("NARUTO ナルト カードゲーム 忍-43 白 BANDAI 2003年", "nin-43"), { b: "r" });
  assert.deepEqual(cl2("NARUTO カードゲーム 白 忍-43 ウルトラレア 初期", "nin-43"), { b: "r" });
  assert.deepEqual(cl2("★NARUTO ナルトカードゲーム★雷切★術-30 URウルトラレア★はたけカカシ★", "jutsu-30"), { b: "r" });
  // O nome do 忍-33 (日向ネジ) é o mesmo do 忍-42: não é número trocado.
  assert.deepEqual(cl2("NARUTO ナルト カードゲーム 日向ネジ 忍-42 BANDAI 2003", "N-042"), { b: "r" });
  // A loja que escreve a raridade em pontos: o 作-25 é R.
  assert.deepEqual(cl2("【ナルト】カードゲーム/ヒーロー登場！(・レア)作-25", "S-025"), { b: "r" });
  // A tiragem de 2004 e a de 2005 das mesmas cartas.
  assert.deepEqual(cl2("【ウルトラレア NARUTO ナルト カードゲーム 】雷切 術-30 はたけカカシ BANDAI 2004", "jutsu-30"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl2("NARUTO CARDGAME ナルト カードゲーム 2004年 作-31 薬草摘み ・・ BANDAI バンダイ トレカ", "saku-31"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl2("NARUTO ナルト カードゲーム 魔鏡氷晶 術-36 BANDAI 2005", "jutsu-36"), { b: "x", w: "ano-diferente" });
});

test("nrtcg Vol. 2: casos do Yahoo de 2026-12-09", () => {
  // Três dígitos com zero é o 疾風伝 (2007), não o 術-41/忍-42 do 巻ノ弐.
  assert.deepEqual(cl2("NARUTO ナルト カードゲーム 象転の術 術-041 BANDAI 2007", "jutsu-41"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl2("『極美品』NARUTO ナルト カードゲーム 我愛羅 忍-042 BANDAI 2007", "N-042"), { b: "x", w: "outro-set" });
  // Verso gasto.
  assert.deepEqual(cl2("NARUTO ナルトカードゲーム ロック・リー 忍-41 BANDAI 2003 裏面劣化品", "N-041"), { b: "x", w: "danificada" });
  // Outro desenho que o catálogo não tem (a loja do Mercari escreve sem o
  // NARUTO; aqui com ele, que é quando o perfil precisa tirar).
  assert.deepEqual(cl2("NARUTO カードゲーム 術-29 風魔手裏剣・影風車(背景違い)", "jutsu-29"), { b: "x", w: "reedicao" });
  // A promo PR作-24 é outra carta; o 影分身の術 do 食玩 é promo lacrada.
  assert.deepEqual(cl2("プロモカード PR作-24 精鋭結集 NARUTO ナルト CARD GAME カードゲーム プロモ カード トレカ カードダス CARDDASS ジャンプフェスタ2006", "saku-24"), { b: "x", w: "sem-numero" });
  assert.deepEqual(cl2("【未開封】旧NARUTO ナルト カードゲーム 影分身の術 術-25 食玩 プロモ 2006年 ナルト忍形集 木ノ葉の絆すぺしゃる 当時物 希少", "J-025"), { b: "x", w: "outro-produto" });
  // Os três do time 7 juntos, com e sem a categoria no 2º e 3º número.
  assert.deepEqual(cl2("NARUTO ナルト カードゲーム うずまきナルト うちはサスケ 春野サクラ 3枚セット 忍-25 忍-26 忍-27", "nin-25"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl2("NARUTO ナルト カードゲーム うずまきナルト うちはサスケ 春野サクラ 3枚セット 忍-25 26 27", "nin-25"), { b: "x", w: "lote" });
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
  // 1.314 no catálogo; fora 15 TR-20xx, 4 忍-n(PS), 2 あたり, as 9 "-alt" dos
  // produtos especiais com o número de uma carta de volume e os 30 pares de
  // duas versões no mesmo número dos Vols. 13 a 17, a carta e a "-alt" (as
  // pastas *-versoes-2026-12-11; ver precos-vendas-versoes.test.mjs).
  assert.equal(listaTodo.cartas.length, 1224);
  // 作-259 e 術-284 não estão em tabela nenhuma (sem venda): saem pelo catálogo.
  assert.deepEqual(js(listaTodo.cartas.filter((c) => ["忍-371", "作-314", "術-356", "作-257", "作-270", "作-259", "術-284"].includes(c[1]))), []);
  assert.ok(!listaTodo.cartas.some((c) => /-alt$/.test(c[0])));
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
  // Folha (箔押し) sem o "-R" no título é a de prêmio; "箔なし" é a comum
  // (Mercari e Yahoo, 2026-12-25).
  assert.deepEqual(clTodo("NARUTO ナルト うずまきナルト　初期　プロモ　 PR忍-1 箔押", "PR忍-1"), { b: "x", w: "outra-carta" });
  assert.deepEqual(clTodo("NARUTO カードゲーム うずまきナルト PR忍-1 プロモ 初期 箔なし", "PR忍-1"), { b: "r" });
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム PR忍-1 うずまきナルト プロモ 2002年 箔無し", "PR忍-1"), { b: "r" });
  // Edição de fora do Japão: a italiana de 2007 saiu a ¥49.800 no Yahoo.
  assert.deepEqual(clTodo("【希少海外製】NARUTO ナルト カードゲーム うずまきナルト PR忍-1 イタリア語版 BANDAI 2007", "PR忍-1"), { b: "x", w: "outro-set" });
  // Promo do 疾風伝 com o mesmo número, e sem o nome do jogo (Yahoo).
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム PR作-4 死の予知 プロモ 非売品", "PR作-4"), { b: "x", w: "outro-set" });
  assert.deepEqual(clTodo("NARUTO ナルト カードゲーム うちはイタチ PR忍-7 非売品 プロモ", "PR忍-7"), { b: "x", w: "outra-carta" });
  assert.deepEqual(clTodo("超希少極美品NARUTO カードゲーム イタチ カカシ COIN-1 5-8", "COIN-1"), { b: "x", w: "outra-carta" });
  assert.deepEqual(clTodo("NARUTO カードゲーム コイン+ COIN-4 シカマル", "COIN-4"), { b: "r" });
  assert.deepEqual(clTodo("s*k様 NARUTO カードゲーム　プロモ　PR作14.15.16.17 計4", "PR作-14"), { b: "x", w: "varios-numeros" });
  // Pacote lacrado com o título cortado, e o suporte da CAN-6 (Mercari).
  assert.deepEqual(clTodo("く*ら様 NARUTOカード ウエハース サクラ＆いの 遠い約束 作-83 未開", "作-83"), { b: "x", w: "outro-produto" });
  assert.deepEqual(clTodo("NARUTO カードスタンド ナルト木ノ葉絵巻 CAN-6ナルト＆火影岩", "CAN-6"), { b: "x", w: "outro-produto" });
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

// Reimpressão à venda (decisão do Fernando, 2026-12-10): carta com 3 ou mais
// vendas de reimpressão em 365 dias, somando as lojas, só aceita título sem
// ano com 初期/当時/パック版/初版 (ou com o ano do volume). Títulos e datas de
// verdade: o 忍-43 do Mercari de 2026-12-09 (coleta do 巻ノ弐) e o resto da
// varredura do jogo inteiro de 2026-12-10.
const REIMP = N.criaColeta([
  ["nin-43", "忍-43", "Haku", "白", "s02", 2003],
  ["nin-58", "忍-58", "Gaara of the Desert", "砂漠の我愛羅", "s03", 2003],
  ["nin-83", "忍-83", "Anko Mitarashi", "みたらしアンコ", "s04", 2003],
  ["nin-86", "忍-86", "Sasuke Uchiha", "うちはサスケ", "s05", 2003],
], "nrtcg");
const AGORA = Date.parse("2026-12-10T23:59:00+09:00");
const em = (d, iene, t, id) => [Date.parse(d + "T12:00:00+09:00"), Math.round((iene / N.JPY) * 100) / 100, t, id];
const ha = (dias, usd, t, id) => [Date.parse("2026-12-09T23:59:00+09:00") - dias * 864e5, usd, t, id];
const LOJAS = {
  yahoo: {
    "nin-43": { q: "x", ok: 1, rows: [
      ha(106, 49.89, "NARUTO カードゲーム BANDAI 忍-43 白 初期", "z665276706"),
      ha(65, 74.84, "NARUTO ナルト カードゲーム 忍-43 白 BANDAI 2003年", "z686482648"),
      ha(127, 71.72, "NARUTO ナルト カードゲーム 忍-43 白 ", "z655479106"),
    ] },
    "nin-58": { q: "x", ok: 1, rows: [
      em("2026-07-12", 1500, "NARUTO ナルトカードゲーム 砂漠の我愛羅 忍-58 BANDAI 2004", "z639388638"),
      em("2026-08-02", 9700, "ナルト カードゲーム 砂瀑の我愛羅 忍-58 BANDAI 2004 NARUTO 我愛羅", "z653939796"),
      em("2026-08-07", 8316, "【y2906】 ナルト NARUTO カードゲーム 砂瀑の我愛羅 忍-58 ウルトラレア", "s1239538799"),
      em("2026-08-02", 6400, "NARUTO ナルト カードゲーム 砂瀑の我愛羅 忍-58 BANDAI 2003 ウルトラレア", "z655023742"),
    ] },
    "nin-83": { q: "x", ok: 1, rows: [
      em("2026-07-28", 1000, "【希少】【美品】NARUTO ナルト カードゲーム みたらしアンコ 忍-83 BANDAI 2005", "z643057706"),
      em("2026-10-16", 900, "NARUTO ナルト カードゲーム みたらしアンコ 忍-83 BANDAI 2005", "z704364756"),
      em("2026-10-05", 1000, "NARUTO ナルト カードゲーム みたらしアンコ 忍-83 BANDAI 2005", "z683936194"),
      em("2026-11-29", 870, "NARUTO-ナルト- カードゲーム みたらしアンコ 忍-83 ウルトラレア", "s1253884238"),
      em("2026-11-04", 1200, "NARUTO ナルト カードゲーム みたらしアンコ 忍-83 BANDAI 2003", "z693388428"),
    ] },
    "nin-86": { q: "x", ok: 1, rows: [
      em("2026-09-06", 3000, "NARUTO ナルト カードゲーム うちはサスケ 忍-86 BANDAI 2004", "s1243051574"),
      em("2026-10-31", 6500, "NARUTO CARDGAME ナルト カードゲーム 2004年 忍-86 うちはサスケ ・・・ BANDAI バンダイ トレカ", "m1250093602"),
      em("2026-10-11", 4700, "NARUTO うちはサスケ ナルト カードゲーム 忍-86 BANDAI ナルトカード", "z702438320"),
      em("2026-08-19", 6500, "NARUTO ナルト カードゲーム 忍-86 うちはサスケ UR BANDAI 2003", "z663810560"),
    ] },
  },
  mercari: {
    "nin-43": { q: "x", ok: 1, rows: [
      ha(139, 9.35, "バ*ル様 NARUTOカードゲーム 白 忍-43 ホロ仕様 2004年 ウルトラ", "m35298127032"),
      ha(119, 15.59, "NARUTOカードゲーム 忍-43 白、復刻版ウルトラレア", "m75239091933"),
      ha(159, 3.74, "え*り様 NARUTO ナルト カードゲーム ウルトラレア、復刻版白 忍-43", "m13334556474"),
      ha(162, 14.34, "1*読様 NARUTO カード忍-43、ウルトラレア、復刻版白", "m27101619860"),
      ha(14, 31.18, "NARUTO カードゲーム 白 忍-43", "m31680913933"),
      ha(44, 9.35, "t*a様 NARUTO カード 忍-43 白 希少 美品 『当時物』", "m13148914965"),
      ha(125, 207.88, "【絶版】白（ハク）忍-43 パック版UR NARUTOカードゲーム", "m57958589167"),
    ] },
    "nin-58": { q: "x", ok: 1, rows: [
      em("2026-10-08", 12800, "NARUTO カードゲーム 砂漠の我愛羅 忍-58 UR 2004年", "m75235474448"),
      em("2026-11-01", 5000, "ウルトラレア UR NARUTO 砂瀑の我愛羅 忍-58 2003年", "m95455593002"),
    ] },
    "nin-83": { q: "x", ok: 1, rows: [
      em("2026-10-19", 1480, "NARUTO ナルトカードゲーム みたらしアンコ 忍-83 UR ホロ 初期", "m30107936865"),
    ] },
    "nin-86": { q: "x", ok: 1, rows: [
      em("2026-10-11", 12222, "【極美品】 NARUTO カードゲーム うちはサスケ 忍-86 初期", "m44936101394"),
    ] },
  },
};
const somaReimp = (dbs) => {
  const r = {};
  for (const db of Object.values(dbs)) for (const [k, n] of Object.entries(REIMP.reimpressoes(db, AGORA))) r[k] = (r[k] || 0) + n;
  return r;
};
const ficam = (loja, k, reimp, dbs = LOJAS) => js(REIMP.analisa(k, dbs[loja], AGORA, reimp).k.map((v) => v[4]).sort());

test("nrtcg reimpressão: o que conta como venda de reimpressão", () => {
  // Outro ano no título conta; "復刻版" sem ano também (o Mercari não escreve
  // o ano da reimpressão). A tiragem do volume (2003) não conta.
  assert.deepEqual(js(REIMP.reimpressoes(LOJAS.yahoo, AGORA)), { "nin-58": 2, "nin-83": 3, "nin-86": 2 });
  assert.deepEqual(js(REIMP.reimpressoes(LOJAS.mercari, AGORA)), { "nin-43": 4, "nin-58": 1 });
  // Venda de mais de um ano não conta.
  const velho = { "nin-83": { ...LOJAS.yahoo["nin-83"], rows: LOJAS.yahoo["nin-83"].rows.map((r) => (r[3] === "z643057706" ? [Date.parse("2025-11-30T12:00:00+09:00"), ...r.slice(1)] : r)) } };
  assert.deepEqual(js(REIMP.reimpressoes(velho, AGORA)), { "nin-83": 2 });
  // Marca de época: 初期, 当時, パック版, 初版 ou o ano do volume.
  const c43 = REIMP.cards.find((c) => c.k === "nin-43");
  assert.equal(REIMP.temMarca("NARUTO カードゲーム 白 忍-43", c43), false);
  for (const t of ["NARUTO カードゲーム BANDAI 忍-43 白 初期", "t*a様 NARUTO カード 忍-43 白 希少 美品 『当時物』", "【絶版】白（ハク）忍-43 パック版UR NARUTOカードゲーム", "NARUTO ナルト カードゲーム 忍-43 白 BANDAI 2003年"]) assert.equal(REIMP.temMarca(t, c43), true, t);
});

test("nrtcg reimpressão: com 3 ou mais, o título sem ano precisa de marca", () => {
  const reimp = somaReimp(LOJAS);
  assert.deepEqual(reimp, { "nin-43": 4, "nin-58": 3, "nin-83": 3, "nin-86": 2 });
  // 忍-43 (1 de 2004 + 3 復刻版): "NARUTO カードゲーム 白 忍-43" sai nas duas
  // lojas; 初期, 当時物, パック版 e "2003年" ficam.
  assert.deepEqual(ficam("mercari", "nin-43", reimp), ["m13148914965", "m57958589167"]);
  assert.deepEqual(ficam("yahoo", "nin-43", reimp), ["z665276706", "z686482648"]);
  assert.deepEqual(js(REIMP.analisa("nin-43", LOJAS.mercari, AGORA, reimp).x), { "ano-diferente": 1, reedicao: 3, "sem-marca": 1 });
  // 忍-83 (três de 2005 no Yahoo): exatamente no corte, também sai.
  assert.deepEqual(ficam("yahoo", "nin-83", reimp), ["z693388428"]);
  assert.deepEqual(ficam("mercari", "nin-83", reimp), ["m30107936865"]);
  // 忍-86 (duas de 2004): abaixo do corte, o título sem ano continua valendo.
  assert.deepEqual(ficam("yahoo", "nin-86", reimp), ["z663810560", "z702438320"]);
  // Sem a soma, nada muda.
  assert.deepEqual(ficam("yahoo", "nin-43", undefined), ["z655479106", "z665276706", "z686482648"]);
});

test("nrtcg reimpressão: a soma é das lojas juntas", () => {
  // 忍-58: duas de 2004 no Yahoo e uma no Mercari. Sozinho, o Yahoo fica
  // abaixo do corte e o "y2906" sem ano vale; com o Mercari, são 3 e ele sai.
  const soYahoo = REIMP.exportaLojas({ yahoo: LOJAS.yahoo }, AGORA).yahoo;
  const juntas = REIMP.exportaLojas(LOJAS, AGORA);
  const linha = (txt, k) => txt.split("\n").find((l) => l.startsWith(k + "|"));
  assert.equal(lerExportacao(linha(soYahoo, "nin-58"))["nin-58"].length, 2);
  assert.equal(lerExportacao(linha(juntas.yahoo, "nin-58"))["nin-58"].length, 1);
  assert.match(linha(juntas.yahoo, "nin-58"), /\|x=ano-diferente:2,sem-marca:1$/);
  // É o mesmo que exportar cada loja com a soma.
  assert.equal(juntas.yahoo, REIMP.exporta(LOJAS.yahoo, AGORA, somaReimp(LOJAS)));
  assert.equal(juntas.mercari, REIMP.exporta(LOJAS.mercari, AGORA, somaReimp(LOJAS)));
});

// Perfil do HUNTER×HUNTER カードダスハイパーバトル no coletor de vendas
// (scripts/precos-vendas/extensao/perfis.js, 2026-12-09): o classificador
// com títulos de verdade do Yahoo e do Mercari medidos nas 6 partes e nas
// promos (hxh-hb-*), as regras decididas na medição (ano impresso, carta com
// película, Game Boy pelo nome) e o caminho até a CLI.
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
const NL = String.fromCharCode(10);
const js = (v) => JSON.parse(JSON.stringify(v));

// A lista de verdade das 10 partes e promos, do jeito que o popup lê.
const saida = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "hxh", "hxh-hb-", "--todos-menos", "x", "--nome", "hxh-hb"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const lista = N.leLista(saida);
const col = N.criaColeta(lista.cartas, lista.perfil);
// A carta pelo número impresso (C10, N07-2, C-K2).
const carta = (n) => col.cards.find((c) => c.n === n);
const cl = (titulo, n) => js(col.classifica(titulo, carta(n)));
const nums = (titulo) => js(col.nums(col.N(titulo)));

test("lista do hxh: 291 cartas das 6 partes e das promos, perfil hxh", () => {
  assert.equal(lista.perfil, "hxh");
  assert.equal(lista.prefixo, "hxh-hb-");
  assert.equal(lista.cartas.length, 291);
  assert.deepEqual(js(lista.cartas[0]), ["p1-c01", "C01", "Gon Freecss", "", "p1", 1999]);
  // A chave volta pro id do catálogo com o prefixo (hxh-hb-p4-n07-2).
  assert.deepEqual(js(lista.cartas.find((c) => c[1] === "N07-2")), ["p4-n07-2", "N07-2", "Scarlet Eyes & Kurapika", "", "p4", 2001]);
  assert.deepEqual(js(lista.cartas.find((c) => c[1] === "C-K2")), ["gb-c-k2", "C-K2", "Kurapika", "", "gb", 2000]);
  assert.deepEqual([...new Set(lista.cartas.map((c) => c[4]))], ["p1", "p2", "p3", "p4", "p5", "p6", "gb", "jf00", "jf01", "jf02"]);
});

test("hxh: avulsa com o número escrito de cada jeito", () => {
  // Yahoo
  assert.deepEqual(cl("ゾルディック家 伝説の一族 S34 HUNTER×HUNTER カードダスハイパーバトル", "S34"), { b: "r" });
  assert.deepEqual(cl("パクノダ No.C154 カードダスハイパーバトル HUNTER×HUNTER キルア ゴン", "C154"), { b: "r" });
  // ①②③ é a cópia à venda, não carta (o mesmo vendedor vende a ② e a ③).
  assert.deepEqual(cl("HUNTER×HUNTER●カードダスハイパーバトル●C45●トンパ③", "C45"), { b: "r" });
  assert.deepEqual(cl("HUNTER×HUNTER●カードダスハイパーバトル●C175●プレゼンター②", "C175"), { b: "r" });
  // Mercari: sem "ハイパーバトル", só o jogo e o número.
  assert.deepEqual(cl("HUNTER×HUNTER カードダス 絶体絶命 E10", "E10"), { b: "r" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス クラピカ 攻撃的思考 C33 ホロカード", "C33"), { b: "r" });
  // Promos da Jump Festa e do Game Boy, com hífen e em minúscula.
  assert.deepEqual(cl("HUNTER×HUNTER カードダス キルア 路地裏のひととき C-J9", "C-J9"), { b: "r" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス オーギュ S-K1", "S-K1"), { b: "r" });
  assert.deepEqual(nums("ハンターハンター カードダス ハイパーバトル c-j1 ゴン"), ["C-J1"]);
  // Hífen de outro tipo ("C−10", Mercari) e dois números colados.
  assert.deepEqual(cl("HUNTER×HUNTER 魂の盗人 キルア C−10ハイパーバトル", "C10"), { b: "r" });
  assert.deepEqual(cl("初期HUNTER×HUNTER【ノブナガ】ハイパーバトル『理論』C148N23", "C148"), { b: "x", w: "varios-numeros" });
  // "N.1.7-2" (a N17-2 escrita torta) não vira a N01.
  assert.deepEqual(nums("HUNTER×HUNTER カードダス クロロ N.1.7-2 剥がし済み"), []);
  // Número que não existe no catálogo não conta ("C300").
  assert.deepEqual(nums("HUNTER×HUNTER カードダス ハイパーバトル C300"), []);
  // O que parece número e não é: o código do vendedor, a máquina de 100
  // ienes, a "PART2" e a "S 2枚".
  assert.deepEqual(nums("★当時物 S35 ゴン HUNTER×HUNTER ハンターハンター カードダス ハイパーバトル トレカ H×H グッズ b SF88"), ["S35"]);
  assert.deepEqual(nums("非売品 バンダイ カードダス 100 ハイパーバトル ハンター×ハンター HUNTER×HUNTER Part 6 台紙"), []);
  assert.deepEqual(nums("HUNTER×HUNTER カードダス ハイパーバトル PART2 キルア S 2枚"), []);
});

test("hxh: outro jogo e outra カードダス do HxH saem", () => {
  // Masters e Miracle Battle não têm número no formato do Hyper Battle.
  assert.deepEqual(nums("HUNTER×HUNTER カードダス マスターズ No.23 クラピカ"), []);
  assert.deepEqual(nums("HUNTER×HUNTER カードダスマスターズ sp1"), []);
  assert.deepEqual(nums("HUNTER×HUNTER ミラクルバトルカードダス キルア 04/46"), []);
  // Com número do Hyper Battle e marca de outro produto (decisão de 09/12).
  assert.deepEqual(cl("HUNTER×HUNTER クロロ カードダス N10 ハイパーバトル ミラバト ジャンプ スキルハンター 幻影旅団 盗賊の極意", "N10"), { b: "x", w: "outro-produto" });
  // Sem HUNTER e sem personagem do HxH (o Hyper Battle do One Piece tem os
  // mesmos números), ou com outro jogo junto. "ドラゴン" não é a ゴン.
  assert.deepEqual(cl("カードダス ハイパーバトル C10 キラ", "C10"), { b: "x", w: "outro-jogo" });
  assert.deepEqual(cl("【値下げ中】バンダイ ハイパーバトル ドラゴン C144", "C144"), { b: "x", w: "outro-jogo" });
  assert.deepEqual(cl("【中古】アニメ系トレカ N15[レギュラーカード]：ネオン", "N15"), { b: "x", w: "outro-jogo" });
  // Personagem que só o HxH tem basta (Mercari, 11/2026).
  assert.deepEqual(cl("1999年 C10キルア 魂の盗人 ハイパーバトルカード", "C10"), { b: "r" });
  assert.deepEqual(cl("N19 ゴン カードダスハイパーバトル", "N19"), { b: "r" });
  assert.deepEqual(cl("【値下げ中】バンダイ ハイパーバトル イルミ C144", "C144"), { b: "r" });
  assert.deepEqual(cl("ジャンプフェスタ2000 バンダイ カードダス 4枚セット ハンターハンター ワンピース デジモン ハイパーバトル c-j1 dw-3", "C-J1"), { b: "x", w: "outro-jogo" });
});

test("hxh: ano impresso — o da parte, o 1999 do anime ou nenhum", () => {
  // P4–P6 dizem 2001 embaixo; o © 1999 está em toda carta.
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ゴン N19 BANDAI 2001", "N19"), { b: "r" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトル C161 1999 2001 ゴン", "C161"), { b: "r" });
  // O C10 é da P1 (1999): "BANDAI 2001" sai (¥25.000 no Yahoo, 12/2026).
  assert.deepEqual(cl("【キラ】HUNTER×HUNTER トレーディングカード カードダス ハイパーバトル C10 キルア BANDAI 2001", "C10"), { b: "x", w: "ano-diferente" });
  // O ano da Jump Festa é o do evento (a de 2000 foi em dez/1999), antes
  // ou depois do nome; o BANDAI 2000 da S-J2 continua valendo.
  assert.deepEqual(cl("ジャンプフェスタ2000 限定 HUNTER×HUNTER カードダス S-J1 ゴン", "S-J1"), { b: "r" });
  assert.deepEqual(cl("状態A 2001 ジャンプフェスタ S-J2 クラピカ カードダス HUNTER×HUNTER ハンターハンター", "S-J2"), { b: "r" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス クラピカ 束縛する中指の鎖 S-J2 BANDAI 2000", "S-J2"), { b: "r" });
  assert.deepEqual(cl("★ PSA9 C-J1 ゴン JF2001限定 ★ HUNTER×HUNTER カードダス 2000年 ★ 鑑定品 美品 ★", "C-J1"), { b: "g", g: "PSA9" });
  // A ホログラム de "カードダスマスターズ" com número do Hyper Battle: a marca manda.
  assert.deepEqual(cl("【ホログラム】HUNTER×HUNTER カードダスマスターズ 幻影旅団 S32・S33 2枚セット バンダイ 2001", "S32"), { b: "x", w: "outro-produto" });
});

test("hxh: carta com película (N07, N08, N17 e as -2)", () => {
  // "-2" vai pra carta de baixo.
  assert.deepEqual(cl("キルア N08-2 HUNTER×HUNTER カードダスハイパーバトル キラカード トレーディングカードゲーム", "N08-2"), { b: "r" });
  assert.deepEqual(nums("キルア N08-2 HUNTER×HUNTER カードダスハイパーバトル"), ["N08-2"]);
  // 未剥がし/UNPEELED vai pra carta inteira.
  assert.deepEqual(cl("★当時物 未剥がし N17 クロロ 隠しキラ HUNTER×HUNTER ハンターハンター カードダス ハイパーバトル トレカ H×H グッズ b SF88", "N17"), { b: "r" });
  assert.deepEqual(cl("即決◆ Unpeeled N08 Killua HUNTER×HUNTER CARDDASS HYPER BATTLE 未剥がし キルア ハンターハンター カードダス ハイパーバトル 【9】", "N08"), { b: "r" });
  // O número sozinho e as duas peças juntas ficam fora.
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトル N17 クロロ 隠れホロ 2001年 BANDAI 旧アニメ", "N17"), { b: "x", w: "pelicula-ambigua" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス クラピカ N07 N07-2", "N07"), { b: "x", w: "pelicula-ambigua" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス クラピカ N07 N07-2", "N07-2"), { b: "x", w: "pelicula-ambigua" });
  // A "NO8-2" (letra O) não é lida.
  assert.deepEqual(nums("★ハンターハンター★カードダスハイパーバトル★キルア★NO8-2ホロカード★隠しキラ★貴重★"), []);
  // Dano vem antes da película.
  assert.deepEqual(cl("【傷あり】HUNTER×HUNTER カードダス ハイパーバトル N07 クラピカ", "N07"), { b: "x", w: "danificada" });
});

test("hxh: Game Boy sem número vale pelo personagem", () => {
  assert.deepEqual(nums("[非売品]HUNTER×HUNTER カードダスハイパーバトル クラピカ 「ゲームボーイソフト HUNTER×HUNTER ハンターの系譜」購入特典"), ["C-K2"]);
  assert.deepEqual(cl("[非売品]HUNTER×HUNTER カードダスハイパーバトル ゴン 「ゲームボーイソフト HUNTER×HUNTER ハンターの系譜」購入特典", "C-K1"), { b: "r" });
  assert.deepEqual(cl("★ハンター×ハンター★カードダス ハイパーバトル★ゲームボーイ〜ハンターの系譜〜特典★非売品★キルア★BANDAI 2000★貴重★", "C-K4"), { b: "r" });
  // Dois personagens = duas cartas; a fita do jogo não é carta.
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ゲームボーイ特典 ヒソカ キルア", "C-K5"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(nums("GB ゲームボーイ ハンターの系譜 ソフトのみ ゴン HUNTER×HUNTER"), []);
  // O brinde do jogo de Game Boy Advance é outro produto.
  assert.deepEqual(nums("HUNTER×HUNTER ヒソカ ゲームボーイアドバンス特典"), []);
  // Sem ゲームボーイ/系譜, o nome sozinho não diz a carta.
  assert.deepEqual(nums("HUNTER×HUNTER カードダス ハイパーバトル ゴン キラ"), []);
  // Com número, o número manda.
  assert.deepEqual(nums("HUNTER×HUNTER カードダス ゲームボーイ ゴン C10"), ["C10"]);
});

test("hxh: lote, lacrado, papelaria, graduada", () => {
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトル C150 フェイタン C148 ノブナガ 2枚セット", "C150"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("初期 HUNTER×HUNTER【レオリオ】ハイパーバトルカードダス C135 4枚セット", "C135"), { b: "x", w: "lote" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス E01〜E09セット", "E01"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("ハンターハンター カードダス ハイパーバトル 未開封 C01 HUNTER×HUNTER", "C01"), { b: "x", w: "outro-produto" });
  // Promoção do vendedor numa avulsa não é lote (Mercari).
  assert.deepEqual(cl("ハンターハンター センリツ C110 ハイパーバトル ★2枚がお得★", "C110"), { b: "r" });
  assert.deepEqual(cl("ハンターハンター ゼノ C114 ハイパーバトル ★2枚購入で半額★", "C114"), { b: "r" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトル 4枚セット C150他", "C150"), { b: "x", w: "lote" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトル C163 クラピカ×３", "C163"), { b: "x", w: "lote" });
  // "剥がし済み" é a peça descolada: sem "-2" no título, ambígua.
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトルN07 クラピカ剥がし済み", "N07"), { b: "x", w: "pelicula-ambigua" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトル C10 キルア PSA 9", "C10"), { b: "g", g: "PSA9" });
  assert.deepEqual(cl("HUNTER×HUNTER カードダス ハイパーバトル C10 キルア 鑑定品", "C10"), { b: "x", w: "graduada-sem-nota" });
});

test("hxh: a busca de cada loja", () => {
  const P = N.perfil("hxh");
  assert.equal(P.termo("yahoo", col.cards), "ハイパーバトル ハンター");
  assert.equal(P.termo("130point", col.cards), "hunter x hunter hyper battle");
  assert.equal(P.consulta("mercari", carta("C146")), "HUNTER×HUNTER カードダス C146");
});

test("hxh: varredura distribui pelo número e a CLI lê a chave", () => {
  const agora = Date.UTC(2026, 11, 9, 12);
  const v = (dias, usd, t, id) => [agora - dias * 864e5, usd, t, id];
  const vendas = [
    v(1, 0.65, "ゾルディック家 伝説の一族 S34 HUNTER×HUNTER カードダスハイパーバトル", "a"),
    v(2, 1.2, "HUNTER×HUNTER カードダス 執事 S34", "b"),
    v(3, 21.5, "キルア N08-2 HUNTER×HUNTER カードダスハイパーバトル キラカード トレーディングカードゲーム", "c"),
    v(4, 5.9, "[非売品]HUNTER×HUNTER カードダスハイパーバトル クラピカ 「ゲームボーイソフト HUNTER×HUNTER ハンターの系譜」購入特典", "d"),
    v(5, 62, "HUNTER×HUNTER カードダス ハイパーバトル N17 クロロ 隠れホロ 2001年 BANDAI 旧アニメ", "e"),
  ];
  const db = col.distribui(vendas);
  assert.deepEqual(Array.from(db["p5-s34"].rows, (r) => r[3]), ["a", "b"]);
  assert.deepEqual(Array.from(db["p4-n08-2"].rows, (r) => r[3]), ["c"]);
  assert.deepEqual(Array.from(db["gb-c-k2"].rows, (r) => r[3]), ["d"]);
  assert.deepEqual(Array.from(db["p5-n17"].rows, (r) => r[3]), ["e"]);
  const txt = col.exporta(db, agora);
  assert.match(txt, /^p5-s34\|n2\|r=1:0\.7,2:1\.2\|/m);
  assert.match(txt, /^p5-n17\|n1\|r=\|e=\|g=\|x=pelicula-ambigua:1$/m);
  const r = lerExportacao(txt + NL);
  assert.deepEqual(r["gb-c-k2"], [[4, 5.9]]);
});

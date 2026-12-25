// Perfil do Dragon Ball Carddass 本弾 no coletor de vendas
// (scripts/precos-vendas/extensao/perfis.js, 2026-12-08): o classificador
// com títulos de verdade do Yahoo, do Mercari e do eBay medidos no 第1弾
// (dbc-h01, 1988), a busca de cada loja e o caminho até a CLI.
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

// A lista de verdade do 第1弾, do jeito que o popup lê.
const saida = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "dbc", "dbc-h01-", "dbc-h01"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const lista = N.leLista(saida);
const col = N.criaColeta(lista.cartas, lista.perfil);
const carta = (k) => col.cards.find((c) => c.k === k);
const cl = (titulo, k) => js(col.classifica(titulo, carta(k)));

test("lista do dbc: 42 cartas, perfil dbc, número só com dígitos", () => {
  assert.equal(lista.perfil, "dbc");
  assert.equal(lista.prefixo, "dbc-h01-");
  assert.equal(lista.cartas.length, 42);
  assert.deepEqual(js(lista.cartas[12]), ["13", "13", "Yamcha", "ヤムチャ", "h01", 1988]);
  // Número só com dígitos passa no perfil e não passa sem ele (o Hyper Battle
  // continua exigindo C/S/H/FP); perfil que não existe é erro.
  assert.throws(() => N.leLista(JSON.stringify({ cartas: lista.cartas })), /fora do formato/);
  assert.throws(() => N.leLista(JSON.stringify({ perfil: "xyz", cartas: lista.cartas })), /perfil desconhecido/);
});

test("dbc: avulsa do 第1弾, com o número escrito de cada jeito", () => {
  // Yahoo
  assert.deepEqual(cl("[当時物] BANDAI カードダス ドラゴンボール 本弾 1弾 No.2 孫悟空 / 1988年 初版 | sF552s", "2"), { b: "r" });
  assert.deepEqual(cl("【並中｜1988年｜初版｜ノーマル】 39 ランチ ドラゴンボール カードダス", "39"), { b: "r" });
  assert.deepEqual(cl("BANDAI ドラゴンボール カードダス No36 神龍 1988年 初版 当時物", "36"), { b: "r" });
  assert.deepEqual(cl("即決 ドラゴンボール カードダス 1弾 1988 No.42 ミスターポポ", "42"), { b: "r" });
  // Mercari: número circulado, colado no nome, depois do nome, "番"
  assert.deepEqual(cl("【1988年】 ドラゴンボール カードダス ⑬ヤムチャ 狼牙風風拳", "13"), { b: "r" });
  assert.deepEqual(cl("ドラゴンボール カードダス 本弾第1弾 4ピッコロ大魔王 1988年初版当時物", "4"), { b: "r" });
  assert.deepEqual(cl("⭐︎ルシフェル様専用⭐︎ドラゴンボール カードダス ランチ 30", "30"), { b: "r" });
  assert.deepEqual(cl("ドラゴンボールカードダス 孫悟空 9番 1988年製", "9"), { b: "r" });
  assert.deepEqual(cl("ドラゴンボール カードダス 本弾 第1弾 NO1 孫悟空 1988年初版当時物", "1"), { b: "r" });
  assert.deepEqual(cl("カードダス ドラゴンボール 第一弾 1988年 No.41 カリン様", "41"), { b: "r" });
  // Sem "Dragon Ball" no título, mas Carddass + o nome da carta.
  assert.deepEqual(cl("1988 初版 カードダス No.2 孫悟空 究極の必殺技 超かめはめ波", "2"), { b: "r" });
  // eBay
  assert.deepEqual(cl("1988 Dragon Ball Carddass Part 1 #13 Yamcha Bandai Japanese", "13"), { b: "r" });
  assert.deepEqual(cl("Dragon Ball Carddass Hondan No. 6 Shenron Prism 1988 Bandai", "6"), { b: "r" });
  // Spam de busca no fim ("★検索★ … PPカード") não tira a carta.
  assert.deepEqual(cl("【超極美品クラス】ドラゴンボール カードダス 1弾 1988年 初版 No.8 孫悟空 ★検索★ カードダス PPカード", "8"), { b: "r" });
  // Preço em iene não é ano.
  assert.deepEqual(cl("ドラゴンボール カードダス No.42 ミスターポポ 1988年 2000円", "42"), { b: "r" });
  // O "1" da Part 1 não é a carta 1 (eBay, 2026-12-08: "Part 1 Shenron #6"
  // virava 1 e 6 e caía como vários números).
  assert.deepEqual(js(col.nums(col.N("1988 Dragon Ball Japanese Carddass Part 1 Shenron #6"))), ["6"]);
  assert.deepEqual(cl("1988 Dragon Ball Japanese Carddass Part 1 Shenron #6 Bandai", "6"), { b: "r" });
  // "Card Game" em inglês ao lado de Carddass é descrição do vendedor.
  assert.deepEqual(cl("1988年製 ドラゴンボール 孫悟空 NO.2 カードダス バンダイ 当時物 希少 初版 Dragon Ball Card Game Carddass 鳥山明トレーディングカード", "2"), { b: "r" });
});

test("dbc: o número decide a carta (36 não é 6, 13 não é 3)", () => {
  assert.deepEqual(cl("BANDAI ドラゴンボール カードダス No36 神龍 1988年 初版 当時物", "6"), { b: "x", w: "sem-numero" });
  assert.deepEqual(cl("【1988年】 ドラゴンボール カードダス ⑬ヤムチャ 狼牙風風拳", "3"), { b: "x", w: "sem-numero" });
  assert.deepEqual(cl("ドラゴンボール カードダス 孫悟空 キラ", "1"), { b: "x", w: "sem-numero" });
  // "1988" não vira carta 19 nem 88; "24枚" e "42種" não viram carta.
  assert.deepEqual(js(col.nums(col.N("ドラゴンボール カードダス 1988 24枚 全42種 1弾"))), []);
});

test("dbc: reedição, outro ano, outra linha e outro 弾 ficam de fora", () => {
  // Reedições do próprio 第1弾 (1990 リメイク, 1995, 2008 Complete Box, REMIX)
  assert.deepEqual(cl("ドラゴンボール カードダス本弾 第1弾 No.1 孫悟空 武天老師直伝のかめはめ波だ 1990年リメイク版 キラ BANDAI", "1"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl("【マグネットローダー入/美品】ドラゴンボール カードダス 本弾 第1弾 ⑤ 亀仙人 1995年製 プリズム キラ 当時物 魔封波 折れ・白欠けなし", "5"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl("極美品/箱出し/No.5/亀仙人/ドラゴンボール/カードダス/本弾/part1/第1弾/2008年/プリズム/キラ/complete box◆Dragon ball Z Carddass", "5"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl("極美品/箱出し/本弾/6/神龍/第1弾/part1/ドラゴンボール/カードダス/プリズム/キラ/REMIX/リミックス◆Dragon ball Z Carddass/七龍珠/超", "6"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("ドラゴンボール カードダス 孫悟空 ジャーン拳グーッ 本弾 No7 第1弾 復刻版 BANDAI", "7"), { b: "x", w: "reedicao" });
  // 究極博版: "1988" impresso, mas outra tiragem (fora desde 2026-12-08).
  assert.deepEqual(cl("ドラゴンボール カードダス 本弾 No.2 孫悟空 究極の必殺技、超かめはめ波 1988年表記 究極博版", "2"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("★究極博 ドラゴンボール カードダス 1988年製 No.3 ピッコロ大魔王 キラカード パート1弾", "3"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("Dragon Ball Carddass Main No. 4 Piccolo Daimaoh 1988 Ultimate Expo Japan", "4"), { b: "x", w: "reedicao" });
  // "究極の必殺技" (nome da carta 2) não é o 究極博.
  assert.deepEqual(cl("ドラゴンボール カードダス No.2 孫悟空 究極の必殺技、超かめはめ波！ キラ 1988年製 初版", "2"), { b: "r" });
  // Outro produto (PP Card da Amada) e outra linha que recomeça do 1.
  assert.deepEqual(cl("ドラゴンボール アマダPPカード ０弾 No.１１ ヤムチャ【美品】", "11"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("ドラゴンボール カードダス スーパーバトル No.13 ヤムチャ 1988", "13"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("ドラゴンボールZ カードゲーム 1988 No.13 ヤムチャ", "13"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("Dragon Ball Card Game 1988 No.13 Yamcha", "13"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("ドラゴンボール カードダス 本弾 第2弾 No.13 ヤムチャ 1988", "13"), { b: "x", w: "outro-set" });
  // O 第17弾 e o 第26弾 (GT) recomeçam do 1, até com o mesmo nome.
  assert.equal(cl("ドラゴンボールZ カードダス 本弾 第17弾 No.13 グレートサイヤマン 1993年", "13").b, "x");
  assert.equal(cl("ドラゴンボールGT カードダス 本弾 No.2 孫悟空 1996", "2").b, "x");
  // Outro jogo com "本弾 第1弾" (SD Gundam, Rockman, Ranma também têm).
  assert.deepEqual(cl("5 SDガンダム カードダス 本弾 第1弾 プリズム No.1 νガンダム（ニューガンダム） 1988年 当時物", "1"), { b: "x", w: "outro-jogo" });
  assert.deepEqual(cl("BANDAI 1992 カードダス ロックマン パート1 No.3 プリズムカード キラカード 本弾 第1弾 当時物 バンダイ ロックマン4", "3"), { b: "x", w: "outro-jogo" });
  // Sem ano, sem 弾 e sem o nome: pode ser de qualquer set que repete o número.
  assert.deepEqual(cl("ドラゴンボール カードダス No.7", "7"), { b: "x", w: "sem-contexto" });
});

test("dbc: lote, vários números, graduada, dano e erro", () => {
  assert.deepEqual(cl("カードダス ドラゴンボール ヤムチャ 11・ウパ 32・変身した悟空 38 本弾 第1弾 当時品 孫悟空", "11"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("ドラゴンボール カードダス No.11 No.12 ヤムチャ 1988", "12"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("1988年製 ドラゴンボールカードダス No.8.9.10. 孫悟空", "9"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("ドラゴンボールカードカードダス 孫悟空 9番 1988年製 など ６枚", "9"), { b: "x", w: "lote" });
  assert.deepEqual(cl("ドラゴンボール カードダス ピッコロ大魔王 No.3 2枚セット 1988", "3"), { b: "x", w: "lote" });
  assert.deepEqual(cl("[当時物] カードダス ドラゴンボール(本弾) 1弾 初版 ノーマルカード No.7 ～ No.15 / 1988年", "7").b, "x");
  assert.deepEqual(cl("【ARS9】1988年製 No.35 ドラゴンボール カードダス", "35"), { b: "g", g: "ARS9" });
  assert.deepEqual(cl("ドラゴンボール カードダス No.1 孫悟空 1988 PSA 8", "1"), { b: "g", g: "PSA8" });
  assert.deepEqual(cl("BANDAI ドラゴンボール カードダス No.10 孫悟空 棒よのびろーッ!! 1988年 初版 当時物 一部折れあり", "10"), { b: "x", w: "danificada" });
  assert.deepEqual(cl("ドラゴンボール カードダス 1988年 ③ピッコロ大魔王 （打痕あり）", "3"), { b: "x", w: "danificada" });
  assert.deepEqual(cl("h*t様 1988年製 当時もの！No.41 カリン様（エラーカード）", "41"), { b: "e" });
});

test("dbc: a busca de cada loja leva o ano do set; nome igual divide a busca", async () => {
  const P = N.perfil("dbc");
  assert.equal(P.termo("yahoo", col.cards), "ドラゴンボール カードダス 1988");
  // Fatias de data do 130point: o mesmo termo em inglês da busca por carta.
  assert.equal(P.termo("130point", col.cards), "dragon ball carddass 1988");
  assert.equal(P.termo("130point", col.cards), P.consulta("130point", carta("13")));
  assert.equal(P.consulta("mercari", carta("13")), "ドラゴンボール カードダス 1988 ヤムチャ");
  assert.match(P.consulta("130point", carta("13")), /1988/);
  // O laço com a consulta do perfil: as seis cartas 孫悟空 buscam uma vez só.
  const buscas = [];
  const db = {};
  const fim = await N.roda({
    cards: col.cards, db, pausa: [0, 0], sorteio: () => 0,
    consulta: (c) => P.consulta("mercari", c),
    busca: async (q) => { buscas.push(q); return { itens: [{ t: "x", usd: 1, ms: 1, id: q }], ok: true }; },
    dorme: async () => {}, parar: () => false, avisa: () => {}, grava: async () => {},
  });
  assert.equal(fim, "fim");
  assert.equal(buscas.filter((q) => q.endsWith(" 孫悟空")).length, 1);
  assert.equal(buscas.length, new Set(lista.cartas.map((c) => c[3])).size);
  assert.equal(db["7"].q, "ドラゴンボール カードダス 1988 孫悟空");
  assert.deepEqual(js(db["7"].rows), js(db["1"].rows));
});

test("dbc: varredura do Yahoo distribui pelo número e a CLI lê a chave", () => {
  const agora = Date.UTC(2026, 11, 8, 12);
  const v = (dias, usd, t, id) => [agora - dias * 864e5, usd, t, id];
  const vendas = [
    v(1, 6.24, "BANDAI ドラゴンボール カードダス No36 神龍 1988年 初版 当時物", "a"),
    v(2, 8.31, "【1988年】 ドラゴンボール カードダス ⑬ヤムチャ 狼牙風風拳", "b"),
    v(3, 5.92, "【並中｜1988年｜初版｜ノーマル】 39 ランチ ドラゴンボール カードダス", "c"),
    v(4, 0.62, "カードダス ドラゴンボール ヤムチャ 11・ウパ 32・変身した悟空 38 本弾 第1弾 当時品 孫悟空", "d"),
  ];
  const db = col.distribui(vendas);
  assert.deepEqual(Array.from(db["36"].rows, (r) => r[3]), ["a"]);
  assert.deepEqual(Array.from(db["6"].rows, (r) => r[3]), []);
  assert.deepEqual(Array.from(db["13"].rows, (r) => r[3]), ["b"]);
  assert.deepEqual(Array.from(db["11"].rows, (r) => r[3]), ["d"]);
  assert.deepEqual(Array.from(db["38"].rows, (r) => r[3]), ["d"]);
  const txt = col.exporta(db, agora);
  assert.match(txt, /^13\|n1\|r=2:8\.3\|/m);
  assert.match(txt, /^11\|n1\|r=\|e=\|g=\|x=varios-numeros:1$/m);
  // A CLI volta pro id com --prefixo dbc-h01- + a chave.
  const r = lerExportacao(txt + NL);
  assert.deepEqual(r["36"], [[1, 6.2]]);
  assert.deepEqual(r["6"], []);
  // Fatias do 130point (junta/fecha): o mesmo número do perfil, e não o pad
  // do One Piece; a carta sem venda fecha como zero confirmado.
  const fatiado = {};
  col.junta(fatiado, vendas);
  assert.deepEqual(Array.from(fatiado["36"].rows, (x) => x[3]), ["a"]);
  assert.deepEqual(Array.from(fatiado["13"].rows, (x) => x[3]), ["b"]);
  assert.equal(fatiado["6"], undefined);
  col.fecha(fatiado);
  assert.deepEqual([fatiado["6"].rows.length, fatiado["6"].ok, fatiado["6"].v], [0, 1, 1]);
});

// ── O 本弾 inteiro numa lista só (2026-12-25) ───────────────────────────────
const todas = N.leLista(execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "dbc", "dbc-", "dbc-h*", "--nome", "dbc"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 24 }));
const geral = N.criaColeta(todas.cartas, todas.perfil);
const setsDe = (titulo) => js(geral.cards.filter((c) => geral.classifica(titulo, c).b === "r").map((c) => c.s + "-" + c.n));

test("dbc inteiro: 31 sets, e o número com letra fica de fora", () => {
  assert.equal(new Set(todas.cartas.map((c) => c[4])).size, 31);
  assert.equal(todas.cartas.length, 1300);
});

test("dbc inteiro: o 弾 ou o ano dizem o set; sem os dois, ninguém leva a venda", () => {
  // O No.3 existe no 第1弾 (1988), no 第17弾 (1993), no 第26弾 (1996) e no 特別弾 (1997).
  assert.deepEqual(setsDe("ドラゴンボール カードダス 本弾 第17弾 No.3"), ["h17-3"]);
  assert.deepEqual(setsDe("ドラゴンボール カードダス 本弾 1993年 No.3"), ["h17-3"]);
  assert.deepEqual(setsDe("ドラゴンボール カードダス 本弾 1994年 No.3"), ["h17-3"], "um ano de folga");
  assert.deepEqual(setsDe("ドラゴンボールGT カードダス 本弾 1996年 No.3"), ["h26-3"]);
  assert.deepEqual(setsDe("ドラゴンボールGT カードダス 本弾 特別弾 No.3"), ["h31-3"]);
  assert.deepEqual(setsDe("ドラゴンボール カードダス 本弾 No.3"), []);
  assert.deepEqual(setsDe("ドラゴンボール カードダス 本弾 1990年 No.3"), [], "reedição do 第1弾");
  // Número que só existe num set, com o nome ou o "本弾", dispensa o ano.
  assert.deepEqual(setsDe("[B98-A9 ] ドラゴンボール 本弾 454 人造人間16号 当時物 カードダス キラ プリズム BANDAI CR"), ["h11-454"]);
  assert.deepEqual(setsDe("ドラゴンボールZ カードダス No.454"), [], "sem nome e sem 本弾, pode ser de outra linha");
  assert.deepEqual(setsDe("ドラゴンボールZ カードダス 本弾 No.43 悟空＆悟飯＆悟天 キラ").includes("h02-43"), false, "a No.43 悟空 é outra carta");
  assert.deepEqual(setsDe("1993年製 ドラゴンボール カードダス めちゃんこプロジェクト No.1 孫悟空&悟飯"), []);
  assert.deepEqual(setsDe("製造線なし　ドラゴンボールカードダス　本弾　第3弾　90 ベジータ　1989年"), []);
  assert.deepEqual(setsDe("1995年 ドラゴンボールカードダス #354 & No.1000"), []);
  // GT pede GT ou 弾: "1996" sozinho pode ser o Super Battle reeditado.
  assert.deepEqual(setsDe("ドラゴンボール カードダス No.6 1996年"), []);
  assert.deepEqual(setsDe("【香港版】ドラゴンボールZ カードダス No.294 孫悟空 萬變咭"), []);
  assert.deepEqual(setsDe("ドラゴンボール カードダス 1995年 No.35 ブルマ"), [], "reedição de 1995, e não o GT de 1996");
  assert.deepEqual(setsDe("ドラゴンボールGT カードダス 本弾 1988年 No.3"), [], "GT não é de 1988");
});

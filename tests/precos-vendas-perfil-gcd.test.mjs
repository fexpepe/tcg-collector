// Perfil do SDガンダム カードダス 本弾 no coletor de vendas
// (scripts/precos-vendas/extensao/perfis.js, 2026-12-09): o classificador
// com títulos de verdade do Yahoo e do Mercari medidos no 第1弾 (gcd-wd01,
// 1988), a busca de cada loja e o caminho até a CLI.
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
const saida = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "gcd", "gcd-wd01-", "gcd-wd01"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const lista = N.leLista(saida);
const col = N.criaColeta(lista.cartas, lista.perfil);
const carta = (k) => col.cards.find((c) => c.k === k);
const cl = (titulo, k) => js(col.classifica(titulo, carta(k)));
const nums = (titulo) => js(col.nums(col.N(titulo)));

test("lista do gcd: 41 cartas, perfil gcd, etiqueta wd01", () => {
  assert.equal(lista.perfil, "gcd");
  assert.equal(lista.prefixo, "gcd-wd01-");
  assert.equal(lista.cartas.length, 41);
  assert.deepEqual(js(lista.cartas[0]), ["1", "1", "Nu Gundam", "νガンダム", "wd01", 1988]);
  // Carta com o nome japonês só no `name` do catálogo (ボール, ズゴッグ, ドダイYS).
  assert.deepEqual(js(lista.cartas[12]), ["13", "13", "ボール", "", "wd01", 1988]);
});

test("gcd: avulsa do 第1弾, com o número escrito de cada jeito", () => {
  // Yahoo
  assert.deepEqual(cl("カードダス　SDガンダムワールド　No.1　νガンダム　ニューガンダム　1988年　最初期版", "1"), { b: "r" });
  assert.deepEqual(cl("1988年 バンダイ カードダス SDガンダム キラカード No2 RX-93 νガンダム 当時物", "2"), { b: "r" });
  assert.deepEqual(cl("当時物/サザビー/4/本弾/第1弾/part1/スーパーディフォルメガンダムワールド/カードダス/キラ/プリズム◆GUNDAM/CARDdass/SDガンダム", "4"), { b: "r" });
  assert.deepEqual(cl("5 SDガンダム カードダス 本弾 第1弾 プリズム 1 νガンダム（ニューガンダム） 1988年 当時物", "1"), { b: "r" });
  assert.deepEqual(cl("SDガンダム カードダス 本弾1弾 6 ジオング キラ プリズム 当時物", "6"), { b: "r" });
  assert.deepEqual(cl("当時物 コピーガードなし スーパーディフォルメ ガンダムワールド 4 サザビー カードダス キラ プリズム BANDAI SDガンダム", "4"), { b: "r" });
  assert.deepEqual(cl("SDガンダム カードダス 本弾 νガンダム① 当時物", "1"), { b: "r" });
  // Mercari: apóstrofo, círculo comum e NEGATIVO (❷: o NFKC não resolve),
  // círculo longe do nome, número colado ("No.1νガンダム").
  assert.deepEqual(cl("SD ガンダム カードダス 本弾 1弾 4’ サザビー", "4"), { b: "r" });
  assert.deepEqual(cl("【良品】SD ガンダム カードダス ② νガンダム 1988年製 本弾 キラ", "2"), { b: "r" });
  assert.deepEqual(cl("1988年 BANDAI SDガンダム カードダス ❷ RX-93 νガンダム", "2"), { b: "r" });
  assert.deepEqual(cl("SDガンダム カードダス νガンダム 当時物 プリズム　②", "2"), { b: "r" });
  assert.deepEqual(cl("【初版/コピーガード無】1988 SDガンダムカードダスNo.1νガンダム当時物", "1"), { b: "r" });
  assert.deepEqual(cl("1988年 SDガンダム カードダス 本弾 第1弾 18 アムロ", "18"), { b: "r" });
  // "1980年代" é a década, não outro ano.
  assert.deepEqual(cl("SDガンダム　カードダス　νガンダム　No.1　1980年代の古いカード", "1"), { b: "r" });
  // "カードダス20" é a máquina de 20 ienes, não o 20th.
  assert.deepEqual(cl("SDガンダム カードダス20 本弾 第1弾 No.6 ジオング キラ 1988年", "6"), { b: "r" });
});

test("gcd: código do modelo e HP não são número de carta", () => {
  assert.deepEqual(nums("SDガンダム カードダス MSN-02 ジオング キラ プリズム 1988年"), []);
  assert.deepEqual(nums("SDガンダム カードダス RX-93 νガンダム プリズム キラ HP200"), []);
  assert.deepEqual(nums("当時物 SDガンダム カードダス No.6 ジオング キラ プリズム 1988年 バンダイ MSN-02"), ["6"]);
  assert.deepEqual(nums("SDガンダム カードダス ① RX-93 νガンダム キラ プリズム バンダイ 当時物"), ["1"]);
  // νガンダム (1 e 2) e ジオング (5 e 6) sem número: não dá pra saber qual.
  assert.deepEqual(cl("SDガンダム カードダス RX-93 νガンダム 1988年製 本弾 キラ", "1"), { b: "x", w: "sem-numero" });
  assert.deepEqual(cl("SDガンダム カードダス RX-93 νガンダム 1988年製 本弾 キラ", "2"), { b: "x", w: "sem-numero" });
  assert.deepEqual(cl("1988年 当時物 SDガンダム カードダス MSN-02 ジオング キラ プリズム バンダイ", "5"), { b: "x", w: "sem-numero" });
  // "1988" não vira carta 19 nem 88; "40枚" e "36種" não viram carta.
  assert.deepEqual(nums("ガンダム カードダス 本弾 1弾 パート1 ノーマル 40枚 全36種 1988年"), []);
});

test("gcd: número de 1 a 41 só vale com o nome da carta ou o 第1弾", () => {
  // Outra série com o mesmo número (o "No.21 サザビー" e o "No.10 ν-ガンダム" de 1989).
  assert.deepEqual(cl("SDガンダム カードダス No.21 サザビー MSN-04 キラ/1989年", "21"), { b: "x", w: "sem-contexto" });
  assert.deepEqual(cl("カードダス◆SDガンダム No.10 RX-93 ν-ガンダム◆キラ/1989年", "10"), { b: "x", w: "sem-contexto" });
  // Carta moderna (Gジェネ エターナル) com "本弾" no título.
  assert.deepEqual(cl("極美品/Zガンダム/6/機動戦士Zガンダム/ジージェネレーションエターナル/Gジェネ/プリズム/キラ/カードダス◆SDガンダム/本弾/carddass", "6"), { b: "x", w: "sem-contexto" });
  // Outro produto de 1988 que recomeça do 1 (com "パート1", que parece o 第1弾).
  assert.deepEqual(cl("1988年カードダス「SD戦国武将列伝 パート1」No.2「大将 豊臣秀吉」希少", "2"), { b: "x", w: "outro-jogo" });
  // O ano sozinho não basta.
  assert.deepEqual(cl("SDガンダム カードダス No.7 1988年", "7"), { b: "x", w: "sem-contexto" });
  // Outra linha com o nome da carta.
  assert.deepEqual(cl("バンダイ カードダス SDガンダム ネオバトル キラ プリズム 4 サザビー", "4"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("SDガンダム外伝 カードダス No.5 ジオング 1989", "5"), { b: "x", w: "outro-set" });
  // O nome da carta dentro de outro nome (量産型νガンダム, 武者νガンダム, HWS装着型νガンダム).
  assert.deepEqual(cl("閃光のハサウェイ カードダス ガンダム クスィーガンダム VS 量産型νガンダム ①", "1"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("[C76-H63 ] 美品 当時物 SDガンダム 法術士νガンダム ② カードダス キラ プリズム", "2"), { b: "x", w: "outro-set" });
  assert.deepEqual(cl("SDガンダム カードダス No.1 HWS装着型νガンダム キラ", "1"), { b: "x", w: "outro-set" });
  // Outro jogo da カードダス com o 1弾 e o No.1 no título (Mercari, 03/2026).
  assert.deepEqual(cl("美品 ドラゴンボール カードダス 本弾 1弾 No.1 孫悟空 1988", "1"), { b: "x", w: "outro-jogo" });
  // "SDガンダム 2番 ニューガンダム" (Mercari): o 番 também é número.
  assert.deepEqual(cl("SDガンダム 2番 ニューガンダム", "2"), { b: "r" });
  // Outro 弾 do 本弾.
  assert.deepEqual(cl("SDガンダム カードダス 本弾 第2弾 No.4 サザビー キラ", "4"), { b: "x", w: "outro-set" });
});

test("gcd: reedição, outro ano, lote, graduada, dano", () => {
  assert.deepEqual(cl("極美品/ジオング/5/スーパーディフォルメガンダムワールド/本弾/20th/カードダス/キラ/プリズム◆GUNDAM/CARDdass/SDガンダム/rare", "5"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("極美品/ニューガンダム/νガンダム/本弾/No.2/30th/スーパーディフォルメガンダムワールド/カードダス/キラ/プリズム◆GUNDAM/SDガンダム", "2"), { b: "x", w: "reedicao" });
  // Tiragem de 1989 do 第1弾: outro ano no título fica de fora, como no dbc.
  assert.deepEqual(cl("1989年 BANDAI SDガンダム カードダス ❻ MSN-02 ジオング", "6"), { b: "x", w: "ano-diferente" });
  assert.deepEqual(cl("【保管品】K4406 バンダイ カードダス SDガンダム 第1弾 ニューガンダム νガンダム RX-93 No.1/No.2 ２枚セット 1988年 当時物", "1"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("SDガンダム カードダス No.1 νガンダム 2枚セット 1988", "1"), { b: "x", w: "lote" });
  assert.deepEqual(cl("SDガンダム カードダス プリズム PSA 鑑定品 1988 初版 本弾 パート1 No1 νガンダム ニューガンダム SD GUNDAM CARDDASS", "1"), { b: "x", w: "graduada-sem-nota" });
  assert.deepEqual(cl("SDガンダム カードダス No.1 νガンダム 1988 PSA 9", "1"), { b: "g", g: "PSA9" });
  assert.deepEqual(cl("【劣品】SD ガンダム カードダス ① νガンダム 1988年製 本弾 キラ", "1"), { b: "x", w: "danificada" });
});

test("gcd: a busca de cada loja leva o ano; nome igual divide a busca", async () => {
  const P = N.perfil("gcd");
  assert.equal(P.termo("yahoo", col.cards), "SDガンダム カードダス 1988");
  assert.equal(P.consulta("mercari", carta("6")), "SDガンダム カードダス 1988 ジオング");
  // Nome curto na busca ("マチルダさん", "ガズR"/"ガズL") e o japonês do `name`.
  assert.equal(P.consulta("mercari", carta("16")), "SDガンダム カードダス 1988 マチルダ");
  assert.equal(P.consulta("mercari", carta("39")), "SDガンダム カードダス 1988 ガズ");
  assert.equal(P.consulta("mercari", carta("13")), "SDガンダム カードダス 1988 ボール");
  const buscas = [];
  const db = {};
  const fim = await N.roda({
    cards: col.cards, db, pausa: [0, 0], sorteio: () => 0,
    consulta: (c) => P.consulta("mercari", c),
    busca: async (q) => { buscas.push(q); return { itens: [{ t: "x", usd: 1, ms: 1, id: q }], ok: true }; },
    dorme: async () => {}, parar: () => false, avisa: () => {}, grava: async () => {},
  });
  assert.equal(fim, "fim");
  // 4 ザク, 2 νガンダム, 2 ジオング… e as duas ガズ numa busca só.
  assert.equal(buscas.filter((q) => q.endsWith(" ザク")).length, 1);
  assert.equal(buscas.filter((q) => q.endsWith(" ガズ")).length, 1);
  assert.equal(buscas.length, new Set(col.cards.map((c) => P.consulta("mercari", c))).size);
});

test("gcd: varredura distribui pelo número e a CLI lê a chave", () => {
  const agora = Date.UTC(2026, 11, 9, 12);
  const v = (dias, usd, t, id) => [agora - dias * 864e5, usd, t, id];
  const vendas = [
    v(1, 4.33, "当時物 SDガンダム カードダス No.6 ジオング キラ プリズム バンダイ 1988年", "a"),
    v(2, 3.93, "SDガンダムワールド カードダス No.4 MSN-04 サザビー キラ プリズム 1988年 当時物 BANDAI", "b"),
    v(3, 2.14, "当時物 SDガンダム カードダス No.6 ジオング キラ プリズム 1988年 バンダイ MSN-02", "c"),
    v(4, 9.9, "【保管品】K4406 バンダイ カードダス SDガンダム 第1弾 ニューガンダム νガンダム RX-93 No.1/No.2 ２枚セット 1988年 当時物", "d"),
  ];
  const db = col.distribui(vendas);
  assert.deepEqual(Array.from(db["6"].rows, (r) => r[3]), ["a", "c"]);
  // O "MSN-02" e o "MSN-04" não mandam a venda pra carta 2 nem pra 4 errada.
  assert.deepEqual(Array.from(db["2"].rows, (r) => r[3]), ["d"]);
  assert.deepEqual(Array.from(db["4"].rows, (r) => r[3]), ["b"]);
  const txt = col.exporta(db, agora);
  assert.match(txt, /^6\|n2\|r=1:4\.3,3:2\.1\|/m);
  assert.match(txt, /^1\|n1\|r=\|e=\|g=\|x=varios-numeros:1$/m);
  const r = lerExportacao(txt + NL);
  assert.deepEqual(r["4"], [[2, 3.9]]);
});

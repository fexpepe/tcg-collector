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

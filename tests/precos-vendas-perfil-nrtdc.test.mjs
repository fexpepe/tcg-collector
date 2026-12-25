// Perfil da データカードダス ナルティメットカードバトル (2005–2007) no coletor de
// vendas (scripts/precos-vendas/extensao/perfis.js, 2026-12-08): o
// classificador com títulos de verdade do Yahoo e do Mercari medidos no
// 第3弾 (nrt-dc-s03), a busca de cada loja e o caminho até a CLI.
//
// A regra que esses testes guardam (decisão do Fernando, 2026-12-08, segunda
// rodada): a carta vale em QUALQUER tiragem do mesmo número, na estreia e no
// retorno (DN-001T3, o DN-051T do 第3弾): "DN-0xxT", T3, T4, T5, "第4弾"…
// Folha de combo (TJ/TK/TC2 e "背景違い"), lote, promo, graduada, defeito e
// outra série (Mission/Formation) continuam fora. Na primeira rodada, no
// mesmo dia, o retorno só contava com "T3"/"3弾" no título.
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

// A lista de verdade do 第3弾, do jeito que o popup lê.
const saida = execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "naruto", "nrt-dc-", "nrt-dc-s03"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const lista = N.leLista(saida);
const col = N.criaColeta(lista.cartas, lista.perfil);
const carta = (k) => col.cards.find((c) => c.k === k);
const cl = (titulo, k) => js(col.classifica(titulo, carta(k)));
const nums = (titulo) => js(col.nums(col.N(titulo)));

test("lista do Card Battle 第3弾: 41 cartas, perfil nrtdc, set pelo 弾", () => {
  assert.equal(lista.perfil, "nrtdc");
  assert.equal(lista.prefixo, "nrt-dc-");
  assert.equal(lista.cartas.length, 41);
  // Estreia sem sufixo, retorno com: a chave é o id sem o "nrt-dc-".
  assert.deepEqual(js(lista.cartas.find((c) => c[0] === "dn-066")), ["dn-066", "DN-066", "Orochimaru", "大蛇丸", "cb3", 2006]);
  assert.deepEqual(js(lista.cartas.find((c) => c[0] === "dn-001t3")), ["dn-001t3", "DN-001T3", "Naruto Uzumaki", "うずまきナルト", "cb3", 2006]);
  assert.deepEqual(js(lista.cartas.find((c) => c[0] === "dn-051t")), ["dn-051t", "DN-051T", "Nine-Tails Naruto", "九尾のナルト", "cb3", 2006]);
  assert.equal(lista.cartas.filter((c) => !/T/.test(c[1])).length, 17);
  // O Card Game de 2002 segue no perfil dele.
  const nrt = JSON.parse(execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "naruto", "nrt-", "nrt-s01"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  assert.equal(nrt.perfil, "nrtcg");
});

test("nrtdc: o código de cada jeito que os títulos escrevem", () => {
  assert.deepEqual(nums("NARUTO ナルティメットカードバトル 大蛇丸 DN-066T"), ["DN-66"]);
  assert.deepEqual(nums("ナルティメットカードバトル　うちはサスケ DN068T"), ["DN-68"]);
  assert.deepEqual(nums("NARUTO ナルティメットカードバトル　DN -070Ｔ白"), ["DN-70"]);
  assert.deepEqual(nums("白 ハク　ナルティメットカードバトル （DN-070T）激レア NAR"), ["DN-70"]);
  assert.deepEqual(nums("【#DN051T 九尾のナルト 破壊の一撃】"), ["DN-51"]);
  // A promo (DNP-) é outra numeração.
  assert.deepEqual(nums("M*P様 NARUTO ナルティメットカードバトル 九尾のナルト DNP-007"), ["DNP-7"]);
  // O sufixo fica à parte; "③" é marca do anúncio, não o T3.
  assert.deepEqual(js(col.codigos(col.N("DN-066T4 大蛇丸"))), [{ n: "DN-66", suf: "T4" }]);
  assert.deepEqual(js(col.codigos(col.N("DN-012TC2 我愛羅"))), [{ n: "DN-12", suf: "TC2" }]);
  assert.deepEqual(js(col.codigos(col.N("ナルティメットカードバトル③ DN-051T③"))), [{ n: "DN-51", suf: "T" }]);
  assert.deepEqual(js(col.codigos(col.N("DN-071T 3枚セット"))), [{ n: "DN-71", suf: "T" }]);
});

test("nrtdc: estreia do 第3弾 vale com \"DN-0xxT\" (Yahoo e Mercari, 2026-12-08)", () => {
  assert.deepEqual(cl("プ*迎様 大蛇丸 初代火影 UR DN-066T【ナルティメットカードバトル】", "dn-066"), { b: "r" });
  assert.deepEqual(cl("大蛇丸 初代火影 金背景 DN-066T【ナルティメットカードバトル】", "dn-066"), { b: "r" });
  assert.deepEqual(cl("ナルティメットカードバトル　大蛇丸　爆レア　DN-066T", "dn-066"), { b: "r" });
  assert.deepEqual(cl("t*a様 良品】ナルト ナルティメットカードバトル うちはイタチ DN-067T", "dn-067"), { b: "r" });
  // A loja chama a série de "カードゲーム" também: não é o Card Game de 2002.
  assert.deepEqual(cl("【極美品】うちはイタチ DN-067T 爆レア NARUTO カードゲーム", "dn-067"), { b: "r" });
  assert.deepEqual(cl("ナルティメットカードバトル　うちはサスケ DN068T", "dn-068"), { b: "r" });
  assert.deepEqual(cl("白 魔鏡氷晶 DN-070T【ナルティメットカードバトル】", "dn-070"), { b: "r" });
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル　DN -070Ｔ白", "dn-070"), { b: "r" });
  // O 弾 do próprio set no título não atrapalha.
  assert.deepEqual(cl("美品 NARUTO ナルティメットカードバトル 第3弾 白 DN-070T", "dn-070"), { b: "r" });
});

test("nrtdc: na estreia, outro 弾 conta (T4/T5 e 4弾/5弾); a folha de combo não", () => {
  // Yahoo: o mesmo vendedor separa o 弾 no título; o 第4弾 é a DN-071T4.
  assert.deepEqual(cl("★トレカ★アニメ★データカードダス ナルティメットカードバトル第4弾【#DN071T うずまきナルト おたまじゃくし】★", "dn-071"), { b: "r" });
  // Nenhum título da coleta escreve T4/T5 colado no número; a regra fica
  // guardada com títulos montados no formato das lojas.
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル 大蛇丸 DN-066T4", "dn-066"), { b: "r" });
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル ロック・リー DN-079T5", "dn-079"), { b: "r" });
  // "再録" é a mesma carta em outra tiragem: conta.
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル 大蛇丸 DN-066T 再録", "dn-066"), { b: "r" });
  // Duas tiragens do mesmo número no título são duas cartas.
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル 大蛇丸 DN-066T DN-066T4", "dn-066"), { b: "x", w: "varios-numeros" });
  // O sufixo da folha de combo (TJ, TK, TC2) é outro produto.
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル 我愛羅 DN-012TC2", "dn-012t3"), { b: "x", w: "outro-produto" });
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル うずまきナルト DN-001TJ", "dn-001t3"), { b: "x", w: "outro-produto" });
  // A folha de combo é outro produto, e "背景違い" na 081 é ela (¥7.700 e
  // ¥15.000 contra ~¥1.000 da avulsa, Mercari).
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル うちはイタチ DN-081T スペシャルコンボシート仕様 背景違い", "dn-081"), { b: "x", w: "outro-produto" });
  assert.deepEqual(cl("ネ*ト様 【超希少】美品 DN-081T うちはイタチ スペシャルコンボシート版", "dn-081"), { b: "x", w: "outro-produto" });
  assert.deepEqual(cl("NARUTO データカードダス うちはイタチ DN-081T 背景違い", "dn-081"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("DN-081T うちはイタチ 黒夢 背景ちがい ナルティメットカードバトル", "dn-081"), { b: "x", w: "reedicao" });
  // "Ver違い" é marca de versão: a estreia não tem (Yahoo, DN068T).
  assert.deepEqual(cl("★トレカ★アニメ★データカードダス ナルティメットカードバトル第3弾【#DN068T うちはサスケ 瞬刃舞】Ver違い★", "dn-068"), { b: "x", w: "reedicao" });
  // Ouro e prata da DN-067T (o 第4弾 trocou o holo) não são marca de 弾:
  // contam, como decidido; o risco vai anotado na PR.
  assert.deepEqual(cl("【ナルティメットカードバトル】DN-067T うちはイタチ 幻術 禍焔 【2006】【銀】", "dn-067"), { b: "r" });
  assert.deepEqual(cl("【ナルティメットカードバトル】DN-067T うちはイタチ 幻術 禍焔 【2006】【金】", "dn-067"), { b: "r" });
});

test("nrtdc: retorno do 第3弾 vale com qualquer tiragem do número", () => {
  // "DN-051T" é também a SR do 第2弾, e agora conta igual.
  assert.deepEqual(cl("【美品】NARUTO 九尾のナルト DN-051T ナルティメットカードバトル", "dn-051t"), { b: "r" });
  assert.deepEqual(cl("ま*も様 うちはサスケ　火遁・鳳仙火の術　DN-055T 箔押しレア　赤", "dn-055t3"), { b: "r" });
  assert.deepEqual(cl("【ナルト】ナルティメットカードバトル/砂瀑の我愛羅(ノーマル仕様)DN-012T", "dn-012t3"), { b: "r" });
  // O ano e a cor do foil não entram na regra.
  assert.deepEqual(cl("【ナルティメットカードバトル】DN-052T はたけカカシ 忍術 雷切弐連突 【2006】【紫】", "dn-052t"), { b: "r" });
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル うずまきナルト DN-054T 金箔", "dn-054t3"), { b: "r" });
  // O 弾 no título, o do set ou o de outro, não tira (o mesmo vendedor, Yahoo).
  assert.deepEqual(cl("★トレカ★アニメ★データカードダス ナルティメットカードバトル第3弾【#DN051T 九尾のナルト 破壊の一撃】2006年★", "dn-051t"), { b: "r" });
  assert.deepEqual(cl("★トレカ★アニメ★データカードダス ナルティメットカードバトル第2弾【#DN051T 九尾のナルト 破壊の一撃】2005年★", "dn-051t"), { b: "r" });
  // O próprio sufixo e o de outro 弾 contam.
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル うずまきナルト DN-001T3", "dn-001t3"), { b: "r" });
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル うちはサスケ DN-005T4", "dn-005t3"), { b: "r" });
  // Marca do anúncio não é sufixo: "①" (Mercari) e "1️⃣" (keycap, Mercari).
  assert.deepEqual(cl("ナルティメットカードバトル DN-055T うちはサスケ①", "dn-055t3"), { b: "r" });
  assert.deepEqual(cl("欲*！様 ナルティメットカードバトル うちはイタチ DN-081T1️⃣", "dn-081"), { b: "r" });
  // Fundo ou cor trocados seguem fora no retorno também (Mercari, 2026-12-08).
  assert.deepEqual(cl("DN-062T 九尾のナルト 渾身の一撃 ナルティメットカードバトル 背景ちがい", "dn-062t3"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("薬師カブト アナザーカラー DN-042T【ナルティメットカードバトル】", "dn-042t3"), { b: "x", w: "reedicao" });
  assert.deepEqual(cl("NARUTOナルティメットカードバトル うずまきナルト DN-054T 色違い", "dn-054t3"), { b: "x", w: "reedicao" });
});

test("nrtdc: lote, promo, outra carta, graduada e defeito saem", () => {
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル うずまきナルト DN-054T DN-071T 3枚セット", "dn-071"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("k*t様 ナルティメットカードバトル うちはイタチ DN-081T 2種類", "dn-081"), { b: "x", w: "lote" });
  assert.deepEqual(cl("ナルティメットカードバトル はたけカカシ DN-052T他", "dn-052t"), { b: "x", w: "lote" });
  assert.deepEqual(cl("m*n様 NARUTOナルティメットカードバトル カカシ DN 052T など", "dn-052t"), { b: "x", w: "lote" });
  assert.deepEqual(cl("ナルティメットカードバトル 複数枚DN-001から50まで、絵柄違い有※コンプリートではありません", "dn-001t3"), { b: "x", w: "lote" });
  // "1枚" e "番号N7" não são lote (Mercari, ¥9.000).
  assert.deepEqual(cl("ナルティメットカードバトル 良品 うちはサスケ DN-072T 赤箔1枚番号N7", "dn-072"), { b: "r" });
  assert.deepEqual(cl("ナルティメットカードバトル うちはイタチ DN-067T DN-133T", "dn-067"), { b: "x", w: "varios-numeros" });
  // Os números seguintes sem o "DN" (Yahoo, ¥8.200 pelas três).
  assert.deepEqual(cl("ナルティメットカードバトル うちはイタチ 3枚 DN-67T,100T,243T", "dn-067"), { b: "x", w: "varios-numeros" });
  assert.deepEqual(cl("【未開封】ナルト ナルティメットカードバトル 九尾のナルト DN-062T ナムコ限定 プロモ 非売品 NARUTO データカードダス", "dn-062t3"), { b: "x", w: "outro-produto" });
  // Nome de outra carta, sem o desta: número trocado (a 070 é o 白).
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル はたけカカシ DN-070T", "dn-070"), { b: "x", w: "outra-carta" });
  assert.deepEqual(cl("PSA10 NARUTO データカードダス うちはイタチ DN-067T", "dn-067"), { b: "g", g: "PSA10" });
  assert.deepEqual(cl("ナルティメットカードバトル うちはイタチ DN-067T PCG10 データカードダス ナルトカード", "dn-067"), { b: "g", g: "PCG10" });
  assert.deepEqual(cl("D*F様 ◎難あり【大蛇丸】ナルティメットカードバトル (DN-066T) NA", "dn-066"), { b: "x", w: "danificada" });
  // Outra série da Data Carddass no mesmo título: dois códigos, dois cards.
  assert.deepEqual(cl("NARUTO ナルティメットカードバトル ナルティメットミッション 九尾のナルト データカードダス DN-051T NM-003", "dn-051t"), { b: "x", w: "varios-numeros" });
  // Grafias do número: sem o zero e com o hífen antes do T.
  assert.deepEqual(cl("1円～ NARUTO-ナルト- ナルティメット カードバトル DN-72T うちはサスケ", "dn-072"), { b: "r" });
  assert.deepEqual(nums("NARUTO ナルティメットカードバトル 九尾のナルト 破壊の一撃 DN051-T レア"), ["DN-51"]);
});

test("nrtdc: busca de cada loja", () => {
  const P = N.perfil("nrtdc");
  // Mercari: nome + número sem o sufixo ("DN-070" casa o "DN-070T").
  assert.equal(P.consulta("mercari", carta("dn-070")), "ナルティメットカードバトル 白 DN-070");
  assert.equal(P.consulta("mercari", carta("dn-001t3")), "ナルティメットカードバトル うずまきナルト DN-001");
  // Yahoo varre a série inteira: o título quase nunca diz o 弾.
  assert.equal(P.termo("yahoo", col.cards), "ナルティメットカードバトル");
});

test("nrtdc: da exportação ao id do catálogo", () => {
  const db = { "dn-001t3": { q: "x", ok: 1, rows: [[Date.parse("2026-12-01"), 10, "NARUTO ナルティメットカードバトル うずまきナルト DN-001T3", "a1"]] } };
  const txt = col.exporta(db, Date.parse("2026-12-08"));
  assert.match(txt, /^dn-001t3\|n1\|r=7:10\.0\|/);
  assert.deepEqual(Object.keys(lerExportacao(txt)), ["dn-001t3"]);
});

// O jogo inteiro (2026-12-25): Mission, Formation, Cross e as promos entram no
// mesmo perfil. Títulos do Yahoo e do Mercari da varredura desse dia.
const tudo = N.leLista(execFileSync(process.execPath, [join(raiz, "scripts/precos-vendas/lista.mjs"), "naruto", "nrt-", "nrt-dc-*", "nrt-nf-*", "nrt-nx-*", "--nome", "nrtdc"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const colTudo = N.criaColeta(tudo.cartas, tudo.perfil);
const doNumero = (n) => colTudo.cards.find((c) => c.n === n);
const clT = (titulo, n) => js(colTudo.classifica(titulo, doNumero(n)));
const deQuem = (titulo) => js(colTudo.cartasDo(titulo).map((c) => c.n));

test("nrtdc inteiro: a lista aceita a linha toda, e cada número só repete na mesma carta", () => {
  assert.equal(tudo.perfil, "nrtdc");
  assert.ok(tudo.cartas.length >= 1500, String(tudo.cartas.length));
  assert.ok(doNumero("NM-001") && doNumero("NF-295") && doNumero("NX-294") && doNumero("NX-SPII") && doNumero("NFM-SP"));
  const porPad = {};
  for (const c of colTudo.cards) (porPad[colTudo.pad(c.n)] ||= []).push(c.n);
  for (const [p, l] of Object.entries(porPad)) if (l.length > 1) assert.ok(/^(DN|DNP|DMP)-/.test(p), `${p}: ${l}`);
});

test("nrtdc inteiro: o código diz a carta, seja qual for a série escrita no título", () => {
  assert.deepEqual(deQuem("ナルト ナルティメットクロス 第1章 うちはイタチ SR 暁 NX-040"), ["NX-040"]);
  assert.deepEqual(deQuem("NARUTO ナルティメットカードバトル うちはイタチ NX-130"), ["NX-130"]);
  assert.deepEqual(clT("NARUTO ナルティメットカードバトル うちはイタチ NX-130", "NX-130"), { b: "r" });
  assert.deepEqual(clT("ナルティメットミッション うちはサスケ 忌まわしき千鳥 NM-188", "NM-188"), { b: "r" });
  assert.deepEqual(deQuem("NARUTO ナルティメットクロス うずまきナルト NX-SPⅠ"), ["NX-SPI"]);
  assert.deepEqual(deQuem("ナルティメットクロス マクドナルド限定 NX-MAC001 うずまきナルト"), ["NX-MAC001"]);
  assert.deepEqual(clT("眞*丸様 ナルティメットフォーメーション　NF-338 NF-228 うちはイタ", "NF-338"), { b: "x", w: "varios-numeros" });
  // "NA10" e "NC50" soltos não são a NA-010 nem a NC-050.
  assert.deepEqual(deQuem("NARUTO カード NC20 まとめ"), []);
});

test("nrtdc inteiro: a promo vale como promo, e a folha de combo só com o sufixo dela", () => {
  assert.deepEqual(clT("希少非売品NARUTO ナルティメットカードバトル うずまきナルト連弾 DNP-019", "DNP-019"), { b: "r" });
  assert.deepEqual(clT("NARUTO ナルティメットカードバトル うちはサスケ プロモ DN-068T", "DN-068"), { b: "x", w: "promo" });
  assert.deepEqual(clT("ナルティメットカードバトル うずまきナルト DNP-030S", "DNP-030"), { b: "x", w: "outro-produto" });
  assert.deepEqual(clT("ナルティメットカードバトル うずまきナルト DNP-030S", "DNP-030S"), { b: "r" });
  assert.deepEqual(clT("ナルティメットカードバトル テマリ DN-039T", "DN-039TJ"), { b: "x", w: "outro-produto" });
  assert.deepEqual(clT("ナルティメットカードバトル コンボシート テマリ DN-039TJ", "DN-039TJ"), { b: "r" });
});

test("nrtdc inteiro: nome do catálogo com a fase entre parênteses e o mesmo personagem com outro nome", () => {
  assert.deepEqual(clT("NARUTO 疾風伝 ナルティメットフォーメーション うずまきナルト NF-001", "NF-001"), { b: "r" });
  assert.deepEqual(clT("ナルティメットカードバトル うずまきナルト DN-051T 破壊の一撃", "DN-051T"), { b: "r" }, "a carta é 九尾のナルト");
  assert.deepEqual(clT("ナルティメットフォーメーション 春野サクラ NF-001", "NF-001"), { b: "x", w: "outra-carta" });
});

test("título cortado no meio da nota é graduada, em qualquer perfil", () => {
  const t = "や*ん様 NARUTO ナルティメットカードバトル うちはサスケ DN113 P";
  assert.equal([...t].length, 40);
  assert.deepEqual(clT(t, "DN-113"), { b: "x", w: "graduada-sem-nota" });
  assert.deepEqual(clT("NARUTO ナルティメットカードバトル うちはサスケ DN113 P", "DN-113"), { b: "r" }, "título inteiro que acaba em P não foi cortado");
});

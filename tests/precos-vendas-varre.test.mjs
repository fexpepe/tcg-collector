// Coleta por termo num navegador de fundo (scripts/precos-vendas/varre.mjs) e a
// passagem do bruto pra exportação (exporta.mjs), 2026-12-25. Sem rede: o que
// se trava é o endereço (o que o robots.txt de cada loja libera), a leitura da
// página e a conta que chega à CLI.
import test from "node:test";
import assert from "node:assert/strict";
import { enderecos, leArgs, leMercari, leYahoo } from "../scripts/precos-vendas/varre.mjs";
import { carregaNucleo, exportaVarredura, horaDaColeta, leJsonl } from "../scripts/precos-vendas/exporta.mjs";
import { lerExportacao } from "../scripts/lib/precos-vendas.mjs";

test("endereços: só o que o robots.txt libera", () => {
  const y = new URL(enderecos.yahoo("ナルト", "", 2));
  assert.equal(y.pathname, "/closedsearch/closedsearch");
  assert.equal(y.searchParams.get("b"), "101");
  assert.equal(y.searchParams.has("n"), false, "o Yahoo pede que robô não use o n=");
  const m = new URL(enderecos.mercari("ナルト", "300-999", 3));
  assert.equal(m.pathname, "/search");
  assert.deepEqual([m.searchParams.get("status"), m.searchParams.get("price_min"), m.searchParams.get("price_max"), m.searchParams.get("page_token")], ["sold_out", "300", "999", "v1:3"]);
});

test("argumentos: o 130point não entra, e a faixa tem formato", () => {
  assert.throws(() => leArgs(["--loja", "130point", "--termo", "x", "--saida", "y"]), /130point/);
  assert.throws(() => leArgs(["--loja", "mercari", "--termo", "x", "--saida", "y", "--faixas", "300"]), /faixa/);
  assert.deepEqual(leArgs(["--loja", "yahoo", "--termo", "a", "--termo", "b", "--saida", "y"]).termos, ["a", "b"]);
});

test("leitura das páginas: Yahoo pelo __NEXT_DATA__, Mercari pela resposta da busca", () => {
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ a: { b: { listing: { totalResultsAvailable: 2, items: [{ auctionId: "x1", title: "T", price: 500, endTime: "2026-12-20T10:00:00+09:00" }, { auctionId: "x2", title: "U", price: 0 }] } } } })}</script>`;
  assert.deepEqual(leYahoo(html), { itens: [{ id: "x1", t: "T", jpy: 500, ms: Date.parse("2026-12-20T10:00:00+09:00"), img: "" }], total: 2 });
  assert.equal(leYahoo("<html></html>"), null);
  const r = leMercari({ items: [{ id: "m1", name: "T", price: "900", status: "ITEM_STATUS_SOLD_OUT", updated: "10", created: "5" }, { id: "m2", name: "U", price: "900", status: "ITEM_STATUS_ON_SALE" }], meta: { nextPageToken: "" } });
  assert.deepEqual([r.itens.length, r.itens[0].ms, r.itens[0].jpy, r.fim], [1, 10000, 900, true]);
  assert.equal(leMercari({}), null);
});

test("do bruto à exportação: a venda cai na carta certa, em dólar, com os dias da data da coleta", async () => {
  const N = await carregaNucleo();
  const lista = { perfil: "nrtdc", cartas: [["nx-nx-040", "NX-040", "Itachi Uchiha", "うちはイタチ", "nx-s18", 2009], ["nf-nf-033", "NF-033", "Itachi Uchiha", "うちはイタチ", "nf-s01", 2007]] };
  const agora = horaDaColeta("2026-12-25");
  const bruto = leJsonl([
    { id: "1", t: "ナルティメットクロス うちはイタチ NX-040", jpy: 3200, ms: agora - 3 * 864e5 },
    { id: "1", t: "ナルティメットクロス うちはイタチ NX-040", jpy: 3200, ms: agora - 3 * 864e5 },
    { id: "2", t: "ナルティメットクロス うちはイタチ NX-040 3枚セット", jpy: 9000, ms: agora - 864e5 },
  ].map((v) => JSON.stringify(v)).join("\n") + "\n");
  const { textos } = exportaVarredura(N, lista, { yahoo: bruto }, agora, { jpy: 160 });
  const lido = lerExportacao(textos.yahoo);
  assert.deepEqual(lido["nx-nx-040"], [[3, 20]]);
  assert.deepEqual(lido["nf-nf-033"], [], "carta procurada e sem venda fica registrada");
});

// ── A foto do anúncio (fotos.mjs) ───────────────────────────────────────────
test("foto: dá a carta à venda sem número, com folga e com o nome batendo", async () => {
  const N = await carregaNucleo();
  const lista = { perfil: "nrtdc", cartas: [["dn-139", "DN-139", "Itachi Uchiha", "うちはイタチ", "dc-s6", 2006], ["dn-003", "DN-003", "Naruto Uzumaki", "うずまきナルト", "dc-s1", 2005], ["nf-338", "NF-338", "Itachi Uchiha", "うちはイタチ", "nf-s05", 2008], ["nf-033", "NF-033", "Itachi Uchiha", "うちはイタチ", "nf-s01", 2007]] };
  const agora = horaDaColeta("2026-12-25"), ms = agora - 5 * 864e5;
  const roda = (t, foto) => {
    const r = exportaVarredura(N, lista, { mercari: [{ id: "a", t, jpy: 1600, ms }] }, agora, { jpy: 160, fotos: new Map(foto ? [["a", { id: "a", mesma: [], ...foto }]] : []) });
    return Object.entries(lerExportacao(r.textos.mercari)).filter(([, v]) => v.length).map(([k]) => k);
  };
  const itachi = "NARUTO ナルティメットカードバトル うちはイタチ 朧月 幻術";
  assert.deepEqual(roda(itachi), [], "sem a foto, o título não diz a carta");
  assert.deepEqual(roda(itachi, { k: "dn-139", nota: 0.72, folga: 0.27 }), ["dn-139"]);
  assert.deepEqual(roda(itachi, { k: "dn-139", nota: 0.72, folga: 0.04 }), [], "folga curta");
  assert.deepEqual(roda(itachi, { k: "dn-003", nota: 0.72, folga: 0.27 }), [], "a foto diz Naruto, o título diz Itachi");
  assert.deepEqual(roda(itachi, { k: "", nota: 0.9, folga: 0.4 }), [], "carta de outro jogo do Naruto");
  assert.deepEqual(roda(itachi + " PSA10", { k: "dn-139", nota: 0.9, folga: 0.4 }), [], "graduada segue fora do preço da avulsa");
  assert.deepEqual(roda(itachi + " 3枚セット", { k: "dn-139", nota: 0.9, folga: 0.4 }), [], "lote segue fora");
  assert.deepEqual(roda(itachi + " うちはサスケ", { k: "dn-139", nota: 0.9, folga: 0.4 }), [], "dois personagens: lote com uma carta na foto");
  assert.deepEqual(roda("NARUTO データカードダス", { k: "dn-139", nota: 0.9, folga: 0.4 }), [], "sem personagem no título, nada confere a foto");
  assert.deepEqual(roda("NARUTO ナルティメットカードバトル イタチ 朧月", { k: "dn-139", nota: 0.9, folga: 0.4 }), ["dn-139"], "nome curto vale");
  // Mesma arte com outro número: a foto não separa.
  assert.deepEqual(roda(itachi, { k: "dn-139", mesma: ["nf-338"], nota: 0.9, folga: 0.4 }), []);
});

test("foto no Naruto Card Game: o nome do produto não é carta, e o nome curto vale", async () => {
  const N = await carregaNucleo();
  // A 作-227 se chama "ゲーム": sem tirar "カードゲーム" do título, toda venda do
  // jogo parecia citar duas cartas (1.700 de fora, 2026-12-25).
  const lista = { perfil: "nrtcg", cartas: [["S-227", "作-227", "Game", "ゲーム", "s11", 2005], ["N-052", "忍-52", "Ibiki Morino", "森乃イビキ", "s03", 2003], ["J-177", "術-177", "Tsukuyomi", "月読", "s09", 2004], ["J-210", "術-210", "Rasengan", "螺旋丸", "s10", 2004], ["J-104", "術-104", "Chidori", "千鳥", "s06", 2003]] };
  const agora = horaDaColeta("2026-12-25"), ms = agora - 5 * 864e5;
  const roda = (t, k) => {
    const r = exportaVarredura(N, lista, { mercari: [{ id: "a", t, jpy: 1600, ms }] }, agora, { jpy: 160, fotos: new Map([["a", { id: "a", mesma: [], k, nota: 0.9, folga: 0.4 }]]) });
    return Object.entries(lerExportacao(r.textos.mercari)).filter(([, v]) => v.length).map(([x]) => x);
  };
  assert.deepEqual(roda("NARUTO ナルトカードゲーム 森乃イビキ 箔押し", "N-052"), ["N-052"]);
  assert.deepEqual(roda("ナルトカードゲーム　Naruto 月読　うちはイタチ", "J-177"), ["J-177"], "a técnica e quem usa");
  assert.deepEqual(roda("ナルト カードゲーム 螺旋丸 千鳥", "J-210"), [], "duas técnicas: lote");
  assert.deepEqual(roda("NARUTO カードゲーム 月読 うちはイタチ はたけカカシ", "J-177"), [], "dois personagens");
  assert.deepEqual(roda("NARUTO カードゲーム 森乃イビキ カード 2種セ", "N-052"), [], "lote com o título cortado pelo Mercari");
  assert.deepEqual(roda("ナルトカードゲーム", "J-177"), [], "o título não confere nada");
  assert.deepEqual(roda("NARUTO カードゲーム 森乃イビキ 術-210", "N-052"), [], "o nome é da carta da foto, o número é de outra");
});

test("foto: desmente o código errado e completa o número que o Mercari cortou", async () => {
  const N = await carregaNucleo();
  const lista = { perfil: "nrtdc", cartas: [["nf-338", "NF-338", "Itachi Uchiha", "うちはイタチ", "nf-s05", 2008], ["nf-033", "NF-033", "Itachi Uchiha", "うちはイタチ", "nf-s01", 2007]] };
  const agora = horaDaColeta("2026-12-25"), ms = agora - 5 * 864e5;
  const roda = (t, foto) => {
    const r = exportaVarredura(N, lista, { mercari: [{ id: "a", t, jpy: 1600, ms }] }, agora, { jpy: 160, fotos: new Map(foto ? [["a", { id: "a", mesma: [], ...foto }]] : []) });
    return Object.entries(lerExportacao(r.textos.mercari)).filter(([, v]) => v.length).map(([k]) => k);
  };
  const certo = "NARUTO ナルティメットフォーメーション うちはイタチ NF-033";
  assert.deepEqual(roda(certo), ["nf-033"]);
  assert.deepEqual(roda(certo, { k: "nf-338", nota: 0.85, folga: 0.3 }), [], "a foto mostra outra carta");
  assert.deepEqual(roda(certo, { k: "nf-338", nota: 0.85, folga: 0.1 }), ["nf-033"], "folga curta não desmente ninguém");
  assert.deepEqual(roda(certo, { k: "", nota: 0.9, folga: 0.4 }), [], "a foto é de uma carta do jogo fora da lista");
  assert.deepEqual(roda(certo, { k: "", nota: 0.4, folga: 0.02 }), ["nf-033"], "foto ruim não desmente");
  const irma = (nota, folga) => ({ k: "nf-033", nota: 0.35, folga: 0.03, irma: { j: "dbsb", nota, folga } });
  assert.deepEqual(roda(certo, irma(0.85, 0.4)), [], "a foto é de uma linha irmã (Super Battle)");
  assert.deepEqual(roda(certo, irma(0.44, 0.2)), ["nf-033"], "duas notas baixas: a foto é que é ruim");
  // 40 letras, cortado no meio do número (era a NF-338).
  const cortado = "NARUTO ナルト ナルティメットフォーメーション うちはイタチ NF-33";
  const t40 = [...cortado].length < 40 ? "★".repeat(40 - [...cortado].length) + cortado : cortado;
  assert.equal([...t40].length, 40);
  assert.deepEqual(roda(t40), [], "NF-33 cortado não é a NF-033");
  assert.deepEqual(roda(t40, { k: "nf-338", nota: 0.85, folga: 0.24 }), ["nf-338"]);
});

test("foto: preço muito longe do das vendas com código não entra", async () => {
  const N = await carregaNucleo();
  const lista = { perfil: "nrtdc", cartas: [["dn-139", "DN-139", "Itachi Uchiha", "うちはイタチ", "dc-s6", 2006]] };
  const agora = horaDaColeta("2026-12-25"), foto = { k: "dn-139", mesma: [], nota: 0.8, folga: 0.3 };
  const venda = (id, t, jpy) => ({ id, t, jpy, ms: agora - 5 * 864e5 });
  const com = [1, 2, 3].map((i) => venda("c" + i, "ナルティメットカードバトル うちはイタチ DN-139T", 1600));
  const sem = "ナルティメットカードバトル うちはイタチ 朧月";
  const r = exportaVarredura(N, lista, { mercari: [...com, venda("a", sem, 2400), venda("b", sem, 60000)] }, agora, { jpy: 160, fotos: new Map([["a", foto], ["b", foto]]) });
  assert.deepEqual(lerExportacao(r.textos.mercari)["dn-139"].map((v) => v[1]).sort((a, b) => a - b), [10, 10, 10, 15]);
  assert.equal(r.conta["foto-preco"], 1);
});

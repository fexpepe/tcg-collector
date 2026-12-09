// Coletor de imagens (scripts/imagens-lojas/): os classificadores do Suruga-ya
// e do Mercari, a ordem entre as lojas, o recorte (homografia e tamanho de
// saída), a lista e a aplicação das fotos exportadas. O nucleo.js é script
// clássico (content script e service worker não carregam módulo sem
// bundler), então entra por vm.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { montaLista, medidaWebp, confereReceita, aplicaExportacao } from "../scripts/lib/imagens-lojas.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(raiz, "scripts/imagens-lojas/extensao");
const ler = (p) => readFileSync(join(EXT, p), "utf8").replace(/\r\n/g, "\n");
const ctx = vm.createContext({});
vm.runInContext(ler("nucleo.js"), ctx);
const N = ctx.SLVImagens;
const C = (numero, nomeJp = "") => ({ numero, nomeJp });
const cl = (t, c) => JSON.parse(JSON.stringify(N.classifica(t, c)));

// Títulos reais do Mercari (busca de 2026-12-08).
test("classificador: o número da carta, em qualquer escrita, com e sem o nome", () => {
  assert.deepEqual(cl("1NARUTO ナルティメットクロス うずまきナルト NX-143", C("NX-143", "うずまきナルト")), { ok: true, nome: true });
  assert.deepEqual(cl("NARUTO うずまきナルト【ナルティメットクロス 】NX-143 ①", C("NX-143", "うずまきナルト")), { ok: true, nome: true });
  assert.deepEqual(cl("マクドナルド NARUTO データカードダス うずまきナルト NX MAC001", C("NX-MAC001", "うずまきナルト")), { ok: true, nome: true });
  assert.deepEqual(cl("NARUTO ナルティメットクロス　ナルト　NX-MAC001 マクドナルド", C("NX-MAC001", "うずまきナルト")), { ok: true, nome: false });
  assert.deepEqual(cl("ナルティメット ロック・リー ＮＦＦ－０１５", C("NFF-015", "ロックリー")), { ok: true, nome: true });
  assert.deepEqual(cl("ナルティメットフォーメーション うずまきナルト(疾風伝) NFF-1", C("NFF-001", "うずまきナルト(疾風伝)")), { ok: true, nome: true });
  assert.deepEqual(cl("ポケットファイルダス うずまきナルト NXpf-001", C("NXpf-001", "うずまきナルト")), { ok: true, nome: true });
  assert.deepEqual(cl("【プロモ】NARUTO カード うずまきナルト NXP-PH001 ピザハット", C("NXP-PH001", "うずまきナルト")), { ok: true, nome: true });
});

test("classificador: o romano do fim casa escrito em romano ou em algarismo, e não casa o vizinho", () => {
  assert.equal(cl("NARUTOカード 春野サクラ NX-SPⅡ", C("NX-SPII", "春野サクラ")).ok, true);
  assert.equal(cl("NARUTOカード 春野サクラ NX-SP2", C("NX-SPII", "春野サクラ")).ok, true);
  assert.equal(cl("NARUTO ナルティメットクロス はたけカカシ NX-SPIII", C("NX-SPII", "春野サクラ")).m, "sem-numero");
  assert.equal(cl("NARUTO ナルティメットクロス はたけカカシ NX-SPIII", C("NX-SPIII", "はたけカカシ")).ok, true);
});

test("classificador: número vizinho, lote, outra carta no título e outra coleção ficam de fora", () => {
  assert.equal(cl("NARUTO ナルティメットクロス うずまきナルト NX-143", C("NX-14")).m, "sem-numero");
  assert.equal(cl("NARUTO ナルティメットクロス NX-1430", C("NX-143")).m, "sem-numero");
  assert.equal(cl("NARUTO 我愛羅 NFP-001", C("NFPF-001", "我愛羅(疾風伝)")).m, "sem-numero");
  assert.equal(cl("NARUTO 我愛羅 NFPF-001", C("NFP-001", "うずまきナルト(疾風伝)")).m, "sem-numero");
  assert.equal(cl("NARUTO ナルティメットクロス NX-143 NX-144 2枚セット", C("NX-143")).m, "lote");
  assert.equal(cl("NARTO ナルティメットフォーメーション うずまきナルト NFF-001 8枚", C("NFF-001")).m, "lote");
  assert.equal(cl("NARUTO うずまきナルト NX-143 まとめ", C("NX-143")).m, "lote");
  assert.equal(cl("NARUTO うずまきナルト NX-143 / NX-144", C("NX-143", "うずまきナルト")).m, "outro-numero");
  assert.equal(cl("ワンピーベリーマッチ モンキー・D・ルフィ VJCF-2009 PR", C("VJCF-2009", "うちはサスケ")).m, "outra-colecao");
  assert.equal(cl("Vジャンプ うちはサスケ VJCF-2009", C("VJCF-2009", "うちはサスケ")).ok, true);
  // "1枚" é uma carta só.
  assert.equal(cl("NARUTO うずまきナルト NX-143 1枚", C("NX-143", "うずまきナルト")).ok, true);
});

test("consultas: número + nome primeiro, número sozinho depois; sem nome, o NARUTO segura a busca", () => {
  assert.deepEqual([...N.consultas(C("NFC-001", "うずまきナルト(疾風伝)"))], ["NFC-001 うずまきナルト", "NFC-001"]);
  assert.deepEqual([...N.consultas(C("NFP-004", ""))], ["NFP-004 NARUTO"]);
});

test("candidatas: só as que passam, sem repetir anúncio, com o nome antes e as mais novas antes", () => {
  const carta = C("NX-143", "うずまきナルト");
  const itens = [
    { id: "m1", t: "NARUTO NX-143", foto: "f1", ms: 3 },
    { id: "m2", t: "うずまきナルト NX-143", foto: "f2", ms: 1 },
    { id: "m3", t: "うずまきナルト NX-143", foto: "f3", ms: 2 },
    { id: "m4", t: "ペイン NX-281", foto: "f4", ms: 9 },
    { id: "m5", t: "うずまきナルト NX-143", foto: "", ms: 9 },
  ];
  const r = N.candidatas(itens, carta, []);
  assert.deepEqual(r.map((c) => c.id), ["m3", "m2", "m1"]);
  const de_novo = N.candidatas([{ id: "m3", t: "うずまきナルト NX-143", foto: "f3", ms: 2 }], carta, r);
  assert.equal(de_novo.length, 3);
});

test("espera: 25–40 s entre buscas, +60 s a cada 10; no Suruga-ya, o Crawl-delay de 30 s", () => {
  assert.equal(N.espera(1, 0), 25000);
  assert.equal(N.espera(1, 0.999), 25000 + 14985);
  assert.equal(N.espera(10, 0), 85000);
  assert.equal(N.espera(1, 0, N.RITMO_SURUGA), 30000);
  assert.ok(N.espera(1, 0.999, N.RITMO_SURUGA) < 40000);
  assert.equal(N.espera(10, 0, N.RITMO_SURUGA), 90000);
});

// --- Suruga-ya (a primeira loja desde 2026-12-09) ---
// Linhas reais da busca de compra (/kaitori/search_buy, 2026-12-09); as que
// não vieram inteiras seguem o mesmo formato com o título da loja.
const VOL4 = "旧NARUTOカードゲーム/ウルトラレア/雷/NARUTO-ナルト- カードゲーム 巻ノ四 死の森の試験!編 ";
const linha = (cod, resto, preco = "400円") => ({ cod, t: VOL4 + resto + " 2003/08/08 " + cod + " " + preco });
const CS = (numero, nomeJp, raridade, setJp = "巻ノ四 死の森の試験！編") => ({ numero, nomeJp, raridade, setJp });
const cls = (l, c) => JSON.parse(JSON.stringify(N.classificaSuruga(l, c)));

test("número com o kanji do tipo: 忍-83 não casa 術-83, 忍-8, 疾風忍-83 nem PR忍-83", () => {
  const re = N.regexDoNumero("忍-83");
  assert.equal(re.test(N.normaliza("忍-83[ウルトラレア]")), true);
  assert.equal(re.test(N.normaliza("忍－８３")), true);
  assert.equal(re.test(N.normaliza("術-83[レア]")), false);
  assert.equal(re.test(N.normaliza("忍-830")), false);
  assert.equal(re.test(N.normaliza("疾風忍-83")), false);
  assert.equal(re.test(N.normaliza("PR忍-83")), false);
  assert.equal(N.regexDoNumero("忍-8").test(N.normaliza("忍-83")), false);
  assert.equal(N.regexDoNumero("PR忍-1").test(N.normaliza("PR忍-1")), true);
  // No Mercari também: o título com o 術 do mesmo número não serve pro 忍.
  assert.equal(cl("NARUTOカードゲーム フォーメーションいのシカチョウ 術-83", C("忍-83", "みたらしアンコ")).m, "sem-numero");
  assert.equal(cl("NARUTOカードゲーム 火遁・鳳仙火の術 術-71", C("術-71", "火遁・鳳仙火の術")).ok, true);
  assert.equal(cl("NARUTOカード 術-71 術-72 2枚", C("術-71")).m, "lote");
  assert.equal(cl("NARUTOカード 術-71 / 術-72", C("術-71")).m, "outro-numero");
});

test("Suruga-ya: a linha serve pela raridade e pelo número; a de pacote antes, reimpressão fora", () => {
  const anko = CS("忍-83", "みたらしアンコ", "UR");
  assert.deepEqual(cls(linha("GL809564", "[価格上昇中] 忍-83[ウルトラレア]：みたらしアンコ", "1,300円"), anko), { ok: true, nome: true, pref: 1 });
  assert.deepEqual(cls(linha("GL410627", "忍-83[ウルトラレア]：みたらしアンコ(パック版)"), anko), { ok: true, nome: true, pref: 2 });
  assert.equal(cls(linha("GL406734", "術-83[レア]：フォーメーションいのシカチョウ"), anko).m, "sem-numero");
  // A de máquina pode ter raridade menor que a de pacote (mesma arte): a do
  // catálogo decide.
  const juin = CS("術-84", "呪印術", "R");
  assert.equal(cls(linha("GL636906", "術-84[ノーマル]：呪印術(自販機版)"), juin).m, "outra-raridade");
  assert.deepEqual(cls(linha("GL636907", "術-84[レア]：呪印術(パック版)"), juin), { ok: true, nome: true, pref: 2 });
  assert.equal(cls(linha("GL406820", "忍-84[レア]：大蛇丸"), CS("忍-84", "大蛇丸", "UR")).m, "outra-raridade");
  // Sem raridade no catálogo (ou raridade que a loja não escreve), a raridade não decide.
  assert.equal(cls(linha("GL406820", "忍-84[レア]：大蛇丸"), CS("忍-84", "大蛇丸", "")).ok, true);
  assert.equal(cls(linha("GL124361", "術-72[ノーマル]：操風車三ノ太刀(背景違い)"), CS("術-72", "操風車三ノ太刀", "N")).m, "reimpressao");
  assert.equal(cls(linha("GX1", "術-72[ノーマル]：操風車三ノ太刀(2005年度版)"), CS("術-72", "操風車三ノ太刀", "N")).m, "reimpressao");
  assert.equal(cls({ cod: "GX2", t: "ワンピースカード 忍-83[ウルトラレア]" }, anko).m, "outra-colecao");
  assert.deepEqual(cls(linha("GX3", "忍-83[ウルトラレア]：みたらしアンコ(パック版)(Bランク)"), anko), { ok: true, nome: true, pref: 1 });
});

test("Suruga-ya: buscas por nome + volume, candidatas sem repetir e com a foto da CDN", () => {
  assert.deepEqual([...N.consultasSuruga(CS("忍-83", "みたらしアンコ", "UR"))], ["みたらしアンコ 巻ノ四", "みたらしアンコ"]);
  assert.deepEqual([...N.consultasSuruga(CS("忍-1", "うずまきナルト(疾風伝)", "N", ""))], ["うずまきナルト"]);
  assert.deepEqual([...N.consultasSuruga(CS("忍-1", "", "N"))], ["忍-1"]);
  const anko = CS("忍-83", "みたらしアンコ", "UR");
  const ls = [linha("GL809564", "忍-83[ウルトラレア]：みたらしアンコ"), linha("GL410627", "忍-83[ウルトラレア]：みたらしアンコ(パック版)"), linha("GL406734", "術-83[レア]：フォーメーションいのシカチョウ")];
  const r = N.candidatasSuruga(ls, anko, []);
  assert.deepEqual(r.map((c) => c.id), ["GL410627", "GL809564"]);
  assert.equal(r[0].loja, "suruga");
  assert.equal(r[0].foto, "https://cdn.suruga-ya.jp/database/pics/game/gl410627.jpg");
  assert.equal(r[0].t, "忍-83[ウルトラレア]:みたらしアンコ(パック版)");
  assert.equal(N.tituloSuruga(VOL4 + "[価格上昇中] 忍-83[ウルトラレア]：みたらしアンコ 2003/08/08 GL809564 1,300円", anko), "忍-83[ウルトラレア]:みたらしアンコ");
  assert.equal(N.candidatasSuruga(ls, anko, r).length, 2);
  assert.equal(N.buscaSuruga("みたらしアンコ 巻ノ四"), "/kaitori/search_buy?category=&search_word=%E3%81%BF%E3%81%9F%E3%82%89%E3%81%97%E3%82%A2%E3%83%B3%E3%82%B3%20%E5%B7%BB%E3%83%8E%E5%9B%9B&searchbox=1");
});

test("Suruga-ya: a resposta da busca — verificação, nada achado (404 da loja), página ou falha", () => {
  const loja = (q) => "<html><head><title>【買取】" + q + " | 中古・新品通販の駿河屋</title><script src=\"/cdn-cgi/challenge-platform/scripts/jsd/main.js\"></script></head><body></body></html>";
  assert.equal(N.respostaSuruga(200, loja("みたらしアンコ 巻ノ四")), "pagina");
  assert.equal(N.respostaSuruga(404, loja("ゾゾゾ")), "vazia");
  assert.equal(N.respostaSuruga(403, "<title>Just a moment...</title>"), "verificacao");
  assert.equal(N.respostaSuruga(200, "<html><head><title>しばらくお待ちください...</title></head></html>"), "verificacao");
  assert.equal(N.respostaSuruga(200, "<script>window._cf_chl_opt={}</script>"), "verificacao");
  assert.equal(N.respostaSuruga(500, loja("x")), "falha");
  assert.equal(N.respostaSuruga(404, "<title>Not Found</title>"), "falha");
});

test("ordem das lojas: Suruga-ya primeiro; o Mercari só no que a loja não tem ou a revisão recusou", () => {
  const s0 = { cands: [] }, s1 = { cands: [{ id: "GL1" }] };
  assert.equal(N.precisaMercari(undefined, undefined, undefined), false); // o Suruga-ya ainda não passou
  assert.equal(N.precisaMercari(s0, undefined, undefined), true);
  assert.equal(N.precisaMercari(s1, undefined, undefined), false);
  assert.equal(N.precisaMercari(s1, undefined, { nenhuma: true, mercari: "pedir" }), true);
  assert.equal(N.precisaMercari(s1, undefined, { nenhuma: true }), false);
  assert.equal(N.precisaMercari(s0, { cands: [] }, undefined), false); // o Mercari já buscou
  assert.equal(N.precisaMercari(s0, undefined, { foto: "data:x" }), false);
  const lista = { id: "L", cartas: [{ id: "a", numero: "1" }, { id: "b", numero: "2" }] };
  assert.equal(N.etapaInicial(lista, {}), "suruga");
  assert.equal(N.etapaInicial(lista, { "s:L:a": s0 }), "suruga");
  assert.equal(N.etapaInicial(lista, { "s:L:a": s0, "a:L:b": { foto: "x" } }), "mercari");
  const t = JSON.parse(JSON.stringify(N.todasCandidatas({ cands: [{ id: "GL1" }] }, { cands: [{ id: "m1" }, { id: "m2", loja: "mercari" }] })));
  assert.deepEqual(t.map((c) => c.loja + ":" + c.id), ["suruga:GL1", "mercari:m1", "mercari:m2"]);
});

test("lista: id estável pelo nome e pelas cartas (escolher de novo continua)", () => {
  const l = { nome: "x", cartas: [{ id: "a", numero: "1" }, { id: "b", numero: "2" }] };
  assert.equal(N.leLista(JSON.stringify(l)).id, N.leLista(l).id);
  assert.notEqual(N.leLista(l).id, N.leLista({ nome: "y", cartas: l.cartas }).id);
  assert.throws(() => N.leLista({ nome: "x", cartas: [] }));
  assert.throws(() => N.leLista({ nome: "x", cartas: [{ id: "a" }] }));
});

test("recorte: a homografia leva os 4 cantos ao retângulo e o tamanho segue a receita", () => {
  const cantos = [[120, 80], [430, 95], [440, 520], [100, 505]];
  const { w, h } = N.tamanhoSaida(cantos);
  assert.equal(h, Math.round((w * 88) / 63));
  assert.ok(w > 300 && w < 340, "largura perto da carta na foto: " + w);
  const H = N.homografia([[0, 0], [w, 0], [w, h], [0, h]], cantos);
  for (const [i, p] of [[0, 0], [w, 0], [w, h], [0, h]].entries()) {
    const [x, y] = N.aplica(H, p[0], p[1]);
    assert.ok(Math.abs(x - cantos[i][0]) < 1e-6 && Math.abs(y - cantos[i][1]) < 1e-6);
  }
  // Nunca amplia além de 640, e foto enorme encolhe pra 640.
  assert.equal(N.tamanhoSaida([[0, 0], [2000, 0], [2000, 2800], [0, 2800]]).w, 640);
  // Foto do Suruga-ya (349×512, um pouco mais alta que 63:88): a largura manda.
  assert.deepEqual(JSON.parse(JSON.stringify(N.tamanhoSaida([[0, 0], [349, 0], [349, 512], [0, 512]], true))), { w: 349, h: 487 });
  assert.equal(N.tamanhoSaida([[0, 0], [349, 0], [349, 512], [0, 512]]).w, 367);
  assert.equal(N.qualidade(640), 0.8);
  assert.equal(N.qualidade(350), 0.9);
  // Cantos cruzados (ordem errada) não passam.
  assert.equal(N.convexo(cantos), true);
  assert.equal(N.convexo([cantos[0], cantos[2], cantos[1], cantos[3]]), false);
});

test("recorte: a carta deitada na foto sai em pé (a ordem dos cliques diz onde é o topo)", () => {
  // Foto 4×2 com a metade esquerda preta e a direita branca. Clicando os
  // cantos a partir do canto de baixo à esquerda (carta girada 90°), o topo
  // da saída é a coluna da esquerda da foto.
  const sw = 4, sh = 2, foto = new Uint8ClampedArray(sw * sh * 4);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const v = x < 2 ? 0 : 255, i = (y * sw + x) * 4; foto[i] = foto[i + 1] = foto[i + 2] = v; foto[i + 3] = 255; }
  const out = new Uint8ClampedArray(2 * 4 * 4);
  assert.equal(N.recorta(foto, sw, sh, [[0, 2], [0, 0], [4, 0], [4, 2]], 2, 4, out), true);
  const px = (x, y) => out[(y * 2 + x) * 4];
  assert.equal(px(0, 0), 0);
  assert.equal(px(1, 0), 0);
  assert.equal(px(0, 3), 255);
  assert.equal(px(1, 3), 255);
});

test("procedência: só as aprovadas, com o anúncio de cada uma", () => {
  const lista = { nome: "dc", jogo: "naruto", cartas: [{ id: "a", numero: "NX-1" }, { id: "b", numero: "NX-2" }, { id: "c", numero: "NX-3" }] };
  const p = N.procedencia(lista, { a: { foto: "data:x", item: "m9", url: "u", titulo: "t", w: 300, h: 419, em: 1 }, b: { nenhuma: true } }, "2026-12-08");
  assert.equal(p.imagens.length, 1);
  assert.equal(p.imagens[0].url, "https://jp.mercari.com/item/m9");
  assert.equal(p.imagens[0].loja, "mercari");
  assert.equal(p.imagens[0].arquivo, "a.webp");
  // A do Suruga-ya aponta pra página do produto.
  const q = N.procedencia(lista, { c: { foto: "data:x", loja: "suruga", item: "GL410627", url: "https://cdn.suruga-ya.jp/database/pics/game/gl410627.jpg", titulo: "t", w: 349, h: 488, em: 1 } }, "2026-12-09");
  assert.equal(q.imagens[0].loja, "suruga-ya");
  assert.equal(q.imagens[0].url, "https://www.suruga-ya.jp/product/detail/GL410627");
});

test("lista do Data Carddass: só as sem imagem, com a vizinha do mesmo set", () => {
  const todas = [
    { id: "nrt-nx-1", number: "NX-1", setId: "s1", image: "/assets/cards/naruto/nrt-nx-1.webp" },
    { id: "nrt-nx-2", number: "NX-2", setId: "s1", image: "", nameJp: "サスケ", setReleaseDate: "2009-05-01" },
    { id: "nrt-nx-3", number: "NX-3", setId: "s2", image: "" },
    { id: "nrt-dc-4", number: "NM-4", setId: "s3", image: "" },
    { id: "nrt-xx-5", number: "X-5", setId: "s1", image: "" },
  ];
  const l = montaLista(todas, { jogo: "naruto", prefixos: ["nrt-nx-", "nrt-dc-"], nome: "dc" });
  assert.deepEqual(l.cartas.map((c) => c.id), ["nrt-nx-2", "nrt-nx-3", "nrt-dc-4"]);
  assert.equal(l.cartas[0].vizinha, "/assets/cards/naruto/nrt-nx-1.webp");
  assert.equal(l.cartas[0].vizinhaNumero, "NX-1");
  assert.equal(l.cartas[0].ano, 2009);
  assert.equal(l.cartas[1].vizinha, "");
});

// WebP mínimos: o cabeçalho do VP8X (o que o canvas grava com alfa) e do
// VP8L, com a largura/altura no lugar certo.
function webpVp8x(w, h) {
  const b = Buffer.alloc(30);
  b.write("RIFF", 0, "ascii"); b.writeUInt32LE(22, 4); b.write("WEBP", 8, "ascii"); b.write("VP8X", 12, "ascii");
  b.writeUInt32LE(10, 16); b[20] = 0x10; b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return b;
}
function webpVp8l(w, h) {
  const b = Buffer.alloc(30);
  b.write("RIFF", 0, "ascii"); b.write("WEBP", 8, "ascii"); b.write("VP8L", 12, "ascii"); b[20] = 0x2f;
  b.writeUInt32LE(((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14), 21);
  return b;
}

test("medidaWebp e receita: lê VP8X e VP8L; 63:88 até 640 passa", () => {
  assert.deepEqual(medidaWebp(webpVp8x(640, 894)), { w: 640, h: 894, alfa: true });
  assert.deepEqual(medidaWebp(webpVp8l(350, 489)), { w: 350, h: 489, alfa: false });
  assert.equal(medidaWebp(Buffer.from("nada disso aqui é webp, nadinha")), null);
  assert.equal(confereReceita({ w: 640, h: 894 }), "");
  assert.equal(confereReceita({ w: 350, h: 489 }), "");
  assert.match(confereReceita({ w: 700, h: 978 }), /acima de 640/);
  assert.match(confereReceita({ w: 300, h: 300 }), /63:88/);
});

test("aplicação: copia a sem imagem, registra a procedência e pula o resto com o motivo", async () => {
  const base = mkdtempSync(join(tmpdir(), "imagens-lojas-"));
  try {
    const repo = join(base, "repo"), exp = join(base, "exp");
    mkdirSync(join(repo, "data", "naruto"), { recursive: true });
    mkdirSync(join(repo, "data", "vintage"), { recursive: true });
    mkdirSync(join(repo, "assets", "cards", "naruto"), { recursive: true });
    mkdirSync(exp, { recursive: true });
    const cartas = [
      { id: "nrt-nx-1", image: "" },
      { id: "nrt-nx-2", image: "/assets/cards/naruto/nrt-nx-2.webp" },
      { id: "nrt-nx-3", image: "" },
      { id: "nrt-nx-4", image: "" },
    ];
    writeFileSync(join(repo, "data", "naruto", "cards.js"), "window.TCG_CARDS = " + JSON.stringify(cartas) + ";\n");
    writeFileSync(join(repo, "assets", "cards", "naruto", "nrt-nx-4.webp"), webpVp8x(300, 419));
    writeFileSync(join(exp, "nrt-nx-1.webp"), webpVp8x(300, 419));
    writeFileSync(join(exp, "nrt-nx-2.webp"), webpVp8x(300, 419));
    writeFileSync(join(exp, "nrt-nx-3.webp"), webpVp8x(300, 300));
    writeFileSync(join(exp, "nrt-nx-4.webp"), webpVp8x(300, 419));
    const im = (id) => ({ id, arquivo: id + ".webp", loja: "mercari", url: "https://jp.mercari.com/item/m" + id.slice(-1), foto: "f", titulo: "t", revisado: Date.UTC(2026, 11, 8) });
    writeFileSync(join(exp, "procedencia.json"), JSON.stringify({ lista: "dc", jogo: "naruto", imagens: ["nrt-nx-1", "nrt-nx-2", "nrt-nx-3", "nrt-nx-4", "nrt-nx-9"].map(im) }));

    const seco = await aplicaExportacao(exp, { raiz: repo, seco: true, hoje: "2026-12-09" });
    assert.deepEqual(seco.feitas.map((f) => f.id), ["nrt-nx-1"]);
    assert.equal(existsSync(join(repo, "assets", "cards", "naruto", "nrt-nx-1.webp")), false);

    const r = await aplicaExportacao(exp, { raiz: repo, hoje: "2026-12-09" });
    assert.deepEqual(r.feitas.map((f) => f.id), ["nrt-nx-1"]);
    assert.deepEqual(Object.fromEntries(r.puladas), {
      "nrt-nx-2": "já tem imagem no catálogo",
      "nrt-nx-3": "300×300 fora de 63:88",
      "nrt-nx-4": "já tem imagem curada (nrt-nx-4.webp)",
      "nrt-nx-9": "não existe no catálogo",
    });
    assert.equal(existsSync(join(repo, "assets", "cards", "naruto", "nrt-nx-1.webp")), true);
    const reg = JSON.parse(readFileSync(join(repo, "data", "vintage", "imagens-lojas.json"), "utf8"));
    assert.deepEqual(reg["nrt-nx-1"], { loja: "mercari", anuncio: "https://jp.mercari.com/item/m1", foto: "f", titulo: "t", revisado: "2026-12-08", aplicado: "2026-12-09", lista: "dc" });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("extensão: manifest aponta pros arquivos que existem e só pede o Suruga-ya e o Mercari", () => {
  const m = JSON.parse(ler("manifest.json"));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.host_permissions, ["https://www.suruga-ya.jp/*", "https://cdn.suruga-ya.jp/*", "https://jp.mercari.com/*", "https://static.mercdn.net/*"]);
  const arquivos = [m.background.service_worker, m.action.default_popup, ...m.content_scripts.flatMap((c) => c.js)];
  for (const a of arquivos) assert.ok(existsSync(join(EXT, a)), a);
  // No Mercari, os content scripts só no /robots.txt (a página sem o app da
  // loja). No Suruga-ya, também na página da busca de compra: é pra lá que a
  // aba vai quando o Cloudflare pede a verificação, e a busca continua dali.
  for (const c of m.content_scripts) {
    if (c.js.includes("suruga.js")) assert.deepEqual(c.matches, ["https://www.suruga-ya.jp/robots.txt", "https://www.suruga-ya.jp/kaitori/search_buy*"]);
    else assert.deepEqual(c.matches, ["https://jp.mercari.com/robots.txt"]);
  }
  assert.ok(m.content_scripts.some((c) => c.js.includes("suruga.js")), "o Suruga-ya tem o laço dele");
  // A trava é a mesma do coletor de vendas: as duas extensões nunca buscam
  // no Mercari ao mesmo tempo.
  assert.match(ler("pagina.js"), /locks\.request\("slv-coletor-mercari"/);
  assert.match(readFileSync(join(raiz, "scripts/precos-vendas/extensao/pagina.js"), "utf8"), /"slv-coletor-" \+ fonte/);
});

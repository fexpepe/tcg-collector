// Naruto Trading Cards (jogo narutotc, 2026-11-13): as cartas de coleção da
// Amada e da Ensky — os Etching Card Collection 1–3 e a 忍術大全 —, pela lista
// do 火の国庵 (scripts/sync-naruto-trading-cards.mjs). Sem rede: o snapshot
// versionado é o fixture. O que não pode quebrar calado: o id (sai do número,
// sem depender de quantos zeros a fonte escreve), os totais que a fonte
// oficial anuncia, o nome nos dois idiomas e o registro do jogo (é jogo
// próprio, não linha do `naruto`).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PRODUTOS, RARIDADE, numeroDaCarta, numeroPublicado, idDaCarta, nomeDaCarta, NOME_CORRIGIDO, NUMERO_CORRIGIDO, montaCatalogo } from "../scripts/sync-naruto-trading-cards.mjs";
import { medidaWebp } from "../scripts/lib/imagens-lojas.mjs";
import { carimbaApelidos } from "../functions/_lib/apelidos-jp.js";

// Normaliza CRLF: a checkout Windows do repo usa core.autocrlf=true.
const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const snapshot = JSON.parse(ler("data/vintage/naruto-trading-cards.json"));
const def = (key) => PRODUTOS.find((p) => p.key === key);
const PASTA_IMAGENS = new URL("../assets/cards/narutotc/", import.meta.url);
const temCjk = (s) => /[぀-ヿ一-鿿]/.test(String(s || ""));
function catalogo(jogo) {
  const s = ler(`data/${jogo}/cards.js`);
  return JSON.parse(s.slice(s.indexOf("["), s.lastIndexOf("]") + 1));
}

test("id: prefixo do jogo, produto e número inteiro, com o prefixo da raridade; o zero da fonte não entra", () => {
  assert.equal(idDaCarta("ecc1", { prefixo: "No", num: "1" }), "ntc-ecc1-1");
  // o Card Check Box escreve "No.01" pra mesma carta
  assert.equal(idDaCarta("ecc1", { prefixo: "No", num: "01" }), "ntc-ecc1-1");
  assert.equal(idDaCarta("ecc2", { prefixo: "No", num: "46" }), "ntc-ecc2-46");
  assert.equal(idDaCarta("ecc2", { prefixo: "Pa", num: "01" }), "ntc-ecc2-pa1");
  assert.equal(idDaCarta("ecc3", { prefixo: "V", num: "18" }), "ntc-ecc3-v18");
  assert.equal(idDaCarta("ecc3", { prefixo: "SP", num: "10" }), "ntc-ecc3-sp10");
  assert.equal(idDaCarta("ntz1", { prefixo: "SP", num: "01" }), "ntc-ntz1-sp1");
});

test("número: como a fonte escreve, a normal sem prefixo", () => {
  assert.equal(numeroDaCarta({ prefixo: "No", num: "46" }), "46");
  assert.equal(numeroDaCarta({ prefixo: "No", num: "01" }), "01");
  assert.equal(numeroDaCarta({ prefixo: "Pa", num: "01" }), "Pa.01");
  assert.equal(numeroDaCarta({ prefixo: "V", num: "07" }), "V.07");
  assert.equal(numeroDaCarta({ prefixo: "SP", num: "19" }), "SP.19");
  assert.deepEqual(RARIDADE, { No: "Normal", Pa: "Parallel", V: "Variety", SP: "Special" });
});

test("nome: japonês pelo mapa, romaji como a fonte dá, e a 忍術大全 com quem usa o jutsu", () => {
  // Etching 1: nome em japonês, inglês pelo mapa (par dividido no ＆)
  assert.deepEqual(nomeDaCarta(def("ecc1"), { prefixo: "No", num: "9", nome: "ロック・リー" }), { name: "Rock Lee", nameJp: "ロック・リー" });
  assert.deepEqual(nomeDaCarta(def("ecc1"), { prefixo: "No", num: "36", nome: "白＆桃地再不斬" }), { name: "Haku & Zabuza Momochi", nameJp: "白＆桃地再不斬" });
  // sem tradução: fica o japonês, sem nameJp
  assert.deepEqual(nomeDaCarta(def("ecc1"), { prefixo: "No", num: "99", nome: "未知の人物" }), { name: "未知の人物" });
  // Etching 2 e 3: romaji verbatim, sem separar personagens e sem japonês
  assert.deepEqual(nomeDaCarta(def("ecc2"), { prefixo: "No", num: "79", nome: "GAI ASUMA KURENAI KAKASHI" }), { name: "GAI ASUMA KURENAI KAKASHI" });
  assert.deepEqual(nomeDaCarta(def("ecc3"), { prefixo: "No", num: "135", nome: "SHODAI HOKAGE" }), { name: "SHODAI HOKAGE" });
  // 忍術大全: o mesmo jutsu em cartas de quem o usa
  assert.deepEqual(nomeDaCarta(def("ntz1"), { prefixo: "No", num: "29", nome: "写輪眼", extra: "はたけカカシ" }), { name: "Sharingan (Kakashi Hatake)", nameJp: "写輪眼 (はたけカカシ)" });
  assert.deepEqual(nomeDaCarta(def("ntz1"), { prefixo: "SP", num: "09", nome: "螺旋丸", extra: "うずまきナルト" }), { name: "Rasengan (Naruto Uzumaki)", nameJp: "螺旋丸 (うずまきナルト)" });
  // metade sem tradução: o nome inteiro fica em japonês, não meio a meio
  assert.deepEqual(nomeDaCarta(def("ntz1"), { prefixo: "No", num: "99", nome: "螺旋丸", extra: "未知の人物" }), { name: "螺旋丸 (未知の人物)" });
});

test("nome errado na fonte: as três correções, e o snapshot segue com o que ela escreve", () => {
  assert.deepEqual(NOME_CORRIGIDO, { "ecc3:SP.17": "KAKASHI", "ecc1:18": "テマリ", "ecc3:103": "SAKURA" });
  const bruta = (key, prefixo, num) => snapshot.sets.find((s) => s.key === key).cards.find((c) => c.prefixo === prefixo && c.num === num).nome;
  assert.equal(bruta("ecc3", "SP", "17"), "KAKASHU");
  assert.equal(bruta("ecc1", "No", "18"), "テンテン");
  assert.equal(bruta("ecc3", "No", "103"), "SASUKE");
  const porId = new Map(montaCatalogo(snapshot).map((c) => [c.id, c]));
  assert.equal(porId.get("ntc-ecc3-sp17").name, "KAKASHI");
  // A carta traz TEMARI impresso, e a Tenten é a No.7 (2026-12-25, pela foto).
  assert.deepEqual([porId.get("ntc-ecc1-18").name, porId.get("ntc-ecc1-18").nameJp], ["Temari", "テマリ"]);
  assert.equal(porId.get("ntc-ecc1-7").name, "Tenten");
  assert.equal(porId.get("ntc-ecc3-103").name, "SAKURA");
});

test("número errado na fonte: as especiais do Etching 3 são SP.10–SP.18, e o id publicado não muda", () => {
  assert.equal(Object.keys(NUMERO_CORRIGIDO).length, 8);
  assert.equal(numeroPublicado("ecc3", { prefixo: "SP", num: "12" }), "SP.11");
  assert.equal(numeroPublicado("ecc3", { prefixo: "SP", num: "10" }), "SP.10");
  assert.equal(numeroPublicado("ecc2", { prefixo: "SP", num: "09" }), "SP.09");
  const especiais = montaCatalogo(snapshot).filter((c) => c.setId === "ntc-ecc3" && c.rarity === "Special");
  // id do número da fonte, número corrigido, e quem está na carta
  assert.deepEqual(especiais.map((c) => [c.id.slice("ntc-ecc3-".length), c.number, c.name]), [
    ["sp10", "SP.10", "NARUTO"], ["sp12", "SP.11", "SASUKE"], ["sp13", "SP.12", "SAKURA"],
    ["sp14", "SP.13", "IRUKA"], ["sp15", "SP.14", "SHIKAMARU"], ["sp16", "SP.15", "TEMARI"],
    ["sp17", "SP.16", "KAKASHI"], ["sp18", "SP.17", "ITACHI"], ["sp19", "SP.18", "YONDAIME"]
  ]);
});

test("snapshot: 255 cartas, os totais e a composição que a TV Tokyo e a fonte anunciam", () => {
  const cards = montaCatalogo(snapshot);
  assert.equal(cards.length, 255);
  assert.equal(new Set(cards.map((c) => c.id)).size, 255, "id repetido");
  const conta = (key, rar) => cards.filter((c) => c.setId === `ntc-${key}` && (!rar || c.rarity === rar)).length;
  assert.equal(conta("ecc1"), 45);
  assert.equal(conta("ecc1", "Normal"), 45);
  // TV Tokyo: 45 normais + 18 paralelas + 9 especiais; no 3, as 18 são "variety"
  assert.deepEqual([conta("ecc2"), conta("ecc2", "Normal"), conta("ecc2", "Parallel"), conta("ecc2", "Special")], [72, 45, 18, 9]);
  assert.deepEqual([conta("ecc3"), conta("ecc3", "Normal"), conta("ecc3", "Variety"), conta("ecc3", "Special")], [72, 45, 18, 9]);
  // TV Tokyo: 56 normais + 10 especiais
  assert.deepEqual([conta("ntz1"), conta("ntz1", "Normal"), conta("ntz1", "Special")], [66, 56, 10]);
  for (const c of cards) assert.equal(c.setTotal, conta(c.setId.slice("ntc-".length)), c.id);

  // As normais do Etching são contínuas nos três: 1–45, 46–90, 91–135.
  const normais = cards.filter((c) => /^ntc-ecc/.test(c.setId) && c.rarity === "Normal").map((c) => Number(c.number));
  assert.deepEqual(normais, Array.from({ length: 135 }, (_, i) => i + 1));
  // As especiais também: SP.01–09 no 2 e SP.10–18 no 3.
  const especiais = cards.filter((c) => /^ntc-ecc/.test(c.setId) && c.rarity === "Special").map((c) => c.number);
  assert.deepEqual(especiais, Array.from({ length: 18 }, (_, i) => `SP.${String(i + 1).padStart(2, "0")}`));
  // As paralelas do 2 são as No.73–90, na mesma ordem.
  const ecc2 = cards.filter((c) => c.setId === "ntc-ecc2");
  assert.deepEqual(ecc2.filter((c) => c.rarity === "Parallel").map((c) => c.name), ecc2.filter((c) => c.rarity === "Normal").slice(27).map((c) => c.name));
});

test("carta: vintage, japonesa, com o nome em inglês, e a imagem só da pasta curada", () => {
  const cards = montaCatalogo(snapshot);
  assert.deepEqual(cards[0], {
    id: "ntc-ecc1-1", name: "Naruto Uzumaki", nameJp: "うずまきナルト", set: "エッチングカードコレクション", setId: "ntc-ecc1",
    number: "1", setTotal: 45, setReleaseDate: "2004", rarity: "Normal", artist: "", language: "ja", image: "",
    variants: ["Normal"], setLogo: "/assets/games/game_naruto-v2.webp", vintage: true
  });
  for (const c of cards) {
    assert.ok(c.id.startsWith("ntc-"), c.id);
    assert.equal(c.vintage, true);
    // jogo próprio: a carta não leva a marca de linha do `naruto`
    assert.ok(!("vintageLine" in c), c.id);
    assert.ok(c.name && !temCjk(c.name), `${c.id} sem nome em inglês: ${c.name}`);
  }
  // Etching 1 e 忍術大全 guardam o japonês; o 2 e o 3 não têm (a fonte dá romaji).
  assert.ok(cards.filter((c) => /-(ecc1|ntz1)$/.test(c.setId)).every((c) => temCjk(c.nameJp)));
  assert.ok(cards.filter((c) => /-(ecc2|ecc3)$/.test(c.setId)).every((c) => !("nameJp" in c)));
  // imagem curada do dono vence
  const curada = montaCatalogo(snapshot, { imagemCurada: (id) => (id === "ntc-ntz1-sp9" ? "/assets/cards/narutotc/ntc-ntz1-sp9.webp" : "") });
  assert.equal(curada.find((c) => c.id === "ntc-ntz1-sp9").image, "/assets/cards/narutotc/ntc-ntz1-sp9.webp");
});

test("datas: o dia quando uma fonte dá e nenhuma contradiz; só o ano quando divergem no mês", () => {
  assert.deepEqual(PRODUTOS.map((p) => [p.key, p.data]), [["ecc1", "2004"], ["ecc2", "2005-01-31"], ["ecc3", "2005-06-03"], ["ntz1", "2005-08-17"]]);
  // o que o 火の国庵 diz de cada um fica no snapshot, pra conferência
  assert.deepEqual(snapshot.sets.map((s) => s.dataNaFonte), ["2004", "2005.1.31", "2005.6", "2005.8"]);
});

test("catálogo versionado: o jogo inteiro em data/narutotc/, e nada dele no catálogo do Naruto", () => {
  // igual ao que o sync monta do snapshot — depois do carimbo de `apelidos` que
  // o writeGameCatalog faz em toda gravação (2026-11-28, functions/_lib/apelidos-jp.js)
  const curadas = new Set(readdirSync(PASTA_IMAGENS));
  const montado = montaCatalogo(snapshot, { imagemCurada: (id) => (curadas.has(`${id}.webp`) ? `/assets/cards/narutotc/${id}.webp` : "") });
  carimbaApelidos(montado, "narutotc");
  assert.deepEqual(catalogo("narutotc"), montado);
  // nome de set único dentro do jogo (é a chave do set e do endereço)
  const setIdDoNome = new Map();
  for (const c of catalogo("narutotc")) {
    const ja = setIdDoNome.get(c.set);
    assert.ok(!ja || ja === c.setId, `"${c.set}" é o nome de ${ja} e de ${c.setId}`);
    setIdDoNome.set(c.set, c.setId);
  }
  // não é linha do naruto: o catálogo dele não tem carta nem set deste jogo
  const doNaruto = catalogo("naruto").filter((c) => /^(ntc|nrt-tc)-/.test(String(c.id)) || /エッチング|忍術大全/.test(String(c.set)));
  assert.deepEqual(doNaruto.map((c) => c.id), []);
});

// O que não pode quebrar calado: foto de uma carta em outra. Os títulos da loja
// trazem o número, o tipo e o personagem; nas de Etching quase todas repetem
// Naruto, Sasuke e Kakashi, então o par é conferido pelo NÚMERO.
test("fotos do Suruga-ya: 195 cartas, cada uma com o seu anúncio e na proporção da carta", () => {
  const lojas = JSON.parse(ler("data/vintage/imagens-lojas.json"));
  const daLeva = Object.entries(lojas).filter(([, v]) => v.lista === "naruto-trading-cards-2004-2005");
  assert.equal(daLeva.length, 195);
  assert.deepEqual(readdirSync(PASTA_IMAGENS).sort(), daLeva.map(([id]) => `${id}.webp`).sort(), "arquivo sem procedência, ou o contrário");
  const porId = new Map(catalogo("narutotc").map((c) => [c.id, c]));
  const fotos = new Set();
  const semZero = (s) => s.toUpperCase().replace(/[.-]/, "").replace(/^NO/, "").replace(/^([A-Z]*)0+/, "$1");
  for (const [id, v] of daLeva) {
    const carta = porId.get(id);
    assert.ok(carta, `${id} não é do jogo`);
    assert.equal(carta.image, `/assets/cards/narutotc/${id}.webp`);
    assert.equal(v.loja, "suruga-ya");
    assert.ok(!fotos.has(v.foto), `${id} repete a foto de outra carta`);
    fotos.add(v.foto);
    assert.equal(semZero(v.titulo.split(/[[：]/)[0]), semZero(carta.number), `${id}: ${v.titulo}`);
    // 63:88 em pé ou deitada (as "variety" e as do 忍術大全), sem canto
    // transparente: estas cartas são de canto reto.
    const { w, h, alfa } = medidaWebp(readFileSync(new URL(`${id}.webp`, PASTA_IMAGENS)));
    const [curto, longo] = w < h ? [w, h] : [h, w];
    assert.ok(curto <= 640 && Math.abs(longo - (curto * 88) / 63) <= 1.5, `${id}: ${w}×${h}`);
    assert.ok(!alfa, `${id} com canto transparente`);
  }
  const semImagem = (key) => catalogo("narutotc").filter((c) => c.setId === `ntc-${key}` && !c.image).length;
  assert.deepEqual(["ecc1", "ecc2", "ecc3", "ntz1"].map(semImagem), [0, 0, 1, 59]);
});

test("registro: jogo vintage próprio, com a seção de cada produto, e não linha do Naruto", () => {
  const nomesEn = ler("src/nomes-sets.js");
  for (const p of PRODUTOS) assert.ok(nomesEn.includes(`"ntc-${p.key}":`), `ntc-${p.key} sem nome em inglês no src/nomes-sets.js`);
  // seção de cada produto na página de Sets, nos três idiomas, pelo mapa do jogo
  const app = ler("src/app.js"), i18n = ler("src/i18n.js"), shared = ler("src/shared.js");
  for (const chave of ["sets.category.ntcEtching", "sets.category.ntcTrading", "filter.gameNarutotc"]) {
    assert.equal(i18n.split(`"${chave}":`).length - 1, 3, chave);
  }
  assert.ok(app.includes("narutotc: groupNarutoTradingSets,"));
  // a linha nrt-tc da primeira versão da PR saiu de todo lugar
  for (const [arq, src] of [["src/app.js", app], ["src/i18n.js", i18n], ["src/shared.js", shared], ["scripts/sync-naruto-vintage.mjs", ler("scripts/sync-naruto-vintage.mjs")]]) {
    assert.ok(!/nrt-tc|sets\.category\.nrttc"/.test(src), `${arq} ainda fala da linha nrt-tc`);
  }
  // o prefixo de id é do jogo, no filtro Vintage e no binder
  assert.match(shared, /narutotc: \["ntc-"\]/);
  assert.ok(ler("src/colecao-guardada.js").includes('["ntc-", "narutotc"]'));
  assert.ok(ler("src/binders.js").includes("jogoPorPrefixo"));
  assert.ok(ler("src/portfolio.js").includes("jogoPorPrefixo"));
  // o deploy monta o catálogo nos dois modos e guarda o cache do jogo
  const deploy = ler(".github/workflows/deploy.yml");
  assert.ok(deploy.includes("node scripts/sync-naruto-trading-cards.mjs --no-fetch"));
  assert.equal((deploy.match(/^\s+data\/narutotc\/sets$/gm) || []).length, 2, "listas de cache do deploy (restore e save)");
  assert.ok(deploy.includes("data/narutotc/manifest.generated.js"), "guarda do modo do build");
  // o espelho de imagens pega o jogo pelo pacote genérico do deploy (data/*/sets),
  // sem lista própria — ver tests/img-mirror.test.mjs
});

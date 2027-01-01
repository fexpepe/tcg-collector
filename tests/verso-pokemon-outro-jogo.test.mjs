// Carta sem foto com o verso do POKÉMON no lugar do verso da Sleevu
// (2026-12-27). Visto no ar em seis cartas do Unleashed (Riftbound): a foto do
// TCGplayer não existe, e a reserva era um palpite de URL na pokemontcg.io, que
// o shared.js montava pra carta em inglês de QUALQUER jogo. Aquele host responde
// 404 com o PNG do verso do Pokémon no corpo; o navegador desenha e dispara
// `load`, não `error`, e a cadeia de reserva parava ali.
//
// O conserto tem duas pernas, e este teste trava as duas:
// - o palpite só existe pra carta do Pokémon;
// - o endereço cru da pokemontcg.io nunca chega num <img>: depois do espelho, a
//   origem é pedida pelo wsrv.nl, onde o 404 vem sem figura (165 cartas do
//   próprio Pokémon caíam no mesmo verso).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadShared } from "./lib/shared-sandbox.mjs";

const ler = (arq) => readFileSync(new URL("../" + arq, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const CRU = /^https:\/\/images\.pokemontcg\.io\//;
const NO_WSRV = "https://wsrv.nl/?output=webp&url=images.pokemontcg.io/";

// Página de um jogo (ou neutra, "hub"), com ou sem o espelho de imagens.
function pagina(game, hosts = []) {
  const sb = loadShared("");
  sb.SLEEVU = { game, imgMirrorHosts: hosts };
  return sb.window.TCGShared;
}
// As URLs que o <img> pede, na ordem: o src e a cadeia de reserva.
function pedidos(shared, card) {
  const { url, fallback } = shared.cardImageSources(card);
  const { src, chain } = shared.cardImgChain(url, { thumb: true, fallback });
  return [src, ...chain];
}

const TCGP = (id) => `https://tcgplayer-cdn.tcgplayer.com/product/${id}_in_1000x1000.jpg`;
// Cartas de verdade, uma por jogo citado no relato, mais dois que também caíam.
const OUTROS = [
  { id: "rb-696620", game: "riftbound", language: "en", setId: "UNL", number: "T08", image: TCGP(696620) },
  { id: "fab-1", game: "fab", language: "en", setId: "WTR", number: "WTR001", image: TCGP(1) },
  { id: "ga-1", game: "grandarchive", language: "en", setId: "DOA", number: "001", image: TCGP(2) },
  { id: "swu-1", game: "swu", language: "en", setId: "SOR", number: "010", image: TCGP(3) },
  { id: "lor-1", game: "lorcana", language: "en", setId: "12", number: "71", image: "https://cards.lorcast.io/card/digital/large/crd_x.avif" },
  { id: "lotr-1", game: "lotr", language: "en", setId: "1", number: "5", image: "" }
];

test("carta de outro jogo nunca ganha o palpite da pokemontcg.io, em página nenhuma", () => {
  // Coleção, Desejos e as outras neutras ("hub") misturam jogos na mesma tela.
  for (const onde of ["hub", "pokemon", "riftbound"]) {
    const shared = pagina(onde);
    for (const card of OUTROS) {
      const { url, fallback } = shared.cardImageSources(card, true);
      assert.equal(url, card.image, `${card.id} em ${onde}`);
      assert.equal(fallback, "", `${card.id} em ${onde}: reserva de Pokémon`);
      assert.equal(shared.cardHasImage(card), Boolean(card.image), `${card.id} em ${onde}: ordem da grade`);
      assert.ok(!pedidos(shared, card).some((u) => /pokemontcg/.test(u)), `${card.id} em ${onde}`);
    }
  }
});

test("na tela do jogo a carta vem sem `game`: vale o jogo da página", () => {
  const { game, ...semMarca } = OUTROS[0];
  assert.equal(pagina("riftbound").cardImageSources(semMarca).fallback, "");
});

const SO_NA_PTCG = { id: "2012bw-1", language: "en", setId: "2012bw", number: "1", image: "" };

test("a carta do Pokémon que depende da pokemontcg.io continua com a foto", () => {
  // Sem marca na página do Pokémon e nas neutras; com marca, em qualquer uma
  // (o scanner aberto na tela do Riftbound pode ler uma carta do Pokémon).
  for (const [onde, card] of [["pokemon", SO_NA_PTCG], ["hub", SO_NA_PTCG], ["riftbound", { ...SO_NA_PTCG, game: "pokemon" }]]) {
    const shared = pagina(onde);
    assert.match(shared.cardImageSources(card).url, CRU, onde); // a chave do espelho segue sendo a URL crua
    assert.equal(shared.cardHasImage(card), true);
    assert.deepEqual(pedidos(shared, card), [`${NO_WSRV}2012bw/1.png`], onde);
  }
});

test("com o espelho ligado: a cópia dele primeiro, a origem pelo wsrv.nl depois", () => {
  const shared = pagina("pokemon", ["images.pokemontcg.io"]);
  assert.deepEqual(pedidos(shared, SO_NA_PTCG), [
    "https://img.sleevu.app/images.pokemontcg.io/2012bw/1.png@300.webp",
    `${NO_WSRV}2012bw/1.png`
  ]);
});

test("reserva já gravada (bolso de fichário, publicação) também sai sem a figura", () => {
  const shared = pagina("hub");
  const html = shared.localizedImg(TCGP(696620), { thumb: true, fallback: "https://images.pokemontcg.io/unl/T08.png" });
  assert.doesNotMatch(html, /https:\/\/images\.pokemontcg/);
  assert.ok(html.includes("wsrv.nl/?output=webp&amp;url=images.pokemontcg.io/unl/T08.png"), html);
});

test("scanner: a referência segue o jogo do achado, não o da página", () => {
  // A função de verdade, tirada do scan.js. A carta do chunk não traz `game`.
  const m = ler("src/scan.js").match(/\n  const comSx = [\s\S]+?\n  function urlsDaCarta\(card, game\) \{[\s\S]+?\n  \}\n/);
  assert.ok(m, "urlsDaCarta não encontrada no scan.js (ou mudou de forma)");
  const em = (game) => new Function("shared", `${m[0]}\nreturn urlsDaCarta;`)(pagina(game));
  const { game, ...lorcana } = OUTROS[4];
  assert.ok(!em("pokemon")(lorcana, "lorcana").some((u) => /pokemontcg/.test(u)), "Lorcana lida na página do Pokémon");
  assert.deepEqual(em("riftbound")(SO_NA_PTCG, "pokemon"), [`${NO_WSRV}2012bw/1.png&sx=1`], "Pokémon lido na página do Riftbound");
});

test("exportar o fichário como imagem não desenha a figura do 404", () => {
  const m = ler("src/binders.js").match(/\n  function loadImage\(src, cross\) \{[\s\S]+?\n  \}\n/);
  assert.ok(m, "loadImage não encontrada no binders.js (ou mudou de forma)");
  const pedidas = [];
  class Image { set src(u) { pedidas.push(u); } }
  const loadImage = new Function("Image", `${m[0]}\nreturn loadImage;`)(Image);
  loadImage("https://images.pokemontcg.io/unl/T08.png", true);
  loadImage(TCGP(1), true);
  loadImage("", true);
  assert.deepEqual(pedidas, ["https://wsrv.nl/?sx=1&output=webp&url=images.pokemontcg.io/unl/T08.png", TCGP(1)]);
});

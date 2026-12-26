// Testes do sync do Weiß Schwarz (scripts/sync-weiss.mjs), sem rede: o setId
// fixo por groupId (a TCGCSV deixou a abreviação vazia, repetida ou errada em
// vários grupos), a regra de grupo novo, o número sem a raridade e o
// mapeamento de campo do produto. Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { setIdOf, codeOfNumber, numberOf, cardOf, ABREV_FIXA, CONFERIDAS, imagemOficial, imagemConferida, aplicaConferidas } from "../scripts/sync-weiss.mjs";
import { chaveBase, matrizDe } from "../scripts/lib/img-mirror.mjs";
import { nomeBase } from "../scripts/lib/imagem-da-irma.mjs";

test("setId: pin por groupId vale mais que a abreviação da fonte", () => {
  assert.equal(setIdOf({ groupId: 24453, abbreviation: "DDD" }), "DDD-S118");
  // A fonte grafa "SHS/W56" no Dreaming Girl, que é o código do Saekano.
  assert.equal(setIdOf({ groupId: 3113, abbreviation: "SHS/W56" }), "SBY-W77");
  assert.equal(setIdOf({ groupId: 3114, abbreviation: "SHRB" }), "SHS-W56");
  // Abreviação vazia e repetida (três "HOL").
  assert.equal(setIdOf({ groupId: 22986, abbreviation: "" }), "5HY-W101");
  assert.equal(setIdOf({ groupId: 22994, abbreviation: "HOL" }), "HOL-W104");
  assert.equal(setIdOf({ groupId: 23499, abbreviation: "HOL" }), "HOL-WE44");
});

test("setId: os pins são únicos e cabem num nome de arquivo", () => {
  const ids = Object.values(ABREV_FIXA);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[A-Z0-9-]+$/);
});

test("setId de grupo novo: abreviação completa, senão o código das cartas", () => {
  assert.equal(setIdOf({ groupId: 1, abbreviation: "XYZ/W200" }), "XYZ-W200");
  assert.equal(setIdOf({ groupId: 2, abbreviation: "XYZ" }, ["XYZ/S201-E001 C", "XYZ/S201-E002 U", "ABC/BCS2026-01 PR"]), "XYZ-S201");
  assert.equal(setIdOf({ groupId: 3, abbreviation: "" }, ["???"]), "G3");
});

test("número: só o código impresso, sem a raridade nem o RE", () => {
  assert.equal(numberOf("DDD/S118-E014 C"), "DDD/S118-E014");
  assert.equal(numberOf("FT/EN-S02-T01 TD RE"), "FT/EN-S02-T01");
  assert.equal(numberOf("GGO/SE50-E01H Holo Rare"), "GGO/SE50-E01H");
  assert.equal(numberOf(""), "");
  assert.equal(codeOfNumber("LL/EN-W01-001"), "LL-EN-W01");
  assert.equal(codeOfNumber("Foy/W65-E001"), "FOY-W65");
});

const GRUPO = { groupId: 24453, name: "DANDADAN", publishedOn: "2026-01-30T00:00:00" };
const ext = (o) => Object.entries(o).map(([name, value]) => ({ name, value }));

test("carta: id do productId, campos do jogo e imagem do CDN", () => {
  const p = {
    productId: 674019, name: "I Wanna Say Good Morning! Okarun",
    extendedData: ext({ Number: "DDD/S118-E014 C", Rarity: "Common", CardType: "Character", Color: "Yellow", Level: "0", Cost: "0", Power: "2500", Soul: "1", Trait: "Occult", "Trait 2": "-", Triggers: "" })
  };
  const { card, price } = cardOf(p, GRUPO, "DDD-S118", 298, new Map([["Normal", 0.12]]));
  assert.equal(card.id, "ws-674019");
  assert.equal(card.setId, "DDD-S118");
  assert.equal(card.set, "DANDADAN");
  assert.equal(card.number, "DDD/S118-E014");
  assert.equal(card.setTotal, 298);
  assert.equal(card.setReleaseDate, "2026-01-30");
  assert.equal(card.rarity, "Common");
  assert.equal(card.language, "en");
  assert.equal(card.image, "https://tcgplayer-cdn.tcgplayer.com/product/674019_in_1000x1000.jpg");
  assert.equal(card.cardType, "Character");
  assert.equal(card.color, "Yellow");
  assert.equal(card.level, 0);
  assert.equal(card.cost, 0);
  assert.equal(card.power, 2500);
  assert.equal(card.soul, 1);
  assert.equal(card.traits, "Occult");
  assert.equal(card.trigger, null);
  assert.deepEqual(card.variants, ["Normal"]);
  assert.deepEqual(price, { u: 0.12 });
});

test("carta: Climax sem poder fica com null, e sem preço fica sem preço", () => {
  const p = { productId: 1, name: "Climax", extendedData: ext({ Number: "DDD/S118-E049 CC", Rarity: "Climax Common", CardType: "Climax", Color: "Red", Triggers: "Soul" }) };
  const { card, price } = cardOf(p, GRUPO, "DDD-S118", 298);
  assert.equal(card.power, null);
  assert.equal(card.level, null);
  assert.equal(card.trigger, "Soul");
  assert.equal(card.traits, null);
  assert.equal(price, null);
  assert.deepEqual(card.variants, ["Normal"]);
});

test("imagem oficial: o endereço sai do número impresso e passa pelo espelho", () => {
  const url = (s) => decodeURIComponent(/url=([^&]+)/.exec(s)[1]);
  assert.equal(url(imagemOficial("BD/W47-E001")), "en.ws-tcg.com/wordpress/wp-content/images/cardimages/b/bd_w47/BD_W47_E001.png");
  // Código com hífen no meio ("FT/EN-S02") e letra minúscula no fim.
  assert.equal(url(imagemOficial("FT/EN-S02-T15SP")), "en.ws-tcg.com/wordpress/wp-content/images/cardimages/f/ft_en_s02/FT_EN_S02_T15SP.png");
  assert.equal(url(imagemOficial("LL/W36-TE04gR")), "en.ws-tcg.com/wordpress/wp-content/images/cardimages/l/ll_w36/LL_W36_TE04gR.png");
  assert.equal(imagemOficial(""), "");
  assert.equal(chaveBase(imagemOficial("BD/W47-E001")), "wsrv.nl/en.ws-tcg.com/wordpress/wp-content/images/cardimages/b/bd_w47/BD_W47_E001.png");
  assert.match(matrizDe(imagemOficial("BD/W47-E001")), /^https:\/\/wsrv\.nl\/\?url=en\.ws-tcg\.com/);
});

test("aplicaConferidas: a foto própria vence; sem ela, a oficial, a virada ou a da outra versão", async () => {
  const conferidas = { 1: { oficial: "BD/W47-E001" }, 2: { oficial: "BD/W47-E018", virada: true }, 3: { foto: 9 }, 4: { oficial: "BD/W47-E002" } };
  const foto = (id) => `https://tcgplayer-cdn.tcgplayer.com/product/${id}_in_1000x1000.jpg`;
  const cartas = [1, 2, 3, 4, 5].map((id) => ({ id: `ws-${id}`, image: foto(id) }));
  // Produto que o TCGplayer tirou do ar chega com a imagem já trocada antes.
  cartas[2].image = foto(9);
  const r = await aplicaConferidas(cartas, { conferidas, temFoto: async (u) => u === foto(4) });
  assert.deepEqual(cartas.map((c) => c.image), [imagemOficial("BD/W47-E001"), "/assets/cards/weiss/ws-2.webp", foto(9), foto(4), foto(5)]);
  assert.deepEqual(r, { conferidas: 3, jaTinham: 1 });
});

test("weiss-imagens-conferidas.json: carta certa, e a versão que o site oficial não mostra fica de fora", () => {
  const partes = (s) => /^(\S+) (.+) \[([^\]]+)\]$/.exec(s).slice(1);
  const cartas = Object.entries(CONFERIDAS);
  assert.ok(cartas.length >= 291);
  for (const [id, c] of cartas) {
    const [numero, nome, set] = partes(c.carta);
    assert.ok(imagemConferida(id), c.carta);
    if (c.foto) {
      const [n2, nome2] = partes(c.de);
      assert.equal(CONFERIDAS[c.foto], undefined, `${c.carta}: a foto é de uma carta sem foto`);
      assert.equal(nomeBase(nome), nomeBase(nome2), c.carta);
      assert.equal(numero.replace(/(?<=\d)(PS|PR|P|S)$/, ""), n2.replace(/(?<=\d)(PS|PR|P|S)$/, ""), c.carta);
      continue;
    }
    // O número do site é o da carta. Só difere a letra da versão, que o
    // TCGplayer deixou de fora em quatro, e a Riko que saiu com o da Chika.
    if (numero !== "LSS/W45-E035SP") assert.equal(c.oficial.replace(/(?<=\d)[SR]$/, ""), numero.replace(/(?<=\d)[SR]$/, ""), c.carta);
    const paralela = /\(Parallel Foil\)/.test(nome);
    assert.ok(!(paralela && ["SAO-SE23", "NK-WE22"].includes(set)), `${c.carta}: o site mostra a comum`);
    if (set === "SAO-SE26") assert.ok(paralela, `${c.carta}: o site mostra a Parallel Foil`);
  }
  // As viradas são exatamente os arquivos da pasta.
  const viradas = cartas.filter(([, c]) => c.virada).map(([id]) => `ws-${id}.webp`).sort();
  const pasta = new URL("../assets/cards/weiss/", import.meta.url);
  assert.ok(existsSync(pasta));
  assert.deepEqual(readdirSync(pasta).filter((f) => f.endsWith(".webp")).sort(), viradas);
});

// Foto da carta-irmã quando o TCGplayer não tem a da própria carta
// (scripts/lib/imagem-da-irma.mjs, 2026-11-12). Os produtos abaixo são os da
// TCGCSV (cat. 89, Riftbound) como estavam no dia, com o imageCount de lá.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { irmasComFoto, paresConferidos, nomeBase, numeroBase, qualificadores, temLetraDeVariante, qualificadoresDeArte, setSemCarimbo, fotosDasIrmas, temFotoNoCdn, CARTAZES, foilsVizinhas, REGRAS_BANDAI, REGRAS_DIGIMON, REGRAS_ONEPIECE, REGRAS_VANGUARD } from "../scripts/lib/imagem-da-irma.mjs";

const T1 = 24861, RAD = 24819, VEN = 24698, SFD = 24519, OGN = 24344, OPP = 24528;
const p = (productId, groupId, name, number, imageCount) => ({ productId, groupId, name, number, imageCount });

test("nome, qualificadores e número da carta", () => {
  assert.equal(nomeBase("Galio, Indefatigable (T1 Worlds Champion Signature Edition Bundle) (Serial Numbered)"), "Galio, Indefatigable");
  assert.deepEqual(qualificadores("Azir, Emperor of the Sands (Metal) (Prize Wall)"), ["metal", "prize wall"]);
  assert.deepEqual(qualificadores("Mech // Recruit"), []);
  assert.equal(numeroBase("168*/167"), "168/167");
  assert.equal(temLetraDeVariante("R03a"), true);
  assert.equal(temLetraDeVariante("007a/298"), true);
  assert.equal(temLetraDeVariante("T1S 003/005"), false, "o S do código do produto não é letra de variante");
  assert.equal(temLetraDeVariante("168*/167"), false);
  assert.equal(temLetraDeVariante("R01"), false);
});

test("Serial Numbered do T1 pega a foto da Signature Edition do mesmo número", () => {
  const irmas = irmasComFoto([
    p(716020, T1, "Galio, Indefatigable (T1 Worlds Champion Player Bundle)", "T1A 003/005", 1),
    p(716021, T1, "Galio, Indefatigable (T1 Worlds Champion Signature Edition Bundle)", "T1S 003/005", 1),
    p(716022, T1, "Galio, Indefatigable (T1 Worlds Champion Signature Edition Bundle) (Serial Numbered)", "T1S 003/005", 0)
  ]);
  assert.deepEqual([...irmas], [[716022, 716021]], "a Player Bundle tem outro número (T1A), não é irmã");
});

test("Signature (número com *) pega a Overnumbered do mesmo número", () => {
  const irmas = irmasComFoto([
    p(724600, RAD, "Ekko, Boy Who Shattered Time (Overnumbered)", "168/167", 1),
    p(724638, RAD, "Ekko, Boy Who Shattered Time (Signature)", "168*/167", 0)
  ]);
  assert.equal(irmas.get(724638), 724600);
});

test("promo de evento pega a carta do set de origem, a mais parecida primeiro", () => {
  const irmas = irmasComFoto([
    p(653055, OGN, "Lee Sin, Blind Monk", "257/298", 1),
    p(669256, OPP, "Lee Sin, Blind Monk (Metal) (Best Of)", "257/298", 1),
    p(662892, OPP, "Lee Sin, Blind Monk", "257/298", 0),
    p(689171, OPP, "Lee Sin, Blind Monk (Metal) (Prize Wall)", "257/298", 0)
  ]);
  assert.equal(irmas.get(662892), 653055, "a promo comum pega a carta comum do Origins, não a Metal");
  assert.equal(irmas.get(689171), 669256, "a Metal pega a Metal; no empate, a do mesmo set");
});

test("arte alternativa (número com letra) só pega irmã do MESMO set", () => {
  const irmas = irmasComFoto([
    p(722316, RAD, "Mind Rune (R03a)", "R03a", 1),
    p(709313, VEN, "Mind Rune (R03a)", "R03a", 0),
    p(722878, RAD, "Fury Rune", "R01", 1),
    p(678183, SFD, "Fury Rune", "R01", 0)
  ]);
  assert.equal(irmas.has(709313), false, "a R03a do Vendetta não é a do Radiance");
  assert.equal(irmas.get(678183), 722878, "a runa comum é a mesma arte em todo set");
});

test("sem irmã, sem imageCount ou com foto própria: nada muda", () => {
  const irmas = irmasComFoto([
    p(709917, VEN, "Mech // Recruit", "T03 // T04", 0),
    p(724641, RAD, "Jarvan IV, Exemplar of Demacia (Signature)", "179*/167", 0),
    p(724664, RAD, "Aphelios, Exalted (Heartsteel Overnumbered)", "179/167", 1),
    { productId: 1, groupId: VEN, name: "Carta (Foil)", number: "001/166" },
    p(2, VEN, "Carta", "001/166", 1)
  ]);
  assert.equal(irmas.size, 0, "nome diferente no mesmo número não é irmã; imageCount ausente conta como foto");
});

// Regras por jogo (2026-11-12). Produtos da TCGCSV como estavam no dia; quando
// a carta tinha foto, o imageCount 0 é fingido pra montar o caso.
const g = (groupId, grupo) => ({ groupId, grupo });
const q = (productId, grp, name, number, imageCount) => ({ productId, ...grp, name, number, imageCount });

test("Yu-Gi-Oh: a (Version N) só pega a mesma versão", () => {
  const LCKC = g(2195, "Legendary Collection Kaiba"), R2020 = g(24506, "Legendary Collection Kaiba (2020 Date Reprint)");
  const regras = { arte: /\bart\b|^version\b|^[a-z]$|arkana/i };
  const produtos = [
    q(161927, LCKC, "Blue-Eyes White Dragon (Version 1)", "LCKC-EN001", 1),
    q(162088, LCKC, "Blue-Eyes White Dragon (Version 3)", "LCKC-EN001", 1),
    q(658908, R2020, "Blue-Eyes White Dragon (Version 2)", "LCKC-EN001", 0),
    q(658909, R2020, "Blue-Eyes White Dragon (Version 3)", "LCKC-EN001", 0)
  ];
  assert.deepEqual([...irmasComFoto(produtos, regras)], [[658909, 162088]], "a Version 2 sem irmã da mesma versão fica sem foto");
  assert.equal(irmasComFoto(produtos).get(658908), 161927, "sem a regra, pegaria a Version 1 (outra arte)");
});

test("Yu-Gi-Oh: par conferido só entra quando a regra não acha irmã e a foto dele existe", () => {
  const TYP = g(1, "Thank You Pack"), STON = g(2, "Strike of Neos"), YS = g(3, "Starter Deck: Yuya");
  const pares = { 10: { foto: 20 }, 11: { foto: 20 }, 12: { foto: 21 }, 13: { foto: 99 } };
  const irmas = irmasComFoto([
    q(10, TYP, "Gene-Warped Warwolf", "TYP1-EN001", 0),
    q(11, TYP, "Gene-Warped Warwolf (Super Rare)", "YS16-EN016", 0), // a regra acha a de mesmo número
    q(12, TYP, "Deep Diver", "TYP1-EN007", 0), // a foto do par também é produto sem foto
    q(13, TYP, "Snowman Eater", "TYP1-EN009", 0), // o par saiu do TCGplayer
    q(14, TYP, "Raigeki", "TYP1-EN017", 0), // fora da tabela: arte nova sem aviso no nome
    q(20, STON, "Gene-Warped Warwolf", "STON-EN001", 1),
    q(21, STON, "Deep Diver", "SDRE-EN019", 0),
    q(22, YS, "Gene-Warped Warwolf", "YS16-EN016", 1),
    q(23, YS, "Raigeki", "RA05-EN110", 1)
  ], { arte: /\bart\b/i, pares });
  assert.deepEqual([...irmas], [[10, 20], [11, 22]]);
});

// Confere a tabela contra ela mesma, não contra data/ygo: o snapshot diário pode
// trazer um nome corrigido pelo TCGplayer, e o CI ficaria vermelho em toda PR.
test("ygo-foto-de-outro-set.json: mesma carta dos dois lados e nenhuma das que têm arte própria", () => {
  const { pares } = JSON.parse(readFileSync(new URL("../scripts/data/ygo-foto-de-outro-set.json", import.meta.url), "utf8"));
  const nome = (s) => nomeBase(s.replace(/^\S+ /, "")).toLowerCase();
  assert.ok(Object.keys(pares).length >= 500);
  for (const [id, { foto, carta, de }] of Object.entries(pares)) {
    assert.ok(Number.isInteger(foto) && String(foto) !== id, carta);
    assert.equal(nome(carta), nome(de), carta);
    assert.equal(pares[foto], undefined, `${carta}: a foto é de uma carta sem foto`);
    assert.doesNotMatch(carta, /\btoken\b|^LART-|-JPP/i, carta);
    // Rarity Collection 5, da 087 em diante: texto japonês sobre o desenho.
    assert.doesNotMatch(de, /^RA05-EN(08[7-9]|09\d|1\d\d)/, carta);
  }
});

test("Weiß: a (Alternate Art) não pega a comum", () => {
  const SAO = g(1608, "Sword Art Online II");
  const irmas = irmasComFoto([
    q(200173, SAO, "Winning Combination, Sinon & Kirito", "SAO/SE23-PE03 PR", 1),
    q(200174, SAO, "Winning Combination, Sinon & Kirito (Alternate Art)", "SAO/SE23-PE03 PR", 0)
  ], { arte: /\bart\b|^[a-z]$/i });
  assert.equal(irmas.size, 0);
});

test("Bandai: a Release Event pega a carta do mesmo set, e só ela", () => {
  const OP16 = g(24664, "The Time of Battle"), OP16RE = g(24677, "The Time of Battle Release Event Cards");
  const irmas = irmasComFoto([
    q(695988, OP16, "Curiel", "OP16-004", 1),
    q(696713, OP16RE, "Curiel", "OP16-004", 0)
  ], REGRAS_BANDAI);
  assert.equal(irmas.get(696713), 695988);
  assert.equal(setSemCarimbo("Carrying On His Will: 3rd Anniversary Tournament Cards", REGRAS_BANDAI.carimbo), "carrying on his will");
});

test("Bandai: mesmo número em outro set ou com qualificador não é a mesma arte", () => {
  const OP01 = g(3188, "Romance Dawn"), ST31 = g(24749, "ST-31: Starter Deck 31 RED Monkey.D.Luffy");
  const ST01 = g(3189, "ST-01: Starter Deck 1 Straw Hat Crew"), ST01PRE = g(17659, "ST-01: Starter Deck 1 Straw Hat Crew (Super Pre-Release Edition)");
  const FB06 = g(24247, "Rivals Clash"), SB02 = g(24288, "Manga Booster 02"), FB11 = g(24716, "Brightness of Hope");
  const produtos = [
    q(454534, OP01, "Nami", "OP01-016", 1),
    q(706310, ST31, "Nami", "OP01-016", 0),
    q(288228, ST01, "Monkey.D.Luffy (001)", "ST01-001", 1),
    q(412113, ST01PRE, "Monkey.D.Luffy (001)", "ST01-001", 0),
    q(635474, FB06, "World King", "FB06-096", 1),
    q(657507, SB02, "World King", "FB06-096", 0),
    q(713339, FB11, "Son Gohan : Future - FB11-032 (Alternate Art)", "FB11-032", 1),
    q(709978, FB11, "Son Gohan : Future - FB11-032", "FB11-032", 0)
  ];
  assert.equal(irmasComFoto(produtos).size, 4, "a regra do Riftbound casaria os quatro");
  assert.equal(irmasComFoto(produtos, REGRAS_BANDAI).size, 0, "deck inicial com arte nova, líder do Super Pre-Release, Manga Booster e alt-art: nenhum vale");
  assert.equal(qualificadoresDeArte("Saint Gunko (060) (Alternate Art)", REGRAS_BANDAI), "alternate art", "o (060) é código");
  assert.equal(qualificadoresDeArte("Carta (AP1*)", REGRAS_BANDAI), "ap1*", "com estrela é a paralela do Union Arena");
});

test("Digimon: o (X Antibody) é nome da carta, não versão de arte", () => {
  const BT27 = g(24865, "Ignition of X"), RE = g(24866, "Ignition of X Release Event Cards"), OUTRO = g(1, "Cyber Eden");
  const produtos = [
    q(729894, BT27, "Mamemon (X Antibody)", "BT27-065 U", 1),
    q(735394, RE, "Mamemon (X Antibody)", "BT27-065 U", 0),
    // a alt-art continua sendo outra arte, com ou sem o X Antibody no nome
    q(729900, BT27, "Mamemon (X Antibody) (Alternate Art)", "BT27-065 U", 1),
    q(735400, RE, "Dracomon (X Antibody) (Alternate Art)", "BT27-021 R", 0),
    q(728459, BT27, "Dracomon (X Antibody)", "BT27-021 R", 1),
    // mesmo nome e número em outro set não vale
    q(735500, OUTRO, "Mamemon (X Antibody)", "BT27-065 U", 0)
  ];
  assert.equal(irmasComFoto(produtos, REGRAS_BANDAI).size, 0, "sem a regra do Digimon a Release Event ficava sem irmã");
  const irmas = irmasComFoto(produtos, REGRAS_DIGIMON);
  assert.equal(irmas.get(735394), 729894, "pega a carta do set, não a alt-art");
  assert.equal(irmas.has(735400), false, "alt-art sem par de alt-art fica como está");
  assert.equal(irmas.has(735500), false);
  assert.equal(qualificadoresDeArte("Mamemon (X Antibody) (Alternate Art)", REGRAS_DIGIMON), "alternate art");
});

test("fotosDasIrmas troca a imagem da carta, menos a que já tem foto no CDN", async () => {
  const irmas = fotosDasIrmas();
  const grupo = { groupId: RAD, name: "Radiance" };
  const ekko = { image: "x/724600" }, assinada = { image: "x/724638" }, jarvan = { image: "x/724641" };
  irmas.anota({ productId: 724600, name: "Ekko, Boy Who Shattered Time (Overnumbered)", imageCount: 1 }, grupo, "168/167", ekko);
  irmas.anota({ productId: 724638, name: "Ekko, Boy Who Shattered Time (Signature)", imageCount: 0 }, grupo, "168*/167", assinada);
  irmas.anota({ productId: 724699, name: "Jarvan IV (Overnumbered)", imageCount: 1 }, grupo, "179/167", { image: "x/724699" });
  irmas.anota({ productId: 724641, name: "Jarvan IV (Signature)", imageCount: 0 }, grupo, "179*/167", jarvan);
  // o imageCount atrasou: a do Jarvan já está no CDN
  const consultadas = [];
  const r = await irmas.aplica((id) => `x/${id}`, { temFoto: async (url) => { consultadas.push(url); return url === "x/724641"; } });
  assert.equal(assinada.image, "x/724600");
  assert.equal(ekko.image, "x/724600");
  assert.equal(jarvan.image, "x/724641", "foto própria no CDN vence a da irmã");
  assert.deepEqual(consultadas.sort(), ["x/724638", "x/724641"], "só consulta quem a regra trocaria");
  assert.deepEqual([r.semFoto, r.comIrma, r.jaTinha], [2, 1, 1]);
  assert.match(r.resumo, /1 com a foto da irmã \(1 já tinham a própria no CDN\)/);
});

test("carta sem número só pega irmã do mesmo set (Palworld)", () => {
  const BP01 = g(24346, "Booster Pack 01"), PC = g(24345, "Prototype Cards");
  const irmas = irmasComFoto([
    q(1, PC, "Soul", "", 1),
    q(2, BP01, "Soul (SSS)", "", 0),
    q(3, BP01, "Soul (SSS) (2nd Edition)", "", 0),
    q(4, BP01, "Soul (SSS)", "", 1)
  ]);
  assert.equal(irmas.get(3), 4, "a 2ª edição pega a 1ª do mesmo set");
  assert.equal(irmas.get(2), 4);
  assert.equal(irmasComFoto([q(1, PC, "Soul", "", 1), q(2, BP01, "Soul (SSS)", "", 0)]).size, 0, "o Soul das Prototype Cards é outra arte");
});

test("Digimon: Celebration Event, (English Exclusive) e (Awakened) pegam a carta do set", () => {
  const RSB = g(23994, "Release Special Booster 2.5");
  const CEL = g(24076, "Release Special Booster 2.5 Celebration Event Cards");
  const EX = g(23200, "Exceed Apocalypse");
  const EXPR = g(23201, "Exceed Apocalypse Pre-Release Cards");
  const irmas = irmasComFoto([
    q(1, RSB, "Guilmon", "BT19-007 U", 1),
    q(2, CEL, "Guilmon", "BT19-007 U", 0),
    q(3, RSB, "Sistermon Ciel (Awakened)", "BT20-084 R", 1),
    q(4, CEL, "Sistermon Ciel (Awakened)", "BT20-084 R", 0),
    q(5, RSB, "Sistermon Ciel", "BT20-084 R", 1),
    q(6, EX, "Jellymon (English Exclusive)", "LM-002 U", 1),
    q(7, EXPR, "Jellymon (English Exclusive)", "LM-002 U", 0),
    // a alt-art segue sendo outra arte
    q(8, CEL, "Guilmon (Alternate Art)", "BT19-007 U", 0)
  ], REGRAS_DIGIMON);
  assert.deepEqual([...irmas], [[2, 1], [4, 3], [7, 6]]);
});

test("digimon-foto-de-outra-tiragem.json: só Demo Deck, torneio de loja e cartaz do Revision Pack, mesma carta dos dois lados", () => {
  const { pares } = JSON.parse(readFileSync(new URL("../scripts/data/digimon-foto-de-outra-tiragem.json", import.meta.url), "utf8"));
  const parte = (s) => {
    const [, numero, resto] = /^(\S+) (.+) \[[^\]]+\]$/.exec(s);
    return `${numero} ${nomeBase(resto).replace(/ - [A-Z0-9]+-\d+$/, "")}`.toLowerCase();
  };
  assert.ok(Object.keys(pares).length >= 34);
  assert.equal(Object.values(pares).filter((p) => p.cartaz).length, 8);
  for (const [id, { foto, carta, de, cartaz }] of Object.entries(pares)) {
    assert.ok(Number.isInteger(foto) && String(foto) !== id, carta);
    assert.equal(parte(carta), parte(de), carta);
    assert.equal(pares[foto], undefined, `${carta}: a foto é de uma carta sem foto`);
    assert.match(carta, cartaz ? /\[Revision Pack Cards\]$/ : /\[Demo Deck Exclusive Cards\]$|\(Store Tournament 2025 Vol\.4 (?:Winner|Participation) Pack\)/, carta);
  }
});

test("One Piece: o codinome da Baroque Works é nome da carta, não versão de arte", () => {
  const OP16 = g(24664, "The Time of Battle"), OP16RE = g(24677, "The Time of Battle Release Event Cards");
  const produtos = [
    q(696022, OP16, "Mr.2.Bon.Kurei(Bentham)", "OP16-036", 1),
    q(696725, OP16RE, "Mr.2.Bon.Kurei(Bentham)", "OP16-036", 0),
    q(696023, OP16, "Mr.3(Galdino) (Alternate Art)", "OP16-037", 1),
    q(696726, OP16RE, "Mr.3(Galdino)", "OP16-037", 0)
  ];
  assert.equal(irmasComFoto(produtos, REGRAS_BANDAI).size, 0, "sem a regra do nome a Release Event ficava sem foto");
  assert.deepEqual([...irmasComFoto(produtos, REGRAS_ONEPIECE)], [[696725, 696022]], "a (Alternate Art) continua sendo outra arte");
});

test("cartaz: 'Image Coming Soon' conta como sem foto e não serve de irmã", async () => {
  const ST01 = g(3189, "ST-01: Starter Deck 1 Straw Hat Crew"), RP = g(24006, "Revision Pack Cards"), DD = g(24007, "One Piece Demo Deck Cards");
  const produtos = [
    q(288234, ST01, "Jinbe", "ST01-005", 1),
    q(599777, RP, "Jinbe", "ST01-005", 1),
    q(602798, DD, "Jinbe", "ST01-005", 0)
  ];
  const pares = { 288234: { foto: 599777, cartaz: true }, 602798: { foto: 288234 } };
  assert.deepEqual([...irmasComFoto(produtos, { ...REGRAS_ONEPIECE, pares })], [[288234, 599777]], "o par que aponta pro cartaz não vale");
  // O HEAD reconhece o cartaz pelo ETag; foto de verdade no lugar dele volta a valer.
  const fetchReal = globalThis.fetch;
  const responde = (status, etag) => { globalThis.fetch = async () => new Response(null, { status, headers: etag ? { etag } : {} }); };
  try {
    const [cartaz] = CARTAZES;
    responde(200, `"${cartaz}"`);
    assert.equal(await temFotoNoCdn("x"), false);
    responde(200, `W/"${cartaz}"`);
    assert.equal(await temFotoNoCdn("x"), false);
    responde(200, '"16653c3e981549ea2125ed8040e6be37"');
    assert.equal(await temFotoNoCdn("x"), true);
    responde(200);
    assert.equal(await temFotoNoCdn("x"), true, "sem ETag vale o status");
    responde(403);
    assert.equal(await temFotoNoCdn("x"), false);
  } finally {
    globalThis.fetch = fetchReal;
  }
});

test("tabelas do Final Fantasy e do One Piece: mesma carta dos dois lados, só das famílias conferidas", () => {
  const nome = (resto) => nomeBase(resto.replace(/ - [A-Z]+-?\d+(?:-\d+)?(?= \(|$)/, ""));
  // "W24-004/21-102L" e "PR-123/16-140S" reimprimem a carta depois da barra.
  const parte = (s) => {
    const [, numero, resto] = /^(\S+) (.+) \[[^\]]+\]$/.exec(s);
    return `${numero.split("/").pop()} ${nome(resto)}`.toLowerCase();
  };
  const FAMILIAS = {
    fftcg: { minimo: 66, ok: /\[World Champion Decks 2024\]$|\[Starter Set: Heavensward\]$|\((?:October|November|April|March|June) 20\d\d[^)]*\)|Prerelease|^17-063R |^14-011H /, fora: /Deck Exclusive|Reprint\)/ },
    onepiece: { minimo: 107, ok: /Learn Together Deck Set\]$|\[One Piece Demo Deck Cards\]$|\(Demo Deck 2023\)|Event Pack Finalist(?: Ver\.)?\)|\(Beginners Deck Party \[ST-31\] - \[ST-36\]\)|\(Judge Pack Vol\. 8\)|\[Revision Pack Cards\]$/, fora: /Welcome Pack|Full Art|Alternate Art|Parallel/ }
  };
  for (const [jogo, { minimo, ok, fora }] of Object.entries(FAMILIAS)) {
    const { pares } = JSON.parse(readFileSync(new URL(`../scripts/data/${jogo}-foto-de-outra-tiragem.json`, import.meta.url), "utf8"));
    assert.ok(Object.keys(pares).length >= minimo, jogo);
    for (const [id, { foto, carta, de, cartaz }] of Object.entries(pares)) {
      assert.ok(Number.isInteger(foto) && String(foto) !== id, carta);
      assert.equal(parte(carta), parte(de), carta);
      assert.equal(pares[foto], undefined, `${carta}: a foto é de uma carta sem foto`);
      assert.doesNotMatch(carta, fora, carta);
      if (!cartaz) assert.match(carta, ok, carta);
      else assert.match(carta, /^ST0[1-4]-\d{3} /, `${carta}: cartaz só nos decks ST-01 a ST-04`);
    }
  }
});

// Vanguard (cat. 16), 27/12/2026: a promo "(Foil)" tem o número seguinte ao da
// comum, e a regra do número igual não as juntava.
const DPR = 2894;
const promo = (productId, name, number, imageCount, grupo = "D Promo Cards", groupId = DPR) => ({ productId, groupId, grupo, name, number, imageCount });

test("Vanguard: a promo (Foil) pega a comum de mesmo nome e número anterior, e só ela", () => {
  const comum = promo(697620, "Great Ceremony Mage, Reduas", "D-PR/1100EN", 1);
  const foil = promo(698303, "Great Ceremony Mage, Reduas (Foil)", "D-PR/1101EN", 0);
  const acha = (lista) => foilsVizinhas(lista, REGRAS_VANGUARD);
  assert.deepEqual([...acha([comum, foil])], [[698303, 697620]]);
  // o número repetido no fim do nome não atrapalha, nem o ano depois do EN
  assert.deepEqual([...acha([
    promo(698306, "Blue-haired Prodigy, Receus (D-PR/1106EN)", "D-PR/1106EN", 1),
    promo(698307, "Blue-haired Prodigy, Receus (Foil) (D-PR/1107EN)", "D-PR/1107EN", 0),
    promo(489713, "Squalid Freaks", "D-PR/186EN 2023", 1),
    promo(490046, "Squalid Freaks (Foil)", "D-PR/187EN 2023", 1)
  ])], [[698307, 698306], [490046, 489713]]);
  // outra carta no número anterior, número que não é o vizinho, comum sem foto,
  // outro grupo e carta que não é foil: nada
  assert.equal(acha([promo(1, "Fairoid", "D-PR/1100EN", 1), foil]).size, 0);
  assert.equal(acha([{ ...comum, number: "D-PR/1098EN" }, foil]).size, 0);
  assert.equal(acha([{ ...comum, number: "D-PR/1102EN" }, foil]).size, 0);
  assert.equal(acha([{ ...comum, imageCount: 0 }, foil]).size, 0);
  assert.equal(acha([{ ...comum, groupId: 1 }, foil]).size, 0);
  assert.equal(acha([comum, { ...foil, name: "Great Ceremony Mage, Reduas" }]).size, 0);
  assert.equal(acha([comum, foil].map((x) => ({ ...x, grupo: "V Promo Cards" }))).size, 0);
  // jogo sem a regra não muda
  assert.equal(foilsVizinhas([comum, foil], REGRAS_ONEPIECE).size, 0);
});

test("Vanguard: na foil quem decide é o CDN, porque o imageCount mente", async () => {
  const cartas = {};
  const irmas = fotosDasIrmas(REGRAS_VANGUARD);
  const poe = (x) => { cartas[x.productId] = { image: `x/${x.productId}` }; irmas.anota(x, { groupId: x.groupId, name: x.grupo }, x.number, cartas[x.productId]); };
  poe(promo(10, "Putzen", "D-PR/1104EN", 1));
  poe(promo(11, "Putzen (Foil)", "D-PR/1105EN", 1)); // diz que tem, e o CDN não tem
  poe(promo(20, "Friendship Fairy", "D-PR/240EN", 1));
  poe(promo(21, "Friendship Fairy (Foil)", "D-PR/241EN", 1)); // tem a própria
  poe(promo(30, "Raidon", "D-PR/296EN", 1)); // a comum também não tem
  poe(promo(31, "Raidon (Foil)", "D-PR/297EN", 0));
  const noCdn = new Set(["x/10", "x/20", "x/21"]);
  const r = await irmas.aplica((id) => `x/${id}`, { temFoto: async (url) => noCdn.has(url) });
  assert.equal(cartas[11].image, "x/10");
  assert.equal(cartas[21].image, "x/21", "foto própria vence");
  assert.equal(cartas[31].image, "x/31", "irmã sem arquivo não serve");
  assert.deepEqual([r.semFoto, r.comIrma, r.jaTinha], [2, 1, 0]);
});

test("vanguard-foto-de-outra-tiragem.json: mesma carta dos dois lados, só promo e uma SP pela outra SP", () => {
  const { pares } = JSON.parse(readFileSync(new URL("../scripts/data/vanguard-foto-de-outra-tiragem.json", import.meta.url), "utf8"));
  const nome = (s) => nomeBase(s.replace(/^.*?EN(?: \d{4})? /, "").replace(/ \[[^\]]+\]$/, "")).toLowerCase();
  assert.ok(Object.keys(pares).length >= 10);
  for (const [id, { foto, carta, de }] of Object.entries(pares)) {
    assert.ok(Number.isInteger(foto) && String(foto) !== id, carta);
    assert.ok(nome(carta), carta);
    assert.equal(nome(carta), nome(de), carta);
    assert.equal(pares[foto], undefined, `${carta}: a foto é de uma carta sem foto`);
    assert.equal(/\(SP\)/.test(carta), /\(SP\)/.test(de), `${carta}: a SP não tem a caixa de texto da comum`);
    if (!/\(SP\)/.test(carta)) assert.match(carta, /Promo Cards\]$/, carta);
  }
});

// 27/12/2026: jogos em que o nome e o número não dizem a arte usam só a tabela.
test("soPares: sem par na tabela, nem a irmã de mesmo nome e número entra", () => {
  const UA = g(24602, "Union Arena Promos"), NC = g(24603, "BLEACH: Thousand-Year Blood War Vol. 3 New Card Selection");
  const produtos = [
    q(733424, UA, "Shinji Hirako", "UE20BT/BLC-3-010", 0),
    q(1, NC, "Shinji Hirako", "UE20BT/BLC-3-010", 1),
    q(733421, UA, "Shunsui Kyoraku", "UE20BT/BLC-3-020", 0),
    q(735294, UA, "Shunsui Kyoraku (Gold Foil)", "UE20BT/BLC-3-020", 1),
    q(733422, UA, "Sem Foto", "UE20BT/BLC-3-021", 0),
    q(2, UA, "Sem Foto (Gold Foil)", "UE20BT/BLC-3-021", 0)
  ];
  const pares = { 733421: { foto: 735294 }, 733422: { foto: 2 } };
  assert.deepEqual([...irmasComFoto(produtos, { soPares: true, pares })], [[733421, 735294]], "o par cuja foto não existe também não vale");
  assert.equal(irmasComFoto(produtos, { pares }).get(733424), 1, "sem o soPares a regra juntaria as duas artes");
});

test("tabelas dos jogos menores: mesma carta dos dois lados e nenhuma das que ficaram de fora", async () => {
  // Rótulo: "<número> <nome> [<set>]"; o Sorcery não tem número. O TCGplayer
  // às vezes repete o número no nome ("- FAB424", "-P31 (Foil)").
  const parte = (jogo, s) => {
    const [, resto, set] = /^(.+) \[([^\]]+)\]$/.exec(s);
    const [, numero, nome] = jogo === "sorcery" ? [null, "", resto] : /^(\S+(?: \/\/? \S+)?) (.+)$/.exec(resto);
    return { numero, set, nome: nomeBase(nome.replace(/ \(Judge Pack .*$/, "").replace(/ - ?[A-Z]+\d*-?\d+(?:EN)?(?: \(.*)?$/, "")).toLowerCase() };
  };
  const frente = (nome) => nomeBase(nome.split(" // ")[0]);
  const JOGOS = {
    riftbound: { minimo: 16, fora: [709313, 709314, 709745, 709747, 662901, 695879, 695880, 678187, 701526, 702608] },
    sorcery: { minimo: 4, fora: [530319] },
    shadowverse: { minimo: 7, fora: [675223, 675233, 675220, 675230] },
    dbfw: { minimo: 8, fora: [548282] },
    gundam: { minimo: 4, fora: [723245] },
    godzilla: { minimo: 18, fora: [] },
    fab: { minimo: 15, fora: [711587, 711588, 701472, 517866, 646475] },
    unionarena: { minimo: 2, fora: [733424, 733425, 727826] }
  };
  for (const [jogo, { minimo, fora }] of Object.entries(JOGOS)) {
    const pares = await paresConferidos(jogo);
    assert.ok(Object.keys(pares).length >= minimo, jogo);
    for (const id of fora) assert.equal(pares[id], undefined, `${jogo} ${id}: sem outra tiragem com o mesmo desenho`);
    for (const [id, { foto, carta, de }] of Object.entries(pares)) {
      assert.ok(Number.isInteger(foto) && String(foto) !== id, carta);
      assert.equal(pares[foto], undefined, `${carta}: a foto é de uma carta sem foto`);
      const a = parte(jogo, carta), b = parte(jogo, de);
      // Ficha de duas faces: a foto mostra a da frente.
      assert.equal(frente(a.nome), frente(b.nome), carta);
    }
  }
});

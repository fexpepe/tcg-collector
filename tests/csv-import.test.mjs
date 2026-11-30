// Testes dos helpers PUROS do importador de CSV (TCGplayer/Collectr/Dex) do
// src/backup-import.js (saíram do shared.js em 2026-09-14), capturados via sandbox. Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadBackupImport } from "./lib/shared-sandbox.mjs";

const sb = loadBackupImport(
  "window.__test = { parseCsvText, mapCsvHeader, mapCsvVariant, mapCsvCondition, mapCsvLanguage, mapCsvGame, csvSetKeys, csvMais };"
);
const api = sb.window.__test;

test("parseCsvText: aspas com vírgula/aspas internas, CRLF e separador ;", () => {
  // Array.from: arrays do sandbox (outro realm do vm) falham no deepStrictEqual.
  const rows = api.parseCsvText('Name,Set\n"Erika\'s Venusaur, Holo","Gym ""Heroes"""\r\nPikachu,Base Set\n');
  assert.deepEqual(Array.from(rows[1]), ["Erika's Venusaur, Holo", 'Gym "Heroes"']);
  assert.deepEqual(Array.from(rows[2]), ["Pikachu", "Base Set"]);

  const semi = api.parseCsvText("Name;Qty\nMewtwo;2");
  assert.deepEqual(Array.from(semi[1]), ["Mewtwo", "2"]);
});

test("mapCsvHeader: formato TCGplayer", () => {
  const cols = api.mapCsvHeader(["Quantity", "Name", "Simple Name", "Set", "Card Number", "Set Code", "Printing", "Condition", "Language", "Rarity", "Product ID", "SKU"]);
  assert.equal(cols.qty, 0);
  assert.equal(cols.name, 1); // "Name" vence "Simple Name" (ordem de sinônimos)
  assert.equal(cols.set, 3);
  assert.equal(cols.number, 4);
  assert.equal(cols.variant, 6);
  assert.equal(cols.condition, 7);
  assert.equal(cols.language, 8);
});

test("mapCsvHeader: formato Collectr (Product Name/Variance/Game)", () => {
  const cols = api.mapCsvHeader(["Product Name", "Set", "Game", "Card Number", "Variance", "Quantity", "Price"]);
  assert.equal(cols.name, 0);
  assert.equal(cols.set, 1);
  assert.equal(cols.game, 2);
  assert.equal(cols.number, 3);
  assert.equal(cols.variant, 4);
  assert.equal(cols.qty, 5);
});

test("mapCsvVariant: printings do TCGplayer", () => {
  assert.equal(api.mapCsvVariant("Holofoil"), "Holo");
  assert.equal(api.mapCsvVariant("Reverse Holofoil"), "Reverse");
  assert.equal(api.mapCsvVariant("1st Edition Holofoil"), "1st Edition");
  assert.equal(api.mapCsvVariant("Normal"), "Normal");
  assert.equal(api.mapCsvVariant(""), "Normal");
  // Jogos TCGCSV (Magic, One Piece, YGO): Foil é variante própria, e
  // "Non-Foil" NÃO pode cair nela.
  assert.equal(api.mapCsvVariant("Foil"), "Foil");
  assert.equal(api.mapCsvVariant("Non-Foil"), "Normal");
  assert.equal(api.mapCsvVariant("Nonfoil"), "Normal");
});

test("mapCsvCondition: nomes longos e siglas", () => {
  assert.equal(api.mapCsvCondition("Near Mint"), "NM");
  assert.equal(api.mapCsvCondition("Lightly Played"), "SP");
  assert.equal(api.mapCsvCondition("Moderately Played"), "MP");
  assert.equal(api.mapCsvCondition("Heavily Played"), "HP");
  assert.equal(api.mapCsvCondition("Damaged"), "D");
  assert.equal(api.mapCsvCondition(""), "NM");
});

test("mapCsvLanguage/mapCsvGame", () => {
  assert.equal(api.mapCsvLanguage("Portuguese"), "pt");
  assert.equal(api.mapCsvLanguage("Japanese"), "ja");
  assert.equal(api.mapCsvLanguage("English"), "en");
  assert.equal(api.mapCsvGame("Pokemon"), "pokemon");
  assert.equal(api.mapCsvGame("Disney Lorcana"), "lorcana");
  assert.equal(api.mapCsvGame("One Piece Card Game"), "onepiece");
  assert.equal(api.mapCsvGame("Sports"), "");
});

test("mapCsvGame: os 13 jogos, nas grafias do Collectr/TCGplayer", () => {
  assert.equal(api.mapCsvGame("Magic: The Gathering"), "magic");
  assert.equal(api.mapCsvGame("MTG"), "magic");
  assert.equal(api.mapCsvGame("Yu-Gi-Oh!"), "ygo");
  assert.equal(api.mapCsvGame("YuGiOh"), "ygo");
  assert.equal(api.mapCsvGame("Digimon Card Game"), "digimon");
  assert.equal(api.mapCsvGame("Flesh and Blood TCG"), "fab");
  assert.equal(api.mapCsvGame("Flesh & Blood"), "fab");
  assert.equal(api.mapCsvGame("Gundam Card Game"), "gundam");
  assert.equal(api.mapCsvGame("Dragon Ball Super: Fusion World"), "dbfw");
  assert.equal(api.mapCsvGame("Riftbound: League of Legends TCG"), "riftbound");
  assert.equal(api.mapCsvGame("Union Arena"), "unionarena");
  assert.equal(api.mapCsvGame("Star Wars: Unlimited"), "swu");
  // O Destiny (dados, 2016–2019) não está no site: não pode cair no Unlimited.
  assert.equal(api.mapCsvGame("Star Wars: Destiny"), "");
  // Grafia do TCGplayer (categoria "Cyberpunk TCG").
  assert.equal(api.mapCsvGame("Cyberpunk TCG"), "cyberpunk");
  // Categoria do TCGplayer: "Sorcery Contested Realm" (sem os dois-pontos).
  assert.equal(api.mapCsvGame("Sorcery Contested Realm"), "sorcery");
  assert.equal(api.mapCsvGame("Sorcery: Contested Realm"), "sorcery");
  // TCGplayer escreve "WoW"; o Collectr, o nome por extenso.
  assert.equal(api.mapCsvGame("WoW"), "wow");
  assert.equal(api.mapCsvGame("World of Warcraft TCG"), "wow");
  assert.equal(api.mapCsvGame("Harry Potter TCG"), "harrypotter");
  assert.equal(api.mapCsvGame("Naruto Card Game"), "narutocg"); // a linha do TCGplayer, que só tem o de 2027
  // Jogos próprios desde 2026-11-12: a Kayou (como o Collectr escreve) e o Mythos.
  assert.equal(api.mapCsvGame("Naruto Kayou"), "narutokayou");
  assert.equal(api.mapCsvGame("Marvel Hero Rush"), "herorush");
  assert.equal(api.mapCsvGame("Marvel HeroRush"), "herorush");
  assert.equal(api.mapCsvGame("Rush of Ikorr"), "ikorr");
  assert.equal(api.mapCsvGame("Naruto Mythos TCG"), "narutomythos");
  assert.equal(api.mapCsvGame("Naruto"), "naruto");
  // Categoria do TCGplayer: "Palworld OFFICIAL CARD GAME".
  assert.equal(api.mapCsvGame("Palworld OFFICIAL CARD GAME"), "palworld");
  assert.equal(api.mapCsvGame("Palworld"), "palworld");
  assert.equal(api.mapCsvGame("Hunter x Hunter"), "hxh");
  // LOTR da Decipher; o set do Magic com o mesmo tema é "Magic: The Gathering".
  assert.equal(api.mapCsvGame("Lord of the Rings TCG"), "lotr");
  assert.equal(api.mapCsvGame("The Lord of the Rings Trading Card Game"), "lotr");
  // O CCG da Score; o "Dragon Ball Z TCG" da Panini não está no catálogo.
  assert.equal(api.mapCsvGame("Dragon Ball Z CCG"), "dbz");
  assert.equal(api.mapCsvGame("Dragon Ball GT TCG"), "dbz");
  assert.equal(api.mapCsvGame("Dragon Ball Super Fusion World"), "dbfw");
  // Carddass Masters é de várias IPs: o jogo vence a marca.
  assert.equal(api.mapCsvGame("Carddass Masters"), "cdm");
  assert.equal(api.mapCsvGame("Hunter x Hunter Carddass Masters"), "cdm");
  // Gundam Carddass é o jogo vintage; "Gundam" sozinho segue sendo o Card Game.
  assert.equal(api.mapCsvGame("Gundam Carddass"), "gcd");
  assert.equal(api.mapCsvGame("SD Gundam Carddass"), "gcd");
  // Gundam War (1999–2011) também vem antes do "gundam" genérico.
  assert.equal(api.mapCsvGame("Gundam War"), "gw");
  // Saint Seiya pelos três nomes: o japonês, o do Brasil e o dos EUA.
  assert.equal(api.mapCsvGame("Saint Seiya"), "seiya");
  assert.equal(api.mapCsvGame("Cavaleiros do Zodíaco"), "seiya");
  assert.equal(api.mapCsvGame("Knights of the Zodiac"), "seiya");
  // Os outros dois jogos de Saint Seiya vencem o genérico.
  assert.equal(api.mapCsvGame("Saint Seiya Crusade"), "seiyacr");
  assert.equal(api.mapCsvGame("Saint Seiya Trading Collection"), "seiyatc");
  // Fullmetal Alchemist Carddass (2004–2005); o set do FMA do Union Arena
  // segue no Union Arena.
  assert.equal(api.mapCsvGame("Fullmetal Alchemist Carddass"), "fma");
  assert.equal(api.mapCsvGame("Fullmetal Alchemist Alchemic Card Battle"), "fma");
  assert.equal(api.mapCsvGame("Union Arena Fullmetal Alchemist"), "unionarena");
  // Pokémon Carddass vence o "pok" genérico (o Pokémon TCG), com e sem acento.
  assert.equal(api.mapCsvGame("Pokémon Carddass"), "pcd");
  assert.equal(api.mapCsvGame("Pokemon Carddass"), "pcd");
  // A Anime Collection (pcda) vence as duas, pelo "anime".
  assert.equal(api.mapCsvGame("Pokémon Carddass Anime Collection"), "pcda");
  assert.equal(api.mapCsvGame("Pokemon Carddass Anime"), "pcda");
  assert.equal(api.mapCsvGame("Pokemon"), "pokemon");
  // Jogo próprio desde 2026-11-13 (antes cairia no Naruto vintage).
  assert.equal(api.mapCsvGame("Naruto Boruto Card Game"), "narutoboruto");
  assert.equal(api.mapCsvGame("Chrono Clash System"), "narutoboruto");
  assert.equal(api.mapCsvGame("Naruto Trading Cards"), "narutotc");
  assert.equal(api.mapCsvGame("Gundam Card Game"), "gundam");
  // TCGplayer escreve "Weiss Schwarz"; quem digita o nome alemão, "Weiß Schwarz".
  assert.equal(api.mapCsvGame("Weiss Schwarz"), "weiss");
  assert.equal(api.mapCsvGame("Weiß Schwarz"), "weiss");
  assert.equal(api.mapCsvGame("Godzilla Card Game"), "godzilla");
  assert.equal(api.mapCsvGame("Final Fantasy TCG"), "fftcg");
  assert.equal(api.mapCsvGame("Final Fantasy Trading Card Game"), "fftcg");
  assert.equal(api.mapCsvGame("Grand Archive TCG"), "grandarchive");
  assert.equal(api.mapCsvGame("Grand Archive"), "grandarchive");
  assert.equal(api.mapCsvGame("hololive OFFICIAL CARD GAME"), "hololive");
  assert.equal(api.mapCsvGame("Hololive Official Card Game"), "hololive");
  // Dragon Ball Super Masters: o nome do TCGplayer e o do Collectr; o Fusion
  // World segue no dbfw.
  assert.equal(api.mapCsvGame("Dragon Ball Super CCG"), "dbs");
  assert.equal(api.mapCsvGame("Dragon Ball Super Card Game"), "dbs");
  assert.equal(api.mapCsvGame("Dragon Ball Super: Masters"), "dbs");
  assert.equal(api.mapCsvGame("Dragon Ball Super Fusion World"), "dbfw");
  assert.equal(api.mapCsvGame("Dragon Ball Super Card Game Fusion World"), "dbfw");
  assert.equal(api.mapCsvGame("Shadowverse: Evolve"), "shadowverse");
  assert.equal(api.mapCsvGame("Shadowverse Evolve"), "shadowverse");
  assert.equal(api.mapCsvGame("Cardfight Vanguard"), "vanguard");
  assert.equal(api.mapCsvGame("Cardfight!! Vanguard"), "vanguard");
  assert.equal(api.mapCsvGame("Duel Masters"), "duelmasters");
  assert.equal(api.mapCsvGame("Magic: The Gathering"), "magic");
});

test("csvSetKeys: nome cru e sem o prefixo de código", () => {
  const keys = [...api.csvSetKeys("SV08.5: Prismatic Evolutions")];
  assert.ok(keys.includes("sv085prismaticevolutions"));
  assert.ok(keys.includes("prismaticevolutions"));
});

// ---------------------------------------------------------------------------
// ManaBox e Dragon Shield MV — os dois scanners grátis mais usados no Brasil.
// O caminho de entrada do Sleevu passa por eles: quem já escaneou a coleção
// num dos dois não deveria ter que redigitar nada aqui. Cabeçalhos conferidos
// contra a documentação de cada app (ver docs/IMPORTAR.md).
// ---------------------------------------------------------------------------

const MANABOX_HEADER = ["Name", "Set Code", "Set Name", "Collector Number", "Foil", "Rarity",
  "Quantity", "ManaBox ID", "Scryfall ID", "Purchase Price", "Misprint", "Altered",
  "Condition", "Language", "Purchase Price Currency"];

const DRAGONSHIELD_HEADER = ["Folder Name", "Quantity", "Trade Quantity", "Card Name", "Set Code",
  "Set Name", "Card Number", "Condition", "Printing", "Language", "Price Bought",
  "Date Bought", "LOW", "MID", "MARKET"];

test("ManaBox: o cabeçalho inteiro cai nas colunas certas", () => {
  const c = api.mapCsvHeader(MANABOX_HEADER);
  assert.equal(c.name, 0);
  assert.equal(c.set, 2);        // "Set Name" ganha de "Set Code"
  assert.equal(c.number, 3);     // "Collector Number"
  assert.equal(c.variant, 4);    // "Foil"
  assert.equal(c.qty, 6);
  assert.equal(c.condition, 12);
  assert.equal(c.language, 13);
});

test("ManaBox: 'etched' é foil, não carta normal", () => {
  // O ManaBox escreve etched SECO na coluna Foil, e "etched" não contém
  // "foil": antes caía em Normal e a carta entrava na coleção como se não
  // fosse foil — perda silenciosa, na impressão mais cara do Magic moderno.
  assert.equal(api.mapCsvVariant("etched"), "Etched");
  assert.equal(api.mapCsvVariant("Etched Foil"), "Etched");
  assert.equal(api.mapCsvVariant("foil"), "Foil");
  assert.equal(api.mapCsvVariant("normal"), "Normal");
});

test("ManaBox: as condições vêm com underscore", () => {
  assert.equal(api.mapCsvCondition("near_mint"), "NM");
  assert.equal(api.mapCsvCondition("excellent"), "SP");
  assert.equal(api.mapCsvCondition("good"), "MP");
  assert.equal(api.mapCsvCondition("light_played"), "SP");
  assert.equal(api.mapCsvCondition("played"), "MP");
  assert.equal(api.mapCsvCondition("poor"), "D");
});

test("Dragon Shield: o preâmbulo 'sep=,' não vira cabeçalho", () => {
  // Sem tirar a linha, ela era lida como cabeçalho, o mapeamento voltava
  // TUDO -1 e o arquivo inteiro não importava — nenhuma carta, sem erro.
  const csv = "sep=,\n" + DRAGONSHIELD_HEADER.join(",") +
    "\nMinha pasta,2,0,Lightning Bolt,2X2,Double Masters 2022,117,NearMint,Normal,English,0,,0,0,0\n";
  const rows = api.parseCsvText(csv);
  assert.deepEqual(Array.from(rows[0]), DRAGONSHIELD_HEADER);

  const c = api.mapCsvHeader(Array.from(rows[0]));
  assert.equal(c.qty, 1);        // "Quantity" antes de "Trade Quantity"
  assert.equal(c.name, 3);       // "Card Name"
  assert.equal(c.set, 5);        // "Set Name"
  assert.equal(c.number, 6);
  assert.equal(c.condition, 7);
  assert.equal(c.variant, 8);    // "Printing"
  assert.equal(c.language, 9);

  const linha = Array.from(rows[1]);
  assert.equal(linha[c.name], "Lightning Bolt");
  assert.equal(api.mapCsvCondition(linha[c.condition]), "NM");
  assert.equal(api.mapCsvVariant(linha[c.variant]), "Normal");
});

test("Dragon Shield: o separador declarado no preâmbulo é o que vale", () => {
  // Um ; declarado tem que vencer a heurística, mesmo com vírgulas no meio
  // do nome — que é justamente o caso que a heurística erraria.
  const rows = api.parseCsvText('sep=;\nCard Name;Quantity\nErika\'s Venusaur, Holo;3\n');
  assert.deepEqual(Array.from(rows[1]), ["Erika's Venusaur, Holo", "3"]);
});

test("Dragon Shield: condições em CamelCase e idioma por extenso", () => {
  assert.equal(api.mapCsvCondition("NearMint"), "NM");
  assert.equal(api.mapCsvCondition("LightPlayed"), "SP");
  assert.equal(api.mapCsvCondition("Excellent"), "SP");
  assert.equal(api.mapCsvCondition("Good"), "MP");
  assert.equal(api.mapCsvCondition("Played"), "MP");
  assert.equal(api.mapCsvCondition("Poor"), "D");
  assert.equal(api.mapCsvLanguage("Portuguese (Brazil)"), "pt");
});

test("CSV sem preâmbulo continua igual (a heurística não foi mexida)", () => {
  const rows = api.parseCsvText("Name;Qty\nMewtwo;2");
  assert.deepEqual(Array.from(rows[1]), ["Mewtwo", "2"]);
  const tab = api.parseCsvText("Name\tQty\nMewtwo\t2");
  assert.deepEqual(Array.from(tab[1]), ["Mewtwo", "2"]);
});

test("csvMais: o '+' do fim do número separa a paralela da carta base", () => {
  // Godzilla: "EBP01-001+" (SP) e "EBP01-001++" (SSP) são cartas próprias.
  assert.equal(api.csvMais("EBP01-001"), "");
  assert.equal(api.csvMais("EBP01-001+"), "+");
  assert.equal(api.csvMais("EBP01-001++"), "++");
  assert.equal(api.csvMais(" Rage-EGZ01+ "), "+");
  // Só o FIM conta, e só antes da barra do total.
  assert.equal(api.csvMais("4/102"), "");
  assert.equal(api.csvMais(""), "");
});

// Apelidos em romaji das cartas japonesas ("sasuke" acha うちはサスケ) saíram do
// núcleo (2026-11-28, pacote 4A do plano de revisão): a tabela mora em
// functions/_lib/apelidos-jp.js, o build grava o texto na carta (campo
// `apelidos`) e o cardSearchHaystack só junta `card.apelidos`.
//
// Este teste trava as três pontas:
//   1. a TABELA e a função, no módulo novo (e fora do shared.js);
//   2. os ESCRITORES (writeGameCatalog e o merge-catalogs do Pokémon), que são
//      quem carimba o campo em todo build;
//   3. o DADO versionado: nenhuma carta pode ter o campo diferente do que a
//      função calcula do nome e do jogo (cada bloco da tabela só vale nos jogos
//      da franquia dele, desde 2026-11-29) — se alguém mexer na tabela ou no nome e esquecer
//      de regerar, a busca em romaji fica torta entre o deploy e o build seguinte.
// Roda com: node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import {
  JP_NAME_ALIASES, jpNameAliases, apelidosDaCarta, franquiasDaCarta, carimbaApelido, carimbaApelidos
} from "../functions/_lib/apelidos-jp.js";
import { writeGameCatalog, jogoDoDiretorio } from "../scripts/lib/sync-common.mjs";
import { loadShared } from "./lib/shared-sandbox.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
// Fim de linha do checkout Windows (CRLF) não pode reprovar o teste: o CI é LF.
const lerFonte = (rel) => readFileSync(join(raiz, rel), "utf8").replace(/\r\n/g, "\n");

// ── 1. A tabela e a função ──────────────────────────────────────────────────

test("a tabela mora no módulo novo, com as mesmas 111 entradas do shared.js de antes", () => {
  assert.equal(JP_NAME_ALIASES.length, 111);
  // Impressão da tabela como saiu do shared.js em 2026-11-28. Mexeu de propósito
  // (personagem novo)? Atualize este número E regere o dado (a prova do campo
  // abaixo reprova até regerar).
  const hash = createHash("sha256").update(JSON.stringify(JP_NAME_ALIASES)).digest("hex").slice(0, 16);
  assert.equal(hash, "641d24deaed227f6");
  const porNome = Object.fromEntries(JP_NAME_ALIASES);
  assert.deepEqual(porNome.sasuke, ["サスケ"]);
  assert.deepEqual(porNome.luffy, ["ルフィ"]);
  assert.deepEqual(porNome.killua, ["キルア"]);
});

test("a tabela e a função não voltaram pro shared.js", () => {
  const shared = lerFonte("src/shared.js");
  assert.ok(!shared.includes("JP_NAME_ALIASES"), "a tabela voltou pro núcleo");
  assert.ok(!shared.includes("jpNameAliases"), "a função voltou pro núcleo");
  assert.ok(shared.includes("card.apelidos"), "o cardSearchHaystack parou de ler o campo");
});

test("apelidosDaCarta: romaji dos nomes em japonês, na ordem da tabela, sem espaço nas pontas", () => {
  assert.equal(apelidosDaCarta({ name: "うちはサスケ" }, "naruto"), "sasuke");
  assert.equal(apelidosDaCarta({ name: "Monkey D. Luffy", nameJp: "モンキー・D・ルフィ" }, "onepiece"), "luffy monkey");
  assert.equal(apelidosDaCarta({ name: "キルア＝ゾルディック" }, "hxh"), "killua zoldyck");
  // Só name + nameJp contam; latino puro, vazio e carta nula não ganham nada.
  assert.equal(apelidosDaCarta({ name: "Pikachu", nameEn: "サスケ" }, "naruto"), "");
  assert.equal(apelidosDaCarta({}, "naruto"), "");
  assert.equal(apelidosDaCarta(null, "naruto"), "");
  // A função do módulo devolve o texto com espaço na frente de cada termo (como
  // o shared.js devolvia); o campo da carta é esse texto sem as pontas.
  assert.equal(jpNameAliases("うちはサスケ"), " sasuke");
});

// 2026-11-29: a tabela casa PEDAÇO do nome, então cada bloco só vale nos jogos
// da franquia dele. Antes, 5.136 cartas tinham apelido de personagem alheio.
test("apelidosDaCarta: cada bloco só vale nos jogos da franquia dele", () => {
  // Jogo de outra franquia (ou de nenhuma) não ganha nada, nem sem jogo.
  assert.equal(apelidosDaCarta({ name: "ゾロア" }, "pokemon"), "", "Zorua não é o Zoro");
  assert.equal(apelidosDaCarta({ name: "チリーン" }, "pokemon"), "", "リー não é o Rock Lee");
  assert.equal(apelidosDaCarta({ name: "レッツ・ドギラゴン" }, "duelmasters"), "");
  assert.equal(apelidosDaCarta({ name: "アッガイ" }, "gw"), "");
  assert.equal(apelidosDaCarta({ name: "うちはサスケ" }), "", "sem o jogo, sem apelido");
  // Dentro de um jogo de franquia, só o bloco dela.
  assert.equal(apelidosDaCarta({ name: "ナミ" }, "naruto"), "", "a Tsunami do Naruto não é a Nami do One Piece");
  assert.equal(apelidosDaCarta({ name: "ナミ" }, "onepiece"), "nami");
  assert.equal(apelidosDaCarta({ name: "ロロノア・ゾロ" }, "onepiece"), "zoro");
  assert.equal(apelidosDaCarta({ name: "ミス・メリークリスマス" }, "onepiece"), "merry", "o \"lee\" do Naruto sai");
  // Todo jogo do Naruto (o slug começa com naruto) é da franquia.
  for (const jogo of ["narutotc", "narutocg", "narutoboruto", "narutokayou"]) {
    assert.equal(apelidosDaCarta({ name: "うちはサスケ" }, jogo), "sasuke", jogo);
  }
  // Jogos de várias séries: a série vem do id.
  assert.equal(apelidosDaCarta({ id: "nrt-mb-nr01-5", name: "うちはサスケ" }, "mbc"), "sasuke");
  assert.equal(apelidosDaCarta({ id: "op-mb-op01-1", name: "モンキー・D・ルフィ" }, "mbc"), "luffy monkey");
  assert.equal(apelidosDaCarta({ id: "hxh-mb-hh01-3", name: "キルア" }, "mbc"), "killua");
  assert.equal(apelidosDaCarta({ id: "mb-db01-49", name: "フリーザ" }, "mbc"), "", "Dragon Ball não é de nenhuma");
  assert.equal(apelidosDaCarta({ id: "mb-as01-1", name: "うちはサスケ" }, "mbc"), "sasuke", "Jヒーロー junta as três");
  assert.equal(apelidosDaCarta({ id: "mb-as01-2", name: "モンキー・D・ルフィ" }, "mbc"), "luffy monkey");
  assert.equal(apelidosDaCarta({ id: "cdm-hxh-p-19", name: "Gon Freecss", nameJp: "ゴン＝フリークス" }, "cdm"), "gon freecss");
  assert.equal(apelidosDaCarta({ id: "cdm-naruto-m-1", name: "ロック・リー" }, "cdm"), "lee rock");
  assert.equal(apelidosDaCarta({ id: "cdm-eva-cr-1", name: "リリス" }, "cdm"), "");
  assert.equal(apelidosDaCarta({ id: "cdm-hxh-p-9", name: "ガイド" }, "cdm"), "", "o \"guy\" do Naruto não vale no HxH");
  assert.deepEqual(franquiasDaCarta({ id: "x" }, "jump"), ["naruto", "onepiece", "hxh"]);
  assert.deepEqual(franquiasDaCarta({ id: "x" }, "magic"), []);
});

test("jogoDoDiretorio: o slug do jogo sai de data/<jogo>/ (webDir ou caminho físico)", () => {
  assert.equal(jogoDoDiretorio(new URL("file:///x/qualquer/"), "data/naruto/"), "naruto");
  assert.equal(jogoDoDiretorio(new URL("file:///D:/repo/data/mbc/")), "mbc");
  assert.equal(jogoDoDiretorio(new URL("file:///D:/repo/data/onepiece")), "onepiece");
  assert.equal(jogoDoDiretorio(new URL("file:///tmp/apelidos-jp-x/")), "");
});

test("carimbaApelido: grava, regrava quando o nome muda, tira quando deixa de casar, e é idempotente", () => {
  const carta = { id: "x-1", name: "うちはサスケ" };
  assert.equal(carimbaApelido(carta, "naruto"), true);
  assert.equal(carta.apelidos, "sasuke");
  assert.equal(carimbaApelido(carta, "naruto"), false, "segunda passada não pode mudar nada");
  carta.name = "ナルト"; carta.nameJp = "";
  assert.equal(carimbaApelido(carta, "naruto"), true);
  assert.equal(carta.apelidos, "naruto");
  carta.name = "Naruto Uzumaki";
  assert.equal(carimbaApelido(carta, "naruto"), true);
  assert.ok(!("apelidos" in carta), "carta que deixou de casar perde o campo (nada de campo vazio no dado)");
  assert.equal(carimbaApelido(carta, "naruto"), false);
  const lista = [{ name: "サスケ" }, { name: "Pikachu" }, { name: "ルフィ", apelidos: "luffy" }];
  assert.equal(carimbaApelidos(lista, "naruto"), 2, "a サスケ ganha; a ルフィ perde o campo, que é de outra franquia");
  assert.equal(lista[0].apelidos, "sasuke");
  assert.ok(!("apelidos" in lista[2]));
  assert.equal(carimbaApelidos(lista, "naruto"), 0);
  assert.equal(carimbaApelidos(null, "naruto"), 0);
});

// ── 2. O texto de busca lê o campo ──────────────────────────────────────────

test("matchesCardQuery acha pelo campo apelidos; sem o campo, o nome em japonês não casa o romaji", () => {
  const sb = loadShared();
  const { matchesCardQuery } = sb.window.TCGShared;
  const comCampo = { id: "a", name: "うちはサスケ", set: "Naruto", apelidos: "sasuke", variants: ["Normal"] };
  const semCampo = { id: "b", name: "うちはサスケ", set: "Naruto", variants: ["Normal"] };
  assert.equal(matchesCardQuery(comCampo, "sasuke"), true);
  assert.equal(matchesCardQuery(comCampo, "SASUKE"), true);
  assert.equal(matchesCardQuery(comCampo, "uchiha"), false);
  // O nome em japonês continua casando por si; o romaji só vem do campo.
  assert.equal(matchesCardQuery(semCampo, "うちは"), true);
  assert.equal(matchesCardQuery(semCampo, "sasuke"), false, "o núcleo não tem mais a tabela");
  // Mais de um termo: apelido + o resto do texto.
  // (carta nova: a anterior já guarda o texto memoizado em _haystack)
  assert.equal(matchesCardQuery({ id: "c", name: "うちはサスケ", number: "5", set: "Kayou", apelidos: "sasuke" }, "sasuke kayou"), true);
});

// ── 3. Os escritores ────────────────────────────────────────────────────────

test("writeGameCatalog carimba o campo em cards.js e no chunk do set, pelo jogo do diretório, e tira de quem não casa mais", async () => {
  const dir = mkdtempSync(join(tmpdir(), "apelidos-jp-"));
  try {
    const cards = [
      { id: "t-1", name: "うちはサスケ", set: "Set A", setId: "seta", number: "1", language: "ja", variants: ["Normal"] },
      { id: "t-2", name: "Pikachu", set: "Set A", setId: "seta", number: "2", language: "en", variants: ["Normal"], apelidos: "sobra-de-nome-antigo" },
      { id: "t-3", name: "X", nameJp: "モンキー・D・ルフィ", set: "Set B", setId: "setb", number: "1", language: "ja", variants: ["Normal"] }
    ];
    await writeGameCatalog(pathToFileURL(dir + "/"), { cards, indexes: { sets: [], artists: [] }, pricing: {}, webDir: "data/naruto/" });
    const lido = (rel) => readFileSync(join(dir, rel), "utf8");
    const monolito = JSON.parse(lido("cards.js").replace(/^window\.TCG_CARDS = /, "").replace(/;\s*$/, ""));
    assert.equal(monolito[0].apelidos, "sasuke");
    assert.ok(!("apelidos" in monolito[1]), "o campo velho de carta que não casa tem de sair");
    assert.ok(!("apelidos" in monolito[2]), "Luffy no catálogo do Naruto: personagem de outra franquia");
    const chunkA = JSON.parse(lido("sets/seta.json"));
    assert.equal(chunkA[0].apelidos, "sasuke");
    assert.ok(!("apelidos" in chunkA[1]));
    assert.ok(!("apelidos" in JSON.parse(lido("sets/setb.json"))[0]));
    // O índice de busca do construtor de decks (chaves curtas) não leva o campo.
    assert.ok(!lido("search-index.json").includes("apelidos"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("o merge-catalogs (Pokémon) carimba as cartas dos dois caminhos: chunk existente e set só da fonte de preço", () => {
  const merge = lerFonte("scripts/merge-catalogs.mjs");
  assert.ok(merge.includes('import { carimbaApelido } from "../functions/_lib/apelidos-jp.js";'));
  // laço dos chunks que já existem: o carimbo marca o chunk como mudado pra regravar
  // (com o jogo: desde 2026-11-29 o Pokémon não ganha apelido e o carimbo tira o campo)
  assert.ok(merge.includes('if (carimbaApelido(card, "pokemon")) changed = true;'));
  // set criado do zero a partir da fonte de preço: carimba antes de gravar
  assert.ok(/carimbaApelido\(card, "pokemon"\); \/\/ set que só existe na fonte de preço[^\n]*\n\s*cards\.push\(card\); have\.add\(nc\.id\);/.test(merge));
});

test("a borda usa o mesmo módulo: o /api/collection acrescenta os apelidos (o contrato está em collection-api.test.mjs)", () => {
  const colecao = lerFonte("functions/api/collection.js");
  assert.ok(colecao.includes('import { apelidosDaCarta } from "../_lib/apelidos-jp.js";'));
  assert.ok(colecao.includes("apelidosDaCarta({ id: linha.id, name: linha.name }, game)"));
  // O módulo da borda não pode depender de Node (roda no Worker).
  assert.ok(!/^\s*import\s/m.test(lerFonte("functions/_lib/apelidos-jp.js")), "o módulo da borda ganhou um import");
});

// ── 4. O dado versionado ────────────────────────────────────────────────────

function arquivosDeCatalogo() {
  const dados = join(raiz, "data");
  const lista = [];
  const chunks = (dir, jogo) => {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return;
    for (const f of readdirSync(dir)) if (f.endsWith(".json")) lista.push({ f: join(dir, f), json: true, jogo });
  };
  for (const d of readdirSync(dados)) {
    const p = join(dados, d);
    if (!statSync(p).isDirectory()) continue;
    if (d === "sets") { for (const l of ["en", "ja", "pt", "zh-cn", "zh-tw"]) chunks(join(p, l), "pokemon"); continue; }
    if (existsSync(join(p, "cards.js"))) lista.push({ f: join(p, "cards.js"), json: false, jogo: d });
    chunks(join(p, "sets"), d);
  }
  return lista;
}

test("o dado versionado: o campo apelidos de TODA carta é o que a função calcula do nome (e só as que casam o têm)", () => {
  const arquivos = arquivosDeCatalogo();
  assert.ok(arquivos.length > 1500, "achou poucos arquivos de catálogo: " + arquivos.length);
  let cartas = 0, comCampo = 0;
  const achou = { sasuke: 0, luffy: 0, killua: 0 };
  const erros = [];
  const pokemonComCampo = [];
  for (const { f, json, jogo } of arquivos) {
    const texto = readFileSync(f, "utf8").replace(/\r\n/g, "\n");
    const lista = JSON.parse(json ? texto : texto.slice(texto.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
    for (const c of lista) {
      cartas++;
      const esperado = apelidosDaCarta(c, jogo);
      if (jogo === "pokemon" && c.apelidos && pokemonComCampo.length < 3) pokemonComCampo.push(c.id);
      if ((c.apelidos || "") !== esperado) {
        if (erros.length < 5) erros.push(`${f.replace(raiz, "")} ${c.id}: campo=${JSON.stringify(c.apelidos)} esperado=${JSON.stringify(esperado)}`);
        continue;
      }
      if (esperado) {
        comCampo++;
        for (const k of Object.keys(achou)) if (esperado.split(" ").includes(k)) achou[k]++;
      }
    }
  }
  assert.deepEqual(erros, [], "carta com o campo torto — rode a regeneração (o escritor do jogo recalcula, ou o merge-catalogs no Pokémon)");
  assert.ok(cartas > 400000, "varreu poucas cartas: " + cartas);
  // 3.042 em 2026-11-29 (eram 8.156 antes de cada bloco valer só na franquia dele).
  assert.ok(comCampo > 2500, "poucas cartas com apelidos: " + comCampo);
  assert.deepEqual(pokemonComCampo, [], "o Pokémon não é de nenhuma franquia da tabela");
  // Os três exemplos do plano existem no dado (Naruto, One Piece, Hunter×Hunter).
  assert.ok(achou.sasuke > 0 && achou.luffy > 0 && achou.killua > 0, JSON.stringify(achou));
});

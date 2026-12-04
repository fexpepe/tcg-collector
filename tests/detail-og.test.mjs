// Prévia e canonical do link de SET compartilhado (functions/detail.js).
//
// O link que a pessoa copia da barra (/detail?type=set&...) é a casca do app:
// sem conteúdo no HTML, ele aparecia como URL pelada no WhatsApp e é `noindex`.
// A Function da borda troca título/descrição/imagem pelos do set e aponta a
// canonical pra /games/<jogo>/<set>, a página estática indexável (até
// 2026-09-30 era /set/<slug>).
//
// O encanamento da borda (HTMLRewriter, env.ASSETS) não roda em node; o que dá
// pra testar — e o que tem regra de verdade — é a resolução do set no mapa que
// o build escreve e o texto que sai dali.
//
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { metaDoSet } from "../functions/detail.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

// [caminho, nome, imagem, nº de cartas, lançamento, total impresso] — o
// formato que o prerender-catalog.mjs escreve em data/set-pages/<jogo>.json,
// com o caminho dentro de /games/. O total impresso entrou em 2026-12-03; o
// cel30cc fica sem ele, como os mapas de antes.
const MAPA = {
  cel30: ["pokemon/30th-celebration", "30th Celebration", "https://sleevu.app/data/set-logos/en/cel30.webp", 154, "2026-09-16", 154],
  cel30cc: ["pokemon/30th-celebration-classic-collection", "30th Celebration Classic Collection", "", 30, ""],
  base1: ["pokemon/base-set", "Base Set", "https://exemplo/logo.png", 100, "1999-01-09", 102]
};

test("acha o set pelo setId e monta canonical, título e descrição", () => {
  const m = metaDoSet(MAPA, "cel30", "30th Celebration");
  assert.equal(m.canonical, "https://sleevu.app/games/pokemon/30th-celebration");
  // Em inglês, como a página do set (passo 3 da troca de público, 2026-12-04).
  assert.equal(m.titulo, "30th Celebration — Pokémon TCG card list | Sleevu");
  assert.match(m.desc, /154 cards/);
  assert.match(m.desc, /released on September 16, 2026/);
  assert.equal(m.imagem, "https://sleevu.app/data/set-logos/en/cel30.webp");
});

// "Lista completa" só quando o catálogo tem o total impresso (2026-12-03):
// com menos cartas, ou sem o total, a prévia diz quantas estão catalogadas.
test("a prévia só diz \"lista completa\" quando o set está completo", () => {
  assert.match(metaDoSet(MAPA, "cel30", "").desc, /^Complete list of all 154 cards in the 30th Celebration set of Pokémon TCG/);
  // "the Base Set set" não: o nome que já termina em "Set" não ganha outro.
  assert.match(metaDoSet(MAPA, "base1", "").desc, /^The 100 catalogued cards of the Base Set of Pokémon TCG/);
  assert.match(metaDoSet(MAPA, "cel30cc", "").desc, /^The 30 catalogued cards of the/, "sem o total impresso, nada de \"complete\"");
});

test("sem setId, acha pelo nome exato", () => {
  const m = metaDoSet(MAPA, "", "Base Set");
  assert.equal(m.canonical, "https://sleevu.app/games/pokemon/base-set");
  assert.match(m.desc, /January 9, 1999/);
});

// O setId manda: os dois sets de 30 anos têm nomes em que um é PREFIXO do
// outro, e o link do app carrega os dois campos.
test("setId vence o nome quando os dois vêm no link", () => {
  const m = metaDoSet(MAPA, "cel30cc", "30th Celebration");
  assert.equal(m.setNome, "30th Celebration Classic Collection");
  assert.match(m.desc, /30 catalogued cards/);
});

test("set sem lançamento não inventa data na descrição", () => {
  const m = metaDoSet(MAPA, "cel30cc", "");
  assert.doesNotMatch(m.desc, /released/);
  assert.equal(m.imagem, ""); // sem logo, a prévia fica com a imagem genérica
});

test("id e nome desconhecidos devolvem null (a casca genérica serve)", () => {
  assert.equal(metaDoSet(MAPA, "nao-existe", ""), null);
  assert.equal(metaDoSet(MAPA, "", "Set Que Não Existe"), null);
  assert.equal(metaDoSet(MAPA, "", ""), null);
});

// Chave de protótipo não pode virar "set encontrado" (o id vem da URL).
test("chave de protótipo não passa por set", () => {
  assert.equal(metaDoSet(MAPA, "constructor", ""), null);
  assert.equal(metaDoSet(MAPA, "__proto__", ""), null);
  assert.equal(metaDoSet(MAPA, "toString", ""), null);
});

// O mapa é gerado no build (não versionado). Quando ele existe no working dir,
// confere que o formato é o que a Function espera — pega mudança de formato no
// prerender que passaria despercebida até alguém colar um link.
test("mapa gerado (se existir) casa com o formato esperado", () => {
  const arquivo = join(RAIZ, "data", "set-pages", "pokemon.json");
  if (!existsSync(arquivo)) return; // sem build local: nada a conferir
  const mapa = JSON.parse(readFileSync(arquivo, "utf8"));
  const ids = Object.keys(mapa);
  assert.ok(ids.length > 0, "mapa vazio");
  for (const id of ids.slice(0, 20)) {
    const linha = mapa[id];
    assert.ok(Array.isArray(linha) && linha.length === 6, `linha fora do formato em ${id}`);
    assert.equal(typeof linha[0], "string");
    assert.equal(typeof linha[1], "string");
    assert.equal(typeof linha[3], "number");
    assert.equal(typeof linha[5], "number", "o total impresso (0 sem ele)");
  }
  const m = metaDoSet(mapa, ids[0], "");
  assert.ok(m && m.canonical.startsWith("https://sleevu.app/games/"), m && m.canonical);
});

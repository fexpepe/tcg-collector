// "Todas as cartas" responde a busca pela borda (2026-10-08).
//
// Tocar no campo de busca baixava o jogo INTEIRO (Pokémon: 1.506 pedidos e
// 5,4 MB, medido em produção, sem digitar nada) e a 1ª busca também. Agora o
// texto digitado vai pra /api/search completa (full=1), o filtro de set sem
// texto baixa só os chunks daquele set, e o catálogo inteiro só desce quando
// nada disso responde (raridade/preço sem texto nem set, borda fora, busca com
// mais de 10 mil cartas). Conferido contra produção trocando só o cards.js:
// boot 3 pedidos de dado (antes 71), foco na busca 0 (antes 296), "pikachu"
// 1 pedido à borda e 1.008 resultados (antes 468 pedidos de chunk).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const cards = readFileSync(join(raiz, "src/cards.js"), "utf8");

// O acabamento (Normal/Foil/Prism…, 2026-11-24) é como a raridade: só existe
// na carta, então focar nele também adianta o catálogo.
test("focar a busca não baixa o catálogo: só raridade, acabamento e preço adiantam", () => {
  assert.ok(cards.includes("[elements.rarityFilter, elements.finishFilter, elements.priceMin, elements.priceMax].forEach((element) => {"));
  assert.ok(!/\[elements\.search, elements\.setFilter/.test(cards), "o foco da busca voltou a disparar o catálogo inteiro");
});

test("a busca digitada vai pela borda completa e o set sem texto só pelos chunks dele", () => {
  assert.ok(cards.includes("shared.searchApiFull(game, q)"));
  assert.ok(cards.includes("shared.fetchSetChunks(doSet)"));
  assert.ok(!cards.includes("shared.searchApi(game, q, 60)"), "voltou a ponte de 60 cartas");
});

test("as mais vistas e o ?card= vêm pela borda, não pelos chunks dos sets", () => {
  assert.ok(!cards.includes("loadCatalogForCardIds("), "o intro voltou a baixar os chunks inteiros dos sets das mais vistas");
  assert.ok(cards.includes("shared.loadOwnedFast({ [game]: top.map((row) => row.card_id) })"));
  assert.ok(cards.includes("shared.loadOwnedFast({ [game]: [id] })"));
});

// A carta que vem da borda não traz o nameEn das japonesas: refiltrar o
// resultado pelo texto no cliente derrubava as que a borda achou pelo nome em
// inglês (12 de 400 em "charizard", a MリザードンEX entre elas).
test("o resultado da borda não é refiltrado pelo texto no cliente", () => {
  assert.ok(cards.includes("parcial = { chave, cards: achadas, daBorda: q.length >= 2, ajuste };"));
  assert.ok(cards.includes("const textoJaCasado = !catalogPronto && parcialValida() && parcial.daBorda;"));
  assert.ok(cards.includes("if (!textoJaCasado && !shared.matchesCardQuery(card, elements.search.value)) return false;"));
});

// Uma letra só (2026-11-10). A borda só responde com 2+ letras, e a letra
// sozinha caía no precisaDoCatalogo(): digitar "p" e parar 200 ms baixava o
// jogo inteiro. Conferido contra produção trocando só o cards.js: "p" passou
// de dezenas de pedidos de chunk (e subindo) pra zero; "pikachu" segue em 1
// pedido à borda. Com o catálogo em memória a letra continua filtrando.
test("uma letra só não conta como busca enquanto o catálogo não está em memória", () => {
  assert.ok(cards.includes('return (q.length >= 2 || catalogPronto) ? q : "";'));
  assert.ok(cards.includes("return !!(textoDaBusca() || elements.setFilter.value || elements.rarityFilter.value"));
  assert.ok(!/return !!\(elements\.search\.value\.trim\(\) \|\|/.test(cards), "o texto cru voltou a decidir se há busca");
});

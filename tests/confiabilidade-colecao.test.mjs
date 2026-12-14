import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";

const PERFIL = "tcg-collector-profile-v1", SESSAO = "tcg-supabase-session-v1";
const GRADUADAS = "tcg-collector-collection-graded-v1";
function modulo(sb, nome) {
  vm.runInContext(readFileSync(new URL("../src/" + nome + ".js", import.meta.url), "utf8"), sb);
}
function perfil(isPublic) {
  return loadShared("", { publicacao: true, localStorage: makeLocalStorage({
    [SESSAO]: JSON.stringify({ access_token: "teste", ts: Date.now(), user: { id: "u" } }),
    [PERFIL]: JSON.stringify({ handle: "teste", isPublic })
  }) });
}

for (const isPublic of [true, false]) {
  test("perfil: repete após 503, deduplica só após sucesso (público=" + isPublic + ")", async () => {
    const sb = perfil(isPublic);
    const envios = [];
    sb.fetch = async (_, req) => {
      envios.push(req.method);
      return new Response(null, { status: envios.length === 1 ? 503 : 204 });
    };
    for (let i = 0; i < 3; i++) await sb.TCGShared.publishProfile([], {}, null, true);
    const metodo = isPublic ? "POST" : "DELETE";
    assert.deepEqual(envios, [metodo, metodo]);
  });
}

test("a fila de publicação respeita a alteração mais recente e a troca de conta", async () => {
  const sb = perfil(true);
  const envios = [];
  const primeira = Promise.withResolvers();
  sb.fetch = async (_, req) => {
    envios.push(JSON.parse(req.body).display_name);
    if (envios.length === 1) await primeira.promise;
    return new Response(null, { status: 204 });
  };
  const publica = () => sb.TCGShared.publishProfile([], {}, null, true);
  const a = publica();
  await new Promise((ok) => setImmediate(ok));
  sb.localStorage.setItem(PERFIL, JSON.stringify({ handle: "teste", isPublic: true, displayName: "novo" }));
  const b = publica();
  await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(envios, [null]);
  primeira.resolve();
  await Promise.all([a, b]);
  assert.deepEqual(envios, [null, "novo"]);
  const c = publica();
  sb.localStorage.setItem(SESSAO, JSON.stringify({ access_token: "outro", ts: Date.now(), user: { id: "outra" } }));
  await c;
  assert.equal(envios.length, 2);
  await publica();
  assert.equal(envios.length, 3);
});

test("graduadas: 100 IDs em um jogo, um único POST e cobertura por ID mesmo sem preço", async () => {
  const sb = loadShared("window.api = fetchCollectionApi;");
  modulo(sb, "graded-ui");
  const graded = sb.TCGGradedUI.createGradedStore();
  for (let i = 0; i < 100; i++) graded.add("gzc-" + i, "Normal", "psa", "10", "godzilla");
  graded.add("gzc-1", "Foil", "psa", "9", "godzilla");
  const pedido = sb.TCGShared.collectionLoadIds({});
  assert.equal(Object.values(pedido).flat().length, 100);
  assert.equal(pedido.godzilla.length, 100);
  const envios = [];
  sb.fetch = async (_, req) => {
    envios.push(JSON.parse(req.body));
    return Response.json({ c: { godzilla: pedido.godzilla.map((id) => ({ id })) } });
  };
  assert.equal((await sb.api(pedido)).parcial, false);
  assert.equal(envios.length, 1);
  assert.deepEqual(Object.keys(envios[0]), ["godzilla"]);
  sb.fetch = async () => Response.json({ c: { godzilla: [{ id: "a" }, { id: "a" }] } });
  assert.equal((await sb.api({ godzilla: ["a", "b"] })).parcial, true);
  assert.equal((await sb.api({ pokemon: ["a"] })).parcial, true);
});

test("backup antigo: aprende o jogo só quando confirmado e mantém a ambiguidade", () => {
  const items = { a: { cardId: "x", cert: "42" }, b: { cardId: "y" } };
  const sb = loadShared("window.faltam = faltamCartas;", { localStorage: makeLocalStorage({
    [GRADUADAS]: JSON.stringify({ items, order: ["a", "b"] })
  }) });
  modulo(sb, "graded-ui");
  const graded = sb.TCGGradedUI.createGradedStore();
  const cards = [{ id: "x", game: "magic" }, { id: "y", game: "pokemon" }, { id: "y", game: "lorcana" }];
  const pedido = sb.TCGShared.collectionLoadIds({});
  assert.equal(sb.faltam(pedido, cards), false);
  const obrigatorio = sb.TCGShared.collectionLoadIds({}, { godzilla: ["x"] });
  assert.equal(sb.faltam(obrigatorio, cards), true, "a consulta ampla não encobre falta no jogo conhecido");
  const bolso = { pokemon: ["y"], lorcana: ["y"] };
  for (const g of Object.keys(bolso)) sb.TCGShared.marcaBuscaSemJogo(bolso, g, "y");
  assert.equal(sb.faltam(bolso, cards.slice(2)), false);
  assert.equal(sb.faltam(bolso, []), true);
  assert.equal(sb.faltam(pedido, cards.slice(1)), true);
  graded.confirmaJogos(cards);
  graded.setGrade("a", "9");
  assert.equal(graded.list()[0].cert, "42");
  const proximo = sb.TCGShared.collectionLoadIds({});
  assert.deepEqual([...proximo.magic], ["x", "y"]);
  assert.deepEqual([...proximo.lorcana], ["y"]);
});

test("cálculo agrupado preserva cópias, duplicatas, condições e valor das graduadas", () => {
  const colecao = { a: { Normal: { NM: 2, SP: 1 }, Foil: { NM: 1 } }, b: { Normal: { NM: 3 } } };
  const sb = loadShared("", { localStorage: makeLocalStorage({
    "tcg-collector-pokemon-collection-v3": JSON.stringify(colecao),
    "tcg-collector-pokemon-prices-v1": JSON.stringify({ a: { Normal: { prices: { NM: 10, SP: 6 } }, Foil: { prices: { NM: 12 } } } }),
    [GRADUADAS]: JSON.stringify({ items: { s: { cardId: "x", game: "lorcana", value: 99 } } })
  }) });
  modulo(sb, "colecao-guardada");
  const sh = sb.TCGShared, owned = sh.createCollectionStore(), prices = sh.createPriceStore();
  const a = { id: "a", variants: ["Normal", "Foil"], game: "pokemon" };
  const cards = [a, a, { id: "b", game: "lorcana" }];
  const jogo = () => "pokemon";
  const valores = sb.TCGGuardada.valoresPorJogo(cards, owned, prices, jogo);
  for (const { g, raw, graded, priced, copies } of valores) {
    const antes = sh.collectionValueLines(cards, owned, prices, { gameFilter: g });
    assert.deepEqual([raw, graded, priced, copies], [antes.total, sh.gradedTotalValue(jogo, g), antes.pricedCopies, antes.totalCopies]);
  }
  assert.equal(valores.find((v) => v.g === "lorcana").graded, 99);
});

test("Ctrl+K: um agregado em ordem de jogo e alternativa por jogo quando falta", async () => {
  for (const completo of [true, false]) {
    const sb = loadShared("window.indice = loadCmdkIndex;");
    sb.SLEEVU = { manifest: true };
    const nomes = (game) => ({ sets: [game], species: [], artists: [] });
    const jogos = [...sb.TCGShared.GAME_SLUGS];
    const todos = Object.fromEntries(jogos.map((g) => [g, nomes(g)]));
    if (!completo) delete todos.godzilla;
    const urls = [];
    sb.fetch = async (url) => {
      urls.push(url);
      return Response.json(url.includes("-all.") ? todos : nomes("godzilla"));
    };
    const idx = await sb.indice();
    assert.deepEqual(Array.from(idx.sets, (x) => x.name), jogos);
    assert.equal(urls.length, completo ? 1 : 2);
    if (!completo) assert.match(urls[1], /godzilla/);
  }
});

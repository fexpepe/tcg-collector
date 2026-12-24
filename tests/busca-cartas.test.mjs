// As cartas no resultado da busca (src/busca-cartas.js, 2026-12-24): vêm na
// frente, na ordem certa, com uma ida à borda por palavra, e sem a borda a
// lista antiga volta.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadShared } from "./lib/shared-sandbox.mjs";

const FONTE = readFileSync(new URL("../src/busca-cartas.js", import.meta.url), "utf8");
const carta = (id, name, extra) => ({ id, name, number: "1", set: "Set", setId: "s", game: "pokemon", language: "en", setReleaseDate: "2020-01-01", _x: 1, ...extra });

// Módulo de verdade sobre o shared.js de verdade; só a borda é de mentira.
function monta({ borda, porCodigo = [], lingua = "pt" } = {}) {
  const sb = loadShared("");
  const pedidos = [], fila = [];
  const S = { ...sb.TCGShared, t: (k, v) => (v ? `${k}:${v.n ?? v.q}` : k), getLanguage: () => lingua, getLocale: () => "pt-BR",
    searchApiFull: async (game, q, exata, limite) => { pedidos.push({ game, q, limite }); return borda(q, game); },
    cmdkCardsByCode: async () => porCodigo };
  const ctx = { window: { TCGShared: S }, setTimeout: (f) => { fila.push(f); return fila.length; }, clearTimeout: (n) => { if (n) fila[n - 1] = null; }, console };
  vm.runInNewContext(FONTE, ctx);
  const m = ctx.window.TCGBuscaCartas;
  let prontos = 0;
  const lista = (q, { game = "", indice = [], jogos = ["pokemon", "magic", "onepiece"] } = {}) => m.monta({
    q, game, indice, pronto: () => { prontos += 1; },
    atalhos: jogos.map((g) => ({ explore: true, game: g, name: `atalho ${g}`, url: g }))
  });
  const passa = async () => { while (fila.length) { const f = fila.shift(); if (f) await f(); } };
  const nomes = (l) => Array.from(l, (x) => x.name);
  return { m, S, pedidos, passa, lista, nomes, prontos: () => prontos,
    busca: async (q, o) => { lista(q, o); await passa(); return lista(q, o); } };
}
const resposta = (cards, extra) => () => ({ cards, total: cards.length, ...extra });

test("as cartas vêm antes dos sets, e o set de nome igual vem antes delas", async () => {
  const p = monta({ borda: resposta([carta("a", "Jungle Pocket")], { total: 30 }) });
  const indice = [{ tipo: "set", name: "Jungle", group: "nav.sets" }, { tipo: "set", name: "Jungle Deck", group: "nav.sets" }];
  const l = await p.busca("jungle", { indice });
  assert.deepEqual(p.nomes(l), ["Jungle", "Jungle Pocket", "cmdk.all:30", "Jungle Deck"]);
  assert.match(l[1].url, /card=a/, "a linha abre a carta, não o set");
  assert.match(l[1].url, /game=pokemon/);
});

test("casou só pelo ilustrador ou por número solto: a linha do índice responde primeiro", async () => {
  const p = monta({ borda: resposta([carta("a", "Kommo-o", { artist: "Arita" })]) });
  const indice = [{ tipo: "artist", name: "Mitsuhiro Arita", group: "nav.artists" }];
  assert.deepEqual(p.nomes(await p.busca("arita", { indice })), ["Mitsuhiro Arita", "Kommo-o"]);
  const set = [{ tipo: "set", name: "Scarlet & Violet 151", group: "nav.sets" }];
  assert.equal((await p.busca("151", { indice: set }))[0].name, "Scarlet & Violet 151");
});

test("ordem: nome e número antes do set, lançada antes da futura, idioma lido antes dos outros", async () => {
  const p = monta({ borda: resposta([
    carta("arezu", "Arezu", { number: "058", set: "Pikachu & Clefairy", language: "zh-cn", _x: 2 }),
    carta("base1-58", "Pikachu", { number: "58", _x: 2 })
  ]) });
  assert.equal((await p.busca("pikachu 58"))[0].name, "Pikachu");
  const { ordena } = p.m._regras;
  const ids = (l) => Array.from(l, (c) => c.id);
  const igual = () => 3;
  const futura = carta("futura", "A", { setReleaseDate: "2027-01-29" }), zh = carta("zh", "A", { language: "zh-cn" }), pt = carta("pt", "A", { language: "pt" }), en = carta("en", "A");
  assert.deepEqual(ids(ordena([futura, zh, pt, en], igual, "pt", "2026-12-24")), ["pt", "en", "zh", "futura"]);
  assert.deepEqual(ids(ordena([pt, en], igual, "es", "2026-12-24")), ["en", "pt"]);
  // Ilustrador: só as japonesas ganhavam nota, e tomavam a frente.
  const ja = carta("ja", "ピカチュウ", { language: "ja" });
  assert.deepEqual(ids(ordena([ja, en], (c) => (c.id === "ja" ? 6 : 0), "pt", "2026-12-24")), ["en", "ja"]);
});

test("atalho por jogo só pra jogo que apareceu, e nenhum quando a lista já mostra tudo", async () => {
  const muitas = [carta("a", "Zed"), carta("b", "Zed", { game: "magic" })];
  const p = monta({ borda: (q) => ({ cards: muitas, total: q === "zed" ? 90 : 2 }) });
  assert.deepEqual(p.nomes(await p.busca("zed")).slice(2), ["cmdk.all:90", "atalho pokemon", "atalho magic"]);
  assert.equal((await p.busca("zedd")).length, 2);
  const um = await p.busca("zed", { game: "pokemon", jogos: ["pokemon"] });
  assert.equal(um[um.length - 1].url, "cards?game=pokemon&q=zed");
  assert.equal(p.pedidos.at(-1).game, "pokemon", "o chip de jogo vale na borda");
});

test("uma ida à borda por palavra, nenhuma pra meio nome, e resposta repetida sai da memória", async () => {
  const p = monta({ borda: resposta([carta("a", "Pikachu")]) });
  for (const q of ["p", "pi", "pik", "pika", "pikachu"]) p.lista(q);
  p.lista("pikachu"); // redesenho no meio da espera
  await p.passa();
  assert.deepEqual(p.pedidos.map((x) => x.q), ["pikachu"]);
  assert.ok(p.pedidos[0].limite <= 60, "sem limite a borda manda até 10 mil cartas");
  p.lista("pikachu"); await p.passa();
  assert.equal(p.pedidos.length, 1);
  const { vaiNaBorda } = p.m._regras;
  assert.deepEqual(["pi", "ex", "ミュ", "25", "mew"].map(vaiNaBorda), [false, false, true, true, true]);
});

test("enquanto espera, avisa que está carregando e mantém as cartas que ainda servem", async () => {
  const p = monta({ borda: resposta([carta("a", "Luffy"), carta("b", "Zoro & Luf")]) });
  const vazia = p.lista("luf");
  assert.ok(vazia.carregando);
  assert.match(vazia.antes, /cmdk-espera/);
  await p.passa();
  assert.equal(p.prontos(), 1);
  assert.ok(!p.lista("luf").carregando);
  const seguinte = p.lista("luffy");
  assert.ok(seguinte.carregando);
  assert.deepEqual(p.nomes(seguinte), ["Luffy"]);
});

test("borda fora: volta a lista de antes, sem dizer que não existe, e tenta de novo depois", async () => {
  let fora = true;
  const p = monta({ borda: () => (fora ? null : { cards: [carta("a", "Mewtwo")], total: 1 }) });
  let durante;
  p.m.monta({ q: "mewtwo", game: "", indice: [], atalhos: [{ name: "atalho" }], pronto: () => { durante = p.lista("mewtwo"); } });
  await p.passa();
  assert.deepEqual(p.nomes(durante), ["atalho pokemon", "atalho magic", "atalho onepiece"]);
  assert.equal(durante.antes, undefined);
  fora = false;
  assert.deepEqual(p.nomes(await p.busca("mewtwo")), ["Mewtwo"]);
});

test("nada encontrado e palavra corrigida: a tela diz", async () => {
  const p = monta({ borda: (q) => (q === "zzqqxx" ? { cards: [], total: 0 } : { cards: [carta("a", "Charizard")], total: 1, ajuste: "charizard" }) });
  const nada = await p.busca("zzqqxx");
  assert.equal(nada.length, 0);
  assert.match(nada.antes, /cmdk\.none:zzqqxx/);
  assert.match((await p.busca("charzard")).antes, /explore\.ajuste:charzard/);
});

test("código de set + número que a borda não conhece cai no índice dos sets", async () => {
  const p = monta({ borda: resposta([]), porCodigo: [{ card: carta("sv03.5-198", "Venusaur ex"), game: "pokemon" }] });
  assert.deepEqual(p.nomes(await p.busca("sv03.5 198")), ["Venusaur ex"]);
  // Nome com espaço não é código: não baixa o índice de 50 jogos à toa.
  const { CODIGO } = p.m._regras;
  assert.deepEqual(["op05-119", "sv03.5 198", "1 216", "sol ring", "charizard ex"].map((q) => CODIGO.test(q)), [true, true, true, false, false]);
});

// Rotas da árvore /games e os 301 dos endereços antigos (2026-09-30). O
// encanamento da borda (HTMLRewriter, env.ASSETS, caches) não roda em node; o
// que tem regra de verdade é exportado e testado aqui:
//   - o que cada endereço é (tela do jogo, tela do set, carta, 301, 404);
//   - o destino de /sets?game=, /set/<slug> e /card/<slug>;
//   - o título, a descrição e o índice da tela do jogo e da tela do set;
//   - o build que a borda lê da casca carimbada pelo deploy.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideRota, listaDeSets, metaDoJogo, buildDaCasca, cartaQueMudouDeSet, onRequestGet } from "../functions/games/[[path]].js";
import { agrupaPorSet, paginasDoJogo } from "../scripts/lib/paginas-de-set.mjs";
import { cartasQueMudaramDeSet, destinosDasMovidas } from "../scripts/lib/cartas-movidas.mjs";
import { pecasDoSet } from "../functions/_lib/pagina-set.js";
import { cabecaDaRota, atributosDoTitulo } from "../functions/_lib/decora-app.js";
import { slugsDasCartas } from "../functions/_lib/slug-carta.js";
import { destinoDoSets } from "../functions/sets.js";
import { destinoDoSetAntigo } from "../functions/set/[slug].js";
import { destinoDaCartaAntiga, arquivoDaCartaAntiga } from "../functions/card/[slug].js";
import { setRenomeado, fatiaDoLegado } from "../functions/_lib/borda.js";
import { jogoDaUrl } from "../functions/_lib/jogos.js";

const rota = (caminho, pathname) => decideRota(caminho, pathname || `/games/${[].concat(caminho).join("/")}`);

test("/games é estática; /games/<jogo> é a tela do jogo; /games/<jogo>/<set> é a tela do set", () => {
  assert.deepEqual(rota([], "/games"), { tipo: "estatica" });
  assert.deepEqual(rota(undefined, "/games/"), { tipo: "estatica" });
  const jogo = rota(["star-wars-unlimited"]);
  assert.equal(jogo.tipo, "jogo");
  assert.equal(jogo.jogo.game, "swu");
  const set = rota(["pokemon", "base-set"]);
  assert.equal(set.tipo, "set");
  assert.equal(set.set, "base-set");
  assert.equal(set.jogo.game, "pokemon");
  // A variante -en também chega como "set": quem decide entre a página
  // estática em inglês e a tela do app é o mapa do jogo (um set cujo nome
  // termine em "-en" não pode virar a variante de outro).
  assert.equal(rota(["pokemon", "base-set-en"]).tipo, "set");
});

test("carta e link de compartilhar", () => {
  const c = rota(["pokemon", "base-set", "charizard-4-102"]);
  assert.equal(c.tipo, "carta");
  assert.equal(c.set, "base-set");
  assert.equal(c.carta, "charizard-4-102");
  const id = rota(["naruto-card-game-2002", "_id", "nrt-S-001"]);
  assert.equal(id.tipo, "id");
  assert.equal(id.id, "nrt-S-001"); // o id fica como é (tem maiúscula)
});

test("apelido, maiúscula, barra no fim e .html viram 301 pro endereço oficial", () => {
  assert.deepEqual(rota(["swu"]), { tipo: "redirect", destino: "/games/star-wars-unlimited" });
  assert.deepEqual(rota(["nrt-dc", "algum-set"]), { tipo: "redirect", destino: "/games/naruto-data-carddass/algum-set" });
  assert.deepEqual(rota(["Pokemon", "Base-Set"]), { tipo: "redirect", destino: "/games/pokemon/base-set" });
  assert.deepEqual(rota(["pokemon"], "/games/pokemon/"), { tipo: "redirect", destino: "/games/pokemon" });
  assert.deepEqual(rota(["pokemon", "base-set.html"]), { tipo: "redirect", destino: "/games/pokemon/base-set" });
});

// SEO-011 (2026-12-04): /games/naruto?line=nrt-dc ia pra
// /games/naruto-card-game-2002?line=nrt-dc, e a tela apaga o ?line= no
// /games/<jogo>: a linha se perdia. Agora é um salto só, pro endereço da linha.
test("?line= na tela do jogo: a linha conhecida vai direto pro endereço dela, num salto", () => {
  const r = (caminho, pathname, busca) => decideRota(caminho, pathname || `/games/${[].concat(caminho).join("/")}`, busca);
  assert.deepEqual(r(["naruto"], null, "?line=nrt-dc"), { tipo: "redirect", destino: "/games/naruto-data-carddass", busca: "" });
  // O apelido da linha, a linha que virou jogo e o ?game= que a tela apagaria.
  assert.deepEqual(r(["naruto"], null, "?line=nrt-nf&utm_source=x"), { tipo: "redirect", destino: "/games/naruto-data-carddass", busca: "?utm_source=x" });
  assert.deepEqual(r(["onepiece"], null, "?game=onepiece&line=op-mb"), { tipo: "redirect", destino: "/games/miracle-battle-carddass", busca: "" });
  // Do endereço oficial do jogo principal, e de uma linha pra outra do mesmo jogo.
  assert.deepEqual(r(["naruto-card-game-2002"], null, "?line=nrt-ccg"), { tipo: "redirect", destino: "/games/naruto-ccg", busca: "" });
  assert.deepEqual(r(["naruto-data-carddass"], null, "?line=nrt-scg"), { tipo: "redirect", destino: "/games/naruto-shippuden-card-game", busca: "" });
  // Barra no fim, maiúscula: ainda um salto só.
  assert.deepEqual(r(["naruto"], "/games/naruto/", "?line=nrt-dc"), { tipo: "redirect", destino: "/games/naruto-data-carddass", busca: "" });
  assert.deepEqual(r(["Naruto"], null, "?line=nrt-dc"), { tipo: "redirect", destino: "/games/naruto-data-carddass", busca: "" });
  assert.deepEqual(r(["swu"], "/games/swu/"), { tipo: "redirect", destino: "/games/star-wars-unlimited" });
  // Já está na linha: a página, como sempre (a tela tira o ?line= da barra).
  assert.equal(r(["naruto-data-carddass"], null, "?line=nrt-dc").tipo, "jogo");
  // Linha que o registro não conhece, ou de outro jogo: o caminho de sempre.
  assert.deepEqual(r(["naruto"], null, "?line=xyz"), { tipo: "redirect", destino: "/games/naruto-card-game-2002" });
  assert.equal(r(["pokemon"], null, "?line=nrt-dc").tipo, "jogo");
  assert.equal(r(["naruto-card-game-2002"], null, "?line=").tipo, "jogo");
  // Abaixo do jogo (set, carta) o ?line= não pesa.
  assert.deepEqual(r(["naruto", "algum-set"], null, "?line=nrt-dc"), { tipo: "redirect", destino: "/games/naruto-card-game-2002/algum-set" });
});

test("o resto é 404, inclusive a casca da carta", () => {
  for (const c of [["nao-existe"], ["card-template"], ["card-template.html"], ["pokemon", "a", "b", "c"], ["pokemon", "set com espaço"], ["pokemon", "_id", "id/../x"], ["constructor"], ["__proto__"]]) {
    assert.equal(rota(c).tipo, "404", JSON.stringify(c));
  }
});

test("/sets?game= vai pro endereço do jogo, com a linha e o resto da query", () => {
  assert.equal(destinoDoSets("https://sleevu.app/sets?game=swu"), "/games/star-wars-unlimited");
  assert.equal(destinoDoSets("https://sleevu.app/sets?game=onepiece&line=opcd"), "/games/one-piece-carddass");
  assert.equal(destinoDoSets("https://sleevu.app/sets?game=naruto&line=nrt-nf"), "/games/naruto-data-carddass");
  assert.equal(destinoDoSets("https://sleevu.app/sets?game=pokemon&serie=sv"), "/games/pokemon?serie=sv");
  // Sem jogo, jogo que não existe ou "hub": a tela segue em /sets (sessão).
  assert.equal(destinoDoSets("https://sleevu.app/sets"), null);
  assert.equal(destinoDoSets("https://sleevu.app/sets?game=hub"), null);
  assert.equal(destinoDoSets("https://sleevu.app/sets?game=constructor"), null);
});

test("/set/<slug> antigo acha o endereço novo, inclusive a variante em inglês", () => {
  const mapa = { "base-set": "pokemon/base-set", "unleashed-2": "riftbound/unleashed" };
  assert.equal(destinoDoSetAntigo(mapa, "base-set"), "/games/pokemon/base-set");
  // A variante em inglês vai direto pra raiz, que é a página em inglês desde
  // o passo 3 (2026-12-04): um 301 só.
  assert.equal(destinoDoSetAntigo(mapa, "base-set-en"), "/games/pokemon/base-set");
  assert.equal(destinoDoSetAntigo(mapa, "unleashed-2"), "/games/riftbound/unleashed");
  assert.equal(destinoDoSetAntigo(mapa, "BASE-SET.html"), "/games/pokemon/base-set");
  assert.equal(destinoDoSetAntigo(mapa, "nao-existe"), null);
  assert.equal(destinoDoSetAntigo(mapa, "constructor"), null);
  assert.equal(destinoDoSetAntigo(null, "base-set"), null);
});

// Os Starter Decks do One Piece mudaram de nome no TCGCSV em 30/09/2026 ("ST-11
// Starter Deck 11: Uta") e o /set/ antigo deles dava 404 (68 endereços do
// sitemap de julho, com as -en): o mapa sai do nome de hoje.
test("/set/<slug> antigo de set renomeado: prefixo novo e os que mudaram no meio", () => {
  const mapa = {
    "st-11-starter-deck-11-uta": "one-piece-card-game/st-11-starter-deck-11-uta",
    "st-21-starter-deck-21-ex-gear-5": "one-piece-card-game/st-21-starter-deck-21-ex-gear-5",
    "st-01-starter-deck-1-straw-hat-crew": "one-piece-card-game/st-01-starter-deck-1-straw-hat-crew",
    "st-01-starter-deck-1-straw-hat-crew-super-pre-release-edition": "one-piece-card-game/st-01-starter-deck-1-straw-hat-crew-super-pre-release-edition"
  };
  assert.equal(destinoDoSetAntigo(mapa, "starter-deck-11-uta"), "/games/one-piece-card-game/st-11-starter-deck-11-uta");
  assert.equal(destinoDoSetAntigo(mapa, "starter-deck-11-uta-en"), "/games/one-piece-card-game/st-11-starter-deck-11-uta");
  assert.equal(destinoDoSetAntigo(mapa, "starter-deck-ex-gear-5"), "/games/one-piece-card-game/st-21-starter-deck-21-ex-gear-5");
  assert.equal(destinoDoSetAntigo(mapa, "starter-deck-1-straw-hat-crew"), "/games/one-piece-card-game/st-01-starter-deck-1-straw-hat-crew");
  assert.equal(destinoDoSetAntigo(mapa, "super-pre-release-starter-deck-1-straw-hat-crew-en"),
    "/games/one-piece-card-game/st-01-starter-deck-1-straw-hat-crew-super-pre-release-edition");
  assert.equal(destinoDoSetAntigo(mapa, "starter-deck-99-ninguem"), null);
});

test("set renomeado: o endereço antigo é o fim do novo, com um candidato só", () => {
  const chaves = ["st-11-starter-deck-11-uta", "black-star-promos", "xy-black-star-promos", "base-set"];
  assert.equal(setRenomeado(chaves, "starter-deck-11-uta"), "st-11-starter-deck-11-uta");
  // Dois candidatos: não chuta.
  assert.equal(setRenomeado(chaves, "star-promos"), null);
  // Pedaço curto ou sem hífen não casa com nada.
  assert.equal(setRenomeado(chaves, "promos"), null);
  assert.equal(setRenomeado(chaves, "set"), null);
  // A própria chave não é renomeação dela mesma (quem chama já olhou o mapa).
  assert.equal(setRenomeado(chaves, "base-set"), null);
  assert.equal(setRenomeado(null, "starter-deck-11-uta"), null);
});

// O link que o "compartilhar" do app gera passa por /games/<jogo>/_id/<id> com
// o nome do set na query. Se o parâmetro cair num Disallow do robots.txt (o
// ?set= do filtro do Explorar cairia), o robô do X não lê a página e o link
// sai sem prévia; o Google também não segue o 301 até a carta.
test("o link de compartilhar do app não cai num Disallow do robots.txt", () => {
  const ler = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const m = /\/_id\/\$\{[^}]+\}\?([A-Za-z_]+)=/.exec(ler("src/shared.js"));
  assert.ok(m, "o link de compartilhar some do shared.js? ajuste este teste");
  const exemplo = `/games/pokemon/_id/base1-4?${m[1]}=Base%20Set`;
  const barrados = ler("robots.txt").split("\n").map((l) => /^Disallow:\s*(\S+)/i.exec(l)).filter(Boolean).map((d) => d[1]);
  assert.ok(barrados.includes("/*?set="), "a regra que motivou o teste segue no robots.txt");
  // Sintaxe do robots: * é qualquer coisa, $ no fim ancora; o resto é literal.
  const paraRegex = (regra) => {
    const ancora = regra.endsWith("$");
    const corpo = (ancora ? regra.slice(0, -1) : regra).split("*")
      .map((p) => p.replace(/[.?+^$()[\]{}|\\]/g, (c) => `\\${c}`)).join(".*");
    return new RegExp(`^${corpo}${ancora ? "$" : ""}`);
  };
  for (const regra of barrados) assert.doesNotMatch(exemplo, paraRegex(regra), `barrado por "Disallow: ${regra}"`);
  // Contraprova: o ?set= antigo cairia.
  assert.match("/games/pokemon/_id/base1-4?set=Base", paraRegex("/*?set="));
});

test("/card/<slug> antigo acha a página nova da carta", () => {
  const mapa = { "charizard-4": "pokemon/base-set/charizard-4-102" };
  assert.equal(destinoDaCartaAntiga(mapa, "charizard-4"), "/games/pokemon/base-set/charizard-4-102");
  assert.equal(destinoDaCartaAntiga(mapa, "Charizard-4.html"), "/games/pokemon/base-set/charizard-4-102");
  assert.equal(destinoDaCartaAntiga(mapa, "toString"), null);
  assert.equal(destinoDaCartaAntiga(mapa, "sumiu-1"), null);
});

// O mapa das cartas antigas é fatiado pela 1ª letra: o prerender escreve e a
// borda lê com a mesma régua (fatiaDoLegado), senão o 301 procura no arquivo
// errado e dá 404 sem erro nenhum.
test("/card/<slug> antigo: a borda lê a fatia que o prerender escreveu", () => {
  assert.equal(arquivoDaCartaAntiga("charizard-4"), `/data/game-pages/legado-cartas/${fatiaDoLegado("charizard-4")}.json`);
  assert.equal(arquivoDaCartaAntiga("Charizard-4.html"), "/data/game-pages/legado-cartas/c.json");
  assert.equal(arquivoDaCartaAntiga("151-pikachu"), "/data/game-pages/legado-cartas/1.json");
  assert.equal(arquivoDaCartaAntiga("../x"), null);
  assert.equal(arquivoDaCartaAntiga(""), null);
  const prerender = readFileSync(new URL("../scripts/prerender-catalog.mjs", import.meta.url), "utf8");
  assert.match(prerender, /fatiaDoLegado\(slug\)/, "o prerender fatia o mapa com a mesma régua");
  assert.match(prerender, /"legado-cartas", `\$\{f\}\.json`/, "e grava cada fatia em legado-cartas/<letra>.json");
});

// Carta que mudou de SET (2026-11-02): a PR #224 trocou 39 cartas do Data
// Carddass entre o 第1弾 e o 第2弾 (mesmo id), e o endereço antigo dava 404 — o
// cartaParecida só procura no set do endereço. O caminho inteiro: o registro
// sai da comparação dos dois catálogos, o prerender resolve no mapa do jogo e
// a borda responde 301 lendo SÓ o mapa.
const DC1 = "Data Carddass — ナルティメットカードバトル 第１弾";
const DC2 = "Data Carddass — ナルティメットカードバトル 第２弾";
const dc = (id, name, number, set, setId) => ({ id, name, number, set, setId, language: "ja" });
const DC_ANTES = [
  dc("nrt-dc-dn-001", "Naruto Uzumaki", "DN-001", DC1, "nrt-dc-s01"),
  dc("nrt-dc-dn-051", "Nine-Tails Naruto", "DN-051", DC1, "nrt-dc-s01"),
  dc("nrt-dc-dn-101", "Sasuke Uchiha", "DN-101", DC2, "nrt-dc-s02")
];
const DC_DEPOIS = DC_ANTES.map((c) => (c.id === "nrt-dc-dn-051" ? { ...c, set: DC2, setId: "nrt-dc-s02" } : c));
const ANTIGO = "/games/naruto-data-carddass/data-carddass-1/nine-tails-naruto-dn-051-jp";

function bordaDoDataCarddass(mapa) {
  const pedidos = [];
  const chunks = {
    "/data/naruto/sets/nrt-dc-s01.json": DC_DEPOIS.filter((c) => c.setId === "nrt-dc-s01"),
    "/data/naruto/sets/nrt-dc-s02.json": DC_DEPOIS.filter((c) => c.setId === "nrt-dc-s02")
  };
  const env = {
    ASSETS: {
      fetch: async (req) => {
        const url = new URL(req instanceof Request ? req.url : String(req));
        pedidos.push(url.pathname);
        if (url.pathname === "/data/game-pages/naruto-data-carddass.json") return Response.json(mapa);
        if (chunks[url.pathname]) return Response.json(chunks[url.pathname]);
        if (url.pathname === "/detail.html") return new Response('<html><head><meta name="sleevu-build" content="abc12345"></head><body>casca</body></html>', { headers: { "content-type": "text/html; charset=utf-8" } });
        if (url.pathname === "/404.html") return new Response("não achou", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
        return new Response("", { status: 404 });
      }
    }
  };
  const pede = (caminho) => {
    const request = new Request(`https://sleevu.app${caminho}`);
    const path = new URL(request.url).pathname.split("/").slice(2);
    return onRequestGet({ request, env, params: { path }, waitUntil() {}, next: async () => new Response("next") });
  };
  return { pedidos, pede };
}

test("carta que mudou de set: o endereço antigo leva 301 pro set de hoje, sem ler chunk", async () => {
  const registro = cartasQueMudaramDeSet("naruto", DC_ANTES, DC_DEPOIS);
  assert.deepEqual(registro, { "naruto-data-carddass/data-carddass-1/nine-tails-naruto-dn-051-jp": "nrt-dc-dn-051" });
  const movidas = destinosDasMovidas(registro, paginasDoJogo("naruto", agrupaPorSet(DC_DEPOIS)));
  const mapa = {
    g: "naruto",
    s: {
      "data-carddass-1": { n: DC1, f: ["data/naruto/sets/nrt-dc-s01.json"], c: 1, d: "" },
      "data-carddass-2": { n: DC2, f: ["data/naruto/sets/nrt-dc-s02.json"], c: 2, d: "" }
    },
    m: movidas.get("naruto-data-carddass")
  };
  assert.deepEqual(mapa.m, { "data-carddass-1/nine-tails-naruto-dn-051-jp": "naruto-data-carddass/data-carddass-2/nine-tails-naruto-dn-051-jp" });

  const { pedidos, pede } = bordaDoDataCarddass(mapa);
  const r = await pede(`${ANTIGO}?utm_source=x`);
  assert.equal(r.status, 301);
  assert.equal(r.headers.get("location"), "https://sleevu.app/games/naruto-data-carddass/data-carddass-2/nine-tails-naruto-dn-051-jp?utm_source=x");
  // A casca (19 KB) vem antes: é dela a chave do cache da borda (2026-12-21).
  assert.deepEqual(pedidos, ["/detail.html", "/data/game-pages/naruto-data-carddass.json"], "o 301 não lê chunk");
});

// O custo que a busca nos outros sets traria: robô pedindo carta inventada.
// O 404 lê o que já lia (mapa, casca e o chunk do PRÓPRIO set), nada dos outros.
test("carta inventada no set segue 404 sem ler os chunks dos outros sets", async () => {
  const mapa = {
    g: "naruto",
    s: {
      "data-carddass-1": { n: DC1, f: ["data/naruto/sets/nrt-dc-s01.json"], c: 1, d: "" },
      "data-carddass-2": { n: DC2, f: ["data/naruto/sets/nrt-dc-s02.json"], c: 2, d: "" }
    },
    m: { "data-carddass-1/nine-tails-naruto-dn-051-jp": "naruto-data-carddass/data-carddass-2/nine-tails-naruto-dn-051-jp" }
  };
  const { pedidos, pede } = bordaDoDataCarddass(mapa);
  const r = await pede("/games/naruto-data-carddass/data-carddass-1/inventada-dn-999-jp");
  assert.equal(r.status, 404);
  assert.ok(pedidos.includes("/data/naruto/sets/nrt-dc-s01.json"));
  assert.ok(!pedidos.includes("/data/naruto/sets/nrt-dc-s02.json"), `leu o chunk de outro set: ${pedidos.join(", ")}`);
  // A carta que FICOU no set não passa pelo registro (o 301 é só da que saiu).
  assert.equal(cartaQueMudouDeSet(mapa, "data-carddass-1", "naruto-uzumaki-dn-001-jp"), null);
});

// Set aposentado, dividido em outros (o "Expansions & Specials" do Naruto Card
// Game, 2026-12-09): "" no de-para. O set e a variante -en vão pra página do
// jogo; a carta segue pelo registro das movidas, pro set dela.
test("set aposentado: o endereço do set (e o -en) leva 301 pra página do jogo, e a carta pro set de hoje", async () => {
  const mapa = {
    g: "naruto",
    s: { "data-carddass-2": { n: DC2, f: ["data/naruto/sets/nrt-dc-s02.json"], c: 2, d: "" } },
    r: { "data-carddass-1": "" },
    m: { "data-carddass-1/nine-tails-naruto-dn-051-jp": "naruto-data-carddass/data-carddass-2/nine-tails-naruto-dn-051-jp" }
  };
  const { pedidos, pede } = bordaDoDataCarddass(mapa);
  const set = await pede("/games/naruto-data-carddass/data-carddass-1?ref=x");
  assert.equal(set.status, 301);
  assert.equal(set.headers.get("location"), "https://sleevu.app/games/naruto-data-carddass?ref=x");
  const en = await pede("/games/naruto-data-carddass/data-carddass-1-en");
  assert.equal(en.status, 301);
  assert.equal(en.headers.get("location"), "https://sleevu.app/games/naruto-data-carddass");
  const carta = await pede(ANTIGO);
  assert.equal(carta.headers.get("location"), "https://sleevu.app/games/naruto-data-carddass/data-carddass-2/nine-tails-naruto-dn-051-jp");
  assert.ok(pedidos.every((p) => p === "/detail.html" || p === "/data/game-pages/naruto-data-carddass.json"), `o 301 não lê chunk: ${pedidos.join(", ")}`);
  // sem a marca, o set que sumiu segue 404
  const { pede: pedeSem } = bordaDoDataCarddass({ ...mapa, r: {} });
  assert.equal((await pedeSem("/games/naruto-data-carddass/data-carddass-1")).status, 404);
});

test("o registro do mapa: só chave própria e destino com cara de endereço", () => {
  const mapa = { m: { "a-set/a-carta": "jogo/b-set/a-carta", "x/y": "../../admin", "z/w": "" } };
  assert.equal(cartaQueMudouDeSet(mapa, "a-set", "a-carta"), "jogo/b-set/a-carta");
  assert.equal(cartaQueMudouDeSet(mapa, "x", "y"), null);
  assert.equal(cartaQueMudouDeSet(mapa, "z", "w"), null);
  assert.equal(cartaQueMudouDeSet(mapa, "constructor", "x"), null);
  assert.equal(cartaQueMudouDeSet({ s: {} }, "a-set", "a-carta"), null, "mapa sem registro (o de antes deste build)");
  assert.equal(cartaQueMudouDeSet(null, "a-set", "a-carta"), null);
});

test("tela do jogo: sets mais novos primeiro, título no orçamento, índice com os links", () => {
  const mapa = { s: {
    "spark-of-rebellion": { n: "Spark of Rebellion", c: 252, d: "2024-03-08" },
    "legends-of-the-force": { n: "Legends of the Force", c: 264, d: "2025-07-11" },
    "sem-data": { n: "Sem Data", c: 5, d: "" }
  } };
  const sets = listaDeSets(mapa);
  assert.deepEqual(sets.map((s) => s.slug), ["legends-of-the-force", "spark-of-rebellion", "sem-data"]);
  const jogo = jogoDaUrl("star-wars-unlimited");
  const m = metaDoJogo(jogo, sets);
  assert.equal(m.titulo, "Star Wars: Unlimited — sets e cartas | Sleevu");
  assert.ok(m.titulo.length <= 65);
  assert.equal(m.canonical, "https://sleevu.app/games/star-wars-unlimited");
  assert.match(m.desc, /Todos os 3 sets de Star Wars: Unlimited, de 2024 a 2025/);
  assert.match(m.indiceHtml, /data-indice-jogo="star-wars-unlimited"/);
  assert.match(m.indiceHtml, /<a href="\/games\/star-wars-unlimited\/spark-of-rebellion">Spark of Rebellion<\/a>/);
  // Texto fixo no idioma de quem lê (2026-11-22): span só na parte fixa; sem
  // as tags, o bloco segue em português e "1 carta" concorda.
  assert.match(m.indiceHtml, /<h2><span data-i18n="idx\.setsOf">Todos os sets de<\/span> Star Wars: Unlimited<\/h2>/);
  assert.match(m.indiceHtml, /<span data-i18n="idx\.viewList">Ver a lista<\/span> \(3\)/);
  assert.match(m.indiceHtml, /<small>252 <span data-i18n="idx\.cardsWord">cartas<\/span><\/small>/);
  const semTags = m.indiceHtml.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "");
  assert.match(semTags, /Todos os sets de Star Wars: Unlimited\s*Ver a lista \(3\)/);
  assert.match(metaDoJogo(jogo, [{ slug: "a", nome: "A", cartas: 1, data: "" }]).indiceHtml,
    /<small>1 <span data-i18n="idx\.cardWord">carta<\/span><\/small>/);
  // Sem sets (jogo "em breve"): descrição sem número e sem índice.
  const vazio = metaDoJogo(jogoDaUrl("naruto-card-game"), []);
  assert.equal(vazio.indiceHtml, "");
  assert.doesNotMatch(vazio.desc, /Todos os 0/);
  // Nome longo perde a parte descritiva, nunca o nome (a regra de título do
  // site: o que a pessoa digitou não é cortado).
  assert.equal(metaDoJogo({ nome: "X".repeat(60), url: "x" }, []).titulo, `${"X".repeat(60)} | Sleevu`);
});

test("tela do jogo: o título da aba tem versão em inglês e espanhol, na mesma régua de 65", () => {
  const sets = [{ slug: "a", nome: "A", cartas: 3, data: "2024-01-01" }];
  const m = metaDoJogo(jogoDaUrl("star-wars-unlimited"), sets);
  assert.equal(m.titulo, "Star Wars: Unlimited — sets e cartas | Sleevu");
  assert.equal(m.tituloEn, "Star Wars: Unlimited — sets and cards | Sleevu");
  assert.equal(m.tituloEs, "Star Wars: Unlimited — sets y cartas | Sleevu");
  assert.deepEqual(atributosDoTitulo(m), [["data-titulo-en", m.tituloEn], ["data-titulo-es", m.tituloEs]]);
  // Jogo com "Sobre": "história" / "history" / "historia" entram.
  const sobre = { resumo: { pt: "x", en: "x", es: "x" } };
  const s = metaDoJogo({ nome: "Naruto", url: "x" }, sets, sobre);
  assert.equal(s.titulo, "Naruto — história, sets e cartas | Sleevu");
  assert.equal(s.tituloEn, "Naruto — history, sets and cards | Sleevu");
  assert.equal(s.tituloEs, "Naruto — historia, sets y cartas | Sleevu");
  // Nome longo: cada idioma cai pro curto e depois pro só-nome, sempre <= 65
  // (menos o nome sozinho + marca, que nunca é cortado).
  for (const nome of ["N".repeat(22), "N".repeat(30), "N".repeat(50)]) {
    const t = metaDoJogo({ nome, url: "x" }, sets, sobre);
    for (const x of [t.titulo, t.tituloEn, t.tituloEs]) assert.ok(x.length <= 65 && x.startsWith(nome) && x.endsWith("| Sleevu"), x);
  }
  assert.equal(metaDoJogo({ nome: "X".repeat(60), url: "x" }, []).tituloEn, `${"X".repeat(60)} | Sleevu`);
});

test("tela do jogo sem Sobre: JSON-LD de CollectionPage sobre o jogo", () => {
  // 2026-11-14: a página dos jogos modernos não tinha JSON-LD nenhum.
  const sets = [{ slug: "a", nome: "A", cartas: 3, data: "2024-01-01" }, { slug: "b", nome: "B", cartas: 2, data: "" }];
  const m = metaDoJogo(jogoDaUrl("star-wars-unlimited"), sets);
  const [ld] = [...m.jsonLd.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((x) => JSON.parse(x[1]));
  assert.equal(ld["@type"], "CollectionPage");
  assert.equal(ld.url, "https://sleevu.app/games/star-wars-unlimited");
  assert.deepEqual(ld.about, { "@type": "Game", name: "Star Wars: Unlimited" });
  assert.equal(ld.mainEntity.numberOfItems, 2);
  // Um set só: sem o "Todos os 1 sets".
  assert.match(metaDoJogo(jogoDaUrl("star-wars-unlimited"), sets.slice(0, 1)).desc, /^O set de Star Wars: Unlimited, com a lista de cartas\./);
  // Sem sets, sem a lista.
  const vazio = JSON.parse(metaDoJogo(jogoDaUrl("naruto-card-game"), []).jsonLd.replace(/^<script[^>]*>|<\/script>$/g, ""));
  assert.equal(vazio.mainEntity, undefined);
});

// SEO-023 (2026-12-04): o set e a carta tinham BreadcrumbList; a tela do jogo,
// não. Vai num <script> à parte (trilhaLd), sem mexer no grafo do jogo.
test("tela do jogo: BreadcrumbList Jogos > jogo, no idioma da página", () => {
  const ler = (s) => JSON.parse(/^<script type="application\/ld\+json">([\s\S]*)<\/script>$/.exec(s)[1]);
  const sets = [{ slug: "a", nome: "A", cartas: 3, data: "2024-01-01" }];
  const pt = ler(metaDoJogo(jogoDaUrl("star-wars-unlimited"), sets).trilhaLd);
  assert.equal(pt["@type"], "BreadcrumbList");
  assert.deepEqual(pt.itemListElement, [
    { "@type": "ListItem", position: 1, name: "Jogos", item: "https://sleevu.app/games" },
    { "@type": "ListItem", position: 2, name: "Star Wars: Unlimited", item: "https://sleevu.app/games/star-wars-unlimited" }
  ]);
  // Em inglês, e numa linha vintage: o nome e o endereço da linha (o h1 e a
  // trilha da tela dizem o mesmo desde a PR #412).
  const en = ler(metaDoJogo(jogoDaUrl("naruto-data-carddass"), sets, null, "en").trilhaLd);
  assert.deepEqual(en.itemListElement.map((i) => [i.name, i.item]), [
    ["Games", "https://sleevu.app/games"],
    ["Naruto Data Carddass", "https://sleevu.app/games/naruto-data-carddass"]
  ]);
  // O último item é o canonical da página; o JSON-LD do jogo segue um só.
  const m = metaDoJogo(jogoDaUrl("pokemon"), []);
  assert.equal(ler(m.trilhaLd).itemListElement[1].item, m.canonical);
  assert.equal((m.jsonLd.match(/<script /g) || []).length, 1);
  // Nome com HTML não escapa do <script>.
  assert.doesNotMatch(metaDoJogo({ nome: "</script><b>x", url: "x" }, []).trilhaLd, /<\/script><b>/);
});

test("nome de set com HTML sai escapado no índice", () => {
  const m = metaDoJogo(jogoDaUrl("pokemon"), [{ slug: "x", nome: "<img src=x onerror=alert(1)>", cartas: 1, data: "" }]);
  assert.doesNotMatch(m.indiceHtml, /<img src=x/);
  assert.match(m.indiceHtml, /&lt;img src=x/);
});

test("da casca carimbada sai o build (a chave do cache da borda)", () => {
  const casca = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <meta name="sleevu-build" content="84296a7d"></head><body></body></html>`;
  assert.equal(buildDaCasca(casca), "84296a7d");
  assert.equal(buildDaCasca(""), "", "sem casca: sem build (a chave cai em \"dev\")");
});

// A tela do set em /games/<jogo>/<set> (2026-10-01): a tela do app, com o que
// a página estática pt tinha de SEO posto pela borda.
test("tela do set: título, descrição, canonical, hreflang, JSON-LD e índice das cartas", () => {
  const jogo = jogoDaUrl("pokemon");
  const cartas = [
    { id: "base1-10", name: "Mewtwo", number: "10", setTotal: 102, set: "Base Set", setId: "base1", language: "en", setReleaseDate: "1999-01-09", setLogo: "data/set-logos/en/base1.webp" },
    { id: "base1-4", name: "Charizard", number: "4", setTotal: 102, set: "Base Set", setId: "base1", language: "en", setReleaseDate: "1999-01-09" },
    { id: "base1-4-pt", name: "Charizard", number: "4", setTotal: 102, set: "Base Set", setId: "base1", language: "pt" }
  ];
  const p = pecasDoSet({ jogo, slug: "base-set", nome: "Base Set", cartas, slugs: slugsDasCartas(cartas) });
  assert.equal(p.titulo, "Base Set — lista de cartas de Pokémon TCG | Sleevu");
  // 2026-11-22: o título da aba nos outros idiomas (atributos do <title>). Em
  // inglês é o da página -en (SET_L10N.en); em espanhol, o do português.
  assert.equal(p.tituloEn, "Base Set — Pokémon TCG card list | Sleevu");
  assert.equal(p.tituloEs, p.titulo);
  assert.deepEqual(atributosDoTitulo(p), [["data-titulo-en", p.tituloEn], ["data-titulo-es", p.tituloEs]]);
  // 2 cartas de um set de 102 impressas: a lista não é completa, e a
  // descrição não diz que é (2026-12-03, ver listaCompleta).
  assert.equal(p.desc, "As 2 cartas catalogadas do set Base Set de Pokémon TCG, lançado em 9 de janeiro de 1999. Veja imagens, números e raridades e monte sua coleção no Sleevu.");
  assert.equal(p.canonical, "https://sleevu.app/games/pokemon/base-set");
  assert.equal(p.h1, "Base Set");
  assert.equal(p.ogImagem, "https://sleevu.app/data/set-logos/en/base1.webp", "og:image precisa de URL absoluta");
  assert.deepEqual(p.alternates.map((a) => `${a.hreflang} ${a.href}`), [
    "pt-BR https://sleevu.app/games/pokemon/base-set",
    "en https://sleevu.app/games/pokemon/base-set-en",
    // x-default no inglês: idioma que não temos cai no inglês, como no app.
    "x-default https://sleevu.app/games/pokemon/base-set-en"
  ]);
  const [colecao, trilha] = [...cabecaDaRota(p, { caminho: "/games/pokemon/base-set" })
    .matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(colecao["@type"], "CollectionPage");
  // Uma carta por número, na língua da página (a PT no lugar da EN), em ordem de número.
  assert.deepEqual(colecao.mainEntity.itemListElement.map((i) => `${i.name} ${i.url}`), [
    "Charizard 4/102 https://sleevu.app/games/pokemon/base-set/charizard-4-102-pt",
    "Mewtwo 10/102 https://sleevu.app/games/pokemon/base-set/mewtwo-10-102"
  ]);
  assert.equal(trilha.itemListElement.length, 3);
  assert.match(p.corpoHtml, /data-indice-set="\/games\/pokemon\/base-set"/);
  assert.match(p.corpoHtml, /<a href="\/games\/pokemon\/base-set\/mewtwo-10-102">Mewtwo<\/a> <small>10\/102<\/small>/);
  assert.match(p.corpoHtml, /<h2><span data-i18n="idx\.cardsOf">Todas as cartas de<\/span> Base Set<\/h2>/);
  assert.match(p.corpoHtml, /<span data-i18n="idx\.viewList">Ver a lista<\/span> \(2\)/);
  // Set sem cartas: sem índice (e sem quebrar).
  assert.equal(pecasDoSet({ jogo, slug: "x", nome: "X", cartas: [], slugs: new Map() }).corpoHtml, "");
});

// Os logos de set do Magic são SVG, e prévia de link (Facebook, X, WhatsApp,
// Discord) não desenha SVG: sem og:image próprio, a casca fica com o genérico.
test("tela do set: logo em SVG não vira og:image", () => {
  const jogo = jogoDaUrl("magic-the-gathering");
  const cartas = [{ id: "m-1", name: "A", number: "1", set: "Dominaria", setId: "dom", language: "en", setLogo: "data/magic/set-logos/dom.svg" }];
  assert.equal(pecasDoSet({ jogo, slug: "dominaria", nome: "Dominaria", cartas, slugs: slugsDasCartas(cartas) }).ogImagem, "");
});

test("tela do set: nome de set com HTML sai escapado no índice e no <head>", () => {
  const jogo = jogoDaUrl("pokemon");
  const nome = "<img src=x onerror=alert(1)>";
  const cartas = [{ id: "x-1", name: "A", number: "1", set: nome, language: "en" }];
  const p = pecasDoSet({ jogo, slug: "img-src-x", nome, cartas, slugs: slugsDasCartas(cartas) });
  assert.doesNotMatch(p.corpoHtml, /<img src=x/);
  assert.doesNotMatch(cabecaDaRota(p, { caminho: "/games/pokemon/img-src-x", set: nome }), /<img src=x/);
});

// Set gigante (o "The List" do Magic tem 5,6 mil cartas): o JSON-LD no <head>
// leva só as primeiras MAX_ITENS_LD, com o total no numberOfItems; o índice no
// pé da tela (o caminho do robô até cada página de carta) segue completo.
test("set gigante: o ItemList do JSON-LD para no teto, o índice do pé não", async () => {
  const { pecasDoSet: pecas, MAX_ITENS_LD } = await import("../functions/_lib/pagina-set.js");
  const jogo = { url: "magic-the-gathering", nome: "Magic: The Gathering", game: "magic" };
  const cartas = Array.from({ length: MAX_ITENS_LD + 50 }, (_, i) => ({ id: `mtg-plst-${i + 1}`, name: `Carta ${i + 1}`, number: String(i + 1), set: "The List", setId: "plst", language: "en" }));
  const p = pecas({ jogo, slug: "the-list", nome: "The List", cartas, slugs: slugsDasCartas(cartas) });
  const [colecao] = [...cabecaDaRota(p, { caminho: "/games/magic-the-gathering/the-list" })
    .matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(colecao.mainEntity.numberOfItems, MAX_ITENS_LD + 50);
  assert.equal(colecao.mainEntity.itemListElement.length, MAX_ITENS_LD);
  assert.equal((p.corpoHtml.match(/<li>/g) || []).length, MAX_ITENS_LD + 50, "o índice do pé leva todas");
});

// O mesmo ?line= pela Function de verdade: o Location com a query que sobra,
// sem ler mapa, chunk nem casca.
test("?line= na tela do jogo pela onRequestGet: 301 direto pra linha, sem ler nada", async () => {
  const pedidos = [];
  const env = { ASSETS: { fetch: async (req) => { pedidos.push(new URL(req instanceof Request ? req.url : String(req)).pathname); return new Response("", { status: 404 }); } } };
  const pede = (caminho) => {
    const request = new Request(`https://sleevu.app${caminho}`);
    const path = new URL(request.url).pathname.split("/").slice(2).filter(Boolean);
    return onRequestGet({ request, env, params: { path }, waitUntil() {}, next: async () => new Response("next") });
  };
  for (const [pedido, destino] of [
    ["/games/naruto?line=nrt-dc", "https://sleevu.app/games/naruto-data-carddass"],
    ["/games/naruto?line=nrt-dc&utm_source=x", "https://sleevu.app/games/naruto-data-carddass?utm_source=x"],
    ["/games/naruto/?game=naruto&line=nrt-dc", "https://sleevu.app/games/naruto-data-carddass"],
    // Sem linha conhecida, o 301 do apelido leva a query como sempre levou.
    ["/games/naruto?utm_source=x", "https://sleevu.app/games/naruto-card-game-2002?utm_source=x"]
  ]) {
    const r = await pede(pedido);
    assert.equal(r.status, 301, pedido);
    assert.equal(r.headers.get("location"), destino, pedido);
  }
  assert.deepEqual(pedidos, []);
});

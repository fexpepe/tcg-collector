// Registro de endereços dos jogos (functions/_lib/jogos.js, 2026-09-30): a
// tela de Sets de cada jogo mora em /games/<url>. O que se trava aqui:
//   - a cópia do navegador (src/game.js) é IGUAL à do servidor: se as duas
//     divergissem, o hub e a aba Sets levariam pra um endereço que a borda não
//     conhece (404), ou a tela abriria o jogo errado;
//   - as linhas e os prefixos são os do GAME_LINES do shared.js;
//   - todo jogo do app tem endereço, e todo tile do hub aponta pra um;
//   - apelido (swu, ygo, nrt-dc…) leva pro endereço oficial;
//   - endereço é sempre minúsculo, em inglês e sem colidir com as rotas
//     reservadas da árvore (/games/<jogo>/_id/);
//   - apelido ou set que saiu do lugar, aberto pela cópia de reserva do service
//     worker, volta pra rede (é ela que sabe o endereço de hoje).
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";
import { JOGOS_URL, APELIDOS, jogoDaUrl, urlOficial, urlDoJogo, urlDoSet } from "../functions/_lib/jogos.js";
import { loadShared } from "./lib/shared-sandbox.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(join(raiz, p), "utf8").replace(/\r\n/g, "\n");

// O game.js num navegador de mentira, só pra ler o registro que ele expõe.
// `attrs` recebe o que ele carimba no <html> (data-detail, data-cardlang…); `mais`
// troca peças do navegador (ver o teste da cópia de reserva).
function gameJs(pathname = "/hub", attrs = {}, mais = {}) {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const sandbox = {
    URL, URLSearchParams,
    location: { pathname, search: "", hash: "", href: `https://sleevu.app${pathname}`, reload: mais.reload },
    history: { state: null, replaceState: mais.replaceState || (() => {}) },
    performance: mais.performance,
    localStorage: storage,
    document: { documentElement: { setAttribute(k, v) { attrs[k] = v; }, hasAttribute: () => false }, head: { appendChild() {} }, currentScript: null, createElement: () => ({}) },
    fetch: () => Promise.reject(new Error("sem rede"))
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ler("src/game.js"), sandbox);
  return sandbox.window.SLEEVU;
}

test("endereço oficial: minúsculo, com hífen, único e fora das rotas reservadas", () => {
  const vistos = new Set();
  for (const j of JOGOS_URL) {
    assert.match(j.url, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, j.url);
    assert.ok(!vistos.has(j.url), `endereço repetido: ${j.url}`);
    vistos.add(j.url);
    assert.notEqual(j.url, "_id");
    assert.notEqual(j.url, "contagem", "contagem.json é o mapa de sets e cartas em data/game-pages/");
    assert.ok(!/^legado-/.test(j.url), "legado-* é nome de mapa em data/game-pages/");
    assert.ok(!Object.prototype.hasOwnProperty.call(APELIDOS, j.url), `${j.url} é oficial e apelido ao mesmo tempo`);
  }
});

test("o game.js leva a mesma lista (url, jogo, linha e prefixos)", () => {
  const S = gameJs();
  for (const j of JOGOS_URL) {
    assert.equal(S.urlDoJogo(j.game, j.linha || ""), `/games/${j.url}`, `${j.game} ${j.linha || ""}`);
    for (const p of j.prefixos || []) assert.equal(S.urlDoSet(j.game, `${p}01`), `/games/${j.url}`, p);
  }
  // E nada a mais do lado do navegador.
  const fonte = ler("src/game.js");
  const noGameJs = [...fonte.slice(fonte.indexOf("var URL_DOS_JOGOS"), fonte.indexOf("var LINHA_APELIDO")).matchAll(/\["([a-z0-9-]+)", "([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(noGameJs.sort(), JOGOS_URL.map((j) => j.url).sort());
});

test("o game.js tira o jogo e a linha do endereço", () => {
  assert.equal(gameJs("/games/star-wars-unlimited").game, "swu");
  const dc = gameJs("/games/naruto-data-carddass");
  assert.equal(dc.game, "naruto");
  assert.equal(dc.line, "nrt-dc");
  assert.equal(gameJs("/games/naruto-card-game-2002").line, "");
  // Tela do set e da carta (2026-10-01): o jogo e a linha do 1º segmento.
  assert.equal(gameJs("/games/pokemon/base-set").game, "pokemon");
  assert.equal(gameJs("/games/pokemon/base-set/charizard-4-102").game, "pokemon");
  const opcd = gameJs("/games/one-piece-carddass/carddass-first-stage");
  assert.equal(opcd.game, "onepiece");
  assert.equal(opcd.line, "opcd");
});

test("tela do set no endereço: o <html> nasce com data-detail=set (o CSS recolhe o cabeçalho antes do 1º paint)", () => {
  for (const caminho of ["/games/pokemon/base-set", "/games/pokemon/base-set/charizard-4-102"]) {
    const attrs = {};
    gameJs(caminho, attrs);
    assert.equal(attrs["data-detail"], "set", caminho);
  }
  const daTelaDoJogo = {};
  gameJs("/games/pokemon", daTelaDoJogo);
  assert.equal(daTelaDoJogo["data-detail"], undefined, "a tela de Sets não é página de detalhe");
});

test("linhas e prefixos batem com o GAME_LINES do shared.js", () => {
  const { GAME_LINES } = loadShared("").window.TCGShared;
  const doRegistro = JOGOS_URL.filter((j) => j.linha);
  const doShared = Object.entries(GAME_LINES).flatMap(([game, linhas]) => Object.entries(linhas).map(([linha, def]) => ({ game, linha, prefixos: def.prefixes || [def.prefix] })));
  assert.equal(doRegistro.length, doShared.length, "linha sem endereço (ou endereço de linha que o shared não conhece)");
  for (const s of doShared) {
    const r = doRegistro.find((j) => j.game === s.game && j.linha === s.linha);
    assert.ok(r, `${s.game}/${s.linha} sem endereço`);
    assert.deepEqual([...r.prefixos].sort(), [...s.prefixos].sort(), `${s.game}/${s.linha}: prefixos diferentes`);
  }
});

// O rótulo da linha é o que o JS põe no h1 e na trilha da tela dela (e na
// trilha das páginas de set dela). Tem que ser o nome que a borda serve no h1
// e no JSON-LD (o `nome` do registro): até 2026-12-03 a tela do Naruto Data
// Carddass abria "Naruto Data Carddass Sets" e virava "Data Carddass (arcade)
// Vintage · …" quando o JS rodava (docs/seo/AUDIT.md).
test("o rótulo de cada linha no GAME_LINES é o nome dela no registro", () => {
  const { GAME_LINES } = loadShared("").window.TCGShared;
  for (const [game, linhas] of Object.entries(GAME_LINES)) {
    for (const [linha, def] of Object.entries(linhas)) {
      const r = JOGOS_URL.find((j) => j.game === game && j.linha === linha);
      assert.equal(def.label, r && r.nome, `${game}/${linha}`);
    }
  }
});

// A tela da linha não troca mais o h1 pelo título antigo ("Vintage · …") nem
// põe o jogo da marca na trilha: as duas coisas eram o que fazia o h1 e a
// trilha renderizados divergirem do HTML e do JSON-LD da borda.
test("tela e set de linha: h1 e trilha não voltam ao título antigo da linha", () => {
  const app = ler("src/app.js");
  const corpo = /function applyLineTitle\(\) \{([\s\S]*?)\n  \}\n/.exec(app)[1];
  assert.doesNotMatch(corpo, /titleKey|\.h1-titulo|innerHTML/);
  assert.match(corpo, /setCrumbs\(\[\{ label: lineDef\.label \}\], shared\.jogoVintage\(jogoAtual, lineParam\)\)/);
  const detail = ler("src/detail.js");
  const trilha = /function trilhaDoSet\(line\) \{([\s\S]*?)\n  \}\n/.exec(detail)[1];
  assert.doesNotMatch(trilha, /titleKey/);
  assert.match(trilha, /def \? \{ label: def\.label, href: tela\(line\) \}/);
});

test("todo jogo do app tem endereço", () => {
  const { GAME_SLUGS } = loadShared("").window.TCGShared;
  for (const g of GAME_SLUGS) assert.ok(urlDoJogo(g, ""), `${g} sem /games/<url>`);
});

// Desde 2026-11-12 são duas páginas: o hub.html tem os jogos em atividade e o
// vintage.html, os que saíram de linha (uma linha por jogo). Juntas cobrem o
// registro inteiro, cada jogo na página certa e em uma só.
test("os tiles do hub e as linhas do Vintage apontam pro registro, e todo endereço tem a sua porta", () => {
  const hub = ler("hub.html");
  const vintage = ler("vintage.html");
  const tiles = [...hub.matchAll(/<a class="hub-tile" href="([^"]+)" data-game="([a-z]+)">/g)];
  const linhas = [...vintage.matchAll(/<a class="vt-linha" href="([^"]+)" data-game="([a-z]+)">/g)];
  assert.equal(tiles.length + linhas.length, JOGOS_URL.length, "porta sem endereço ou endereço sem porta");
  const confere = (lista, ehVintage, pagina) => {
    for (const [, href, game] of lista) {
      const m = /^\/games\/([a-z0-9-]+)$/.exec(href);
      assert.ok(m, `${pagina}: link fora de /games: ${href}`);
      const j = jogoDaUrl(m[1]);
      assert.ok(j, `${pagina}: endereço desconhecido: ${href}`);
      assert.equal(j.game, game, `${href}: data-game ${game}, registro ${j.game}`);
      assert.equal(!!j.vintage, ehVintage, `${href} está na página errada (${pagina})`);
    }
  };
  confere(tiles, false, "hub.html");
  confere(linhas, true, "vintage.html");
  const todos = [...tiles, ...linhas].map(([, href]) => href);
  assert.equal(new Set(todos).size, todos.length, "jogo com duas portas");
  assert.doesNotMatch(hub + vintage, /href="sets\?game=/, "sobrou tile no endereço antigo");
});

// O menu acende "Vintage" (e não "Jogos") na tela de um jogo que saiu de
// linha: o game.js marca SLEEVU.vintage pelo endereço, com a posição do
// primeiro vintage na cópia dele da lista (PRIMEIRO_VINTAGE).
test("o game.js sabe quais endereços são de jogo vintage", () => {
  for (const j of JOGOS_URL) {
    assert.equal(gameJs(`/games/${j.url}`).vintage, !!j.vintage, j.url);
  }
  assert.equal(gameJs("/games/dragon-ball-carddass/part-1").vintage, true, "vale também na tela do set");
  assert.equal(gameJs("/hub").vintage, false);
  assert.equal(gameJs("/vintage").vintage, false, "a página Vintage acende pelo data-active-page");
});

// A ordem padrão da grade de cartas (2026-11-29): Ordem do set no jogo
// vintage, Preço no moderno. O game.js responde pelo jogo/linha e pelo set,
// sem depender do endereço aberto (a tela do set também abre por ?setId=).
test("o game.js diz se um jogo, uma linha ou um set é vintage, fora do endereço", () => {
  const S = gameJs("/hub");
  for (const j of JOGOS_URL) {
    assert.equal(S.vintageDoJogo(j.game, j.linha || ""), !!j.vintage, `${j.game} ${j.linha || ""}`);
    for (const p of j.prefixos || []) assert.equal(S.vintageDoSet(j.game, `${p}01`), !!j.vintage, p);
  }
  assert.equal(S.vintageDoSet("onepiece", "OP01"), false, "o One Piece de hoje é moderno");
  assert.equal(S.vintageDoSet("onepiece", "opcd-1"), true, "o Carddass do One Piece é vintage");
  assert.equal(S.vintageDoSet("naruto", "nrt-s01"), true);
  assert.equal(S.vintageDoSet("pokemon", "base1"), false, "o Pokémon é jogo em atividade, Base Set incluído");
  assert.equal(S.vintageDoJogo("nao-existe", ""), false);
});

// A trilha do topo começa em "Vintage" (→ /vintage) num jogo que saiu de
// linha e em "Jogos" (→ hub) nos outros (2026-12-09, pedido do Fernando: o
// "voltar" pela trilha leva pra lista de onde a pessoa veio). O setCrumbs de
// verdade, com a régua do game.js, em todo endereço do registro.
test("a trilha começa em Vintage no jogo vintage e em Jogos no de hoje", () => {
  const nav = { innerHTML: "", hidden: true };
  const S = loadShared("", { antes: (s) => {
    s.SLEEVU = gameJs("/hub");
    s.document.querySelector = (sel) => (sel === ".crumbs" ? nav : null);
  } }).window.TCGShared;
  const raiz = () => /^<a href="([^"]+)" data-i18n="([^"]+)">/.exec(nav.innerHTML).slice(1).join(" ");
  for (const j of JOGOS_URL) {
    S.setCrumbs([{ label: j.nome }], S.jogoVintage(j.game, j.linha || ""));
    assert.equal(raiz(), j.vintage ? "vintage hub.vintage" : "hub nav.games", j.url);
  }
  assert.equal(S.jogoVintage("onepiece", "opcd"), true, "o Carddass do One Piece é vintage");
  assert.equal(S.jogoVintage("onepiece", ""), false, "o One Piece de hoje, não");
  // Uma 2ª chamada não herda o 1º nível da anterior (que era vintage), e o
  // último nível é a página atual, sem link.
  S.setCrumbs([{ label: "Pokémon", href: "/games/pokemon" }, { label: "Base" }], S.jogoVintage("pokemon", ""));
  assert.equal(raiz(), "hub nav.games");
  assert.match(nav.innerHTML, /<a href="\/games\/pokemon">Pokémon<\/a><span aria-current="page">Base<\/span>$/);
  assert.equal(nav.hidden, false);
});

test("apelido leva pro endereço oficial; desconhecido não leva a nada", () => {
  assert.equal(urlOficial("swu"), "star-wars-unlimited");
  assert.equal(urlOficial("SWU"), "star-wars-unlimited");
  assert.equal(urlOficial("mtg"), "magic-the-gathering");
  assert.equal(urlOficial("nrt-dc"), "naruto-data-carddass");
  assert.equal(urlOficial("nrt-nf"), "naruto-data-carddass");
  assert.equal(urlOficial("pokemon"), "pokemon");
  assert.equal(urlOficial("constructor"), null);
  assert.equal(urlOficial("nao-existe"), null);
  for (const destino of Object.values(APELIDOS)) assert.ok(jogoDaUrl(destino), `apelido pra endereço inexistente: ${destino}`);
});

test("urlDoJogo e urlDoSet: linha pelo prefixo do setId, jogo principal no resto", () => {
  assert.equal(urlDoJogo("onepiece", ""), "one-piece-card-game");
  assert.equal(urlDoJogo("onepiece", "opcd"), "one-piece-carddass");
  assert.equal(urlDoJogo("naruto", "nrt-nx"), "naruto-data-carddass");
  assert.equal(urlDoJogo("onepiece", "linha-que-nao-existe"), "one-piece-card-game");
  assert.equal(urlDoJogo("jogo-que-nao-existe", ""), null);
  assert.equal(urlDoSet("onepiece", "OP01"), "one-piece-card-game");
  // O Miracle Battle virou o jogo mbc (2026-10-01): o ?line= e o endereço de
  // linha antigos levam pra ele, e o set vai junto (o slug não mudou).
  assert.equal(urlDoJogo("onepiece", "op-mb"), "miracle-battle-carddass");
  assert.equal(urlDoJogo("naruto", "nrt-mb"), "miracle-battle-carddass");
  assert.equal(urlOficial("one-piece-miracle-battle"), "miracle-battle-carddass");
  assert.equal(urlOficial("hunter-x-hunter-miracle-battle"), "miracle-battle-carddass");
  assert.equal(urlOficial("hxh-mb"), "miracle-battle-carddass");
  assert.equal(urlDoSet("mbc", "op-mb-op01"), "miracle-battle-carddass");
  assert.equal(urlDoSet("naruto", "nrt-nf-03"), "naruto-data-carddass");
  assert.equal(urlDoSet("naruto", "nrt-s01"), "naruto-card-game-2002");
  assert.equal(urlDoSet("pokemon", "sv03.5"), "pokemon");
});

// 2026-12-26: com a pessoa já navegando no site, o service worker entrega na hora a
// cópia genérica do sets.html ou do detail.html e nem espera a rede. Num endereço que a
// borda só responde com 301 ou 404 ela era a tela errada: /games/magic abria os Sets do
// último jogo visto, e /games/mtg/<set> ficava em branco.
function abre(pathname, tipo = "navigate") {
  const r = { recarregou: 0, barra: [] };
  gameJs(pathname, {}, {
    reload: () => r.recarregou++,
    replaceState: (_s, _t, url) => r.barra.push(String(url)),
    performance: { getEntriesByType: () => [{ type: tipo }] }
  });
  return r;
}

test("apelido aberto pela cópia de reserva pede a página à rede", () => {
  for (const apelido of [...Object.keys(APELIDOS), "jogo-que-nao-existe"]) {
    for (const p of [`/games/${apelido}`, `/games/${apelido}/um-set`, `/games/${apelido}/um-set/uma-carta`]) {
      const r = abre(p);
      assert.equal(r.recarregou, 1, p);
      assert.deepEqual(r.barra, [], `${p}: o endereço fica como veio, sem ?game=`);
    }
  }
});

test("sem rede a reserva volta e a página não recarrega em laço", () => {
  const r = abre("/games/magic", "reload");
  assert.equal(r.recarregou, 0);
  assert.deepEqual(r.barra, []);
  assert.equal(gameJs("/games/magic").game, "pokemon", "navegador sem performance: a tela abre assim mesmo");
});

test("endereço oficial, tela de sessão e página neutra não recarregam", () => {
  for (const j of JOGOS_URL) for (const p of [`/games/${j.url}`, `/games/${j.url}/um-set`]) assert.equal(abre(p).recarregou, 0, p);
  for (const p of ["/cards", "/detail", "/sets", "/hub", "/", "/users/alguem"]) assert.equal(abre(p).recarregou, 0, p);
});

test("set fora do mapa do jogo volta pra rede; o renomeado abre sem ela", async () => {
  const fonte = ler("src/detail.js");
  const corpo = /  async function rotaPeloMapa\(\) \{\n[\s\S]*?\n  \}\n/.exec(fonte)[0];
  const roda = async (caminho, mapa) => {
    const r = { recarregou: 0, titulos: 0 };
    const ctx = vm.createContext({
      caminhoLimpo: ["", ...caminho], carregaMapa: async () => mapa, detailName: "",
      pintaTituloDoSet: () => r.titulos++, window: { SLEEVU: { pedeNaRede: () => r.recarregou++ } }
    });
    await vm.runInContext(`${corpo}\nrotaPeloMapa()`, ctx);
    return { ...r, nome: ctx.detailName };
  };
  const mapa = { s: { "paldea-evolved": { n: "Paldea Evolved" } }, r: { "nome-velho": "paldea-evolved" } };
  assert.deepEqual(await roda(["pokemon", "paldea-evolved"], mapa), { recarregou: 0, titulos: 1, nome: "Paldea Evolved" });
  assert.deepEqual(await roda(["pokemon", "nome-velho"], mapa), { recarregou: 0, titulos: 1, nome: "Paldea Evolved" });
  assert.deepEqual(await roda(["dragon-ball-carddass", "dbc-sb01-1"], mapa), { recarregou: 1, titulos: 0, nome: "" });
  // Sem o mapa (offline, ou apelido, que o game.js já tratou) não há o que concluir.
  assert.deepEqual(await roda(["pokemon", "paldea-evolved"], null), { recarregou: 0, titulos: 0, nome: "" });
});

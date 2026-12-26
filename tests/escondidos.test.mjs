// Controle dos pais (src/escondidos.js, 2026-12-25): o que some e, principalmente,
// o que NÃO pode sumir. As telas foram conferidas no navegador; aqui ficam as
// regras de jogo e de endereço, e a troca das funções do shared.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { JOGOS_URL } from "../functions/_lib/jogos.js";
import { loadShared, makeLocalStorage } from "./lib/shared-sandbox.mjs";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fonte = ler("src/escondidos.js");
const regras = vm.runInNewContext(`${/\/\/ <regras>.*\n([\s\S]*?)\/\/ <\/regras>/.exec(fonte)[1]}
  ({ leRegra, jogoFora, enderecoFora });`);
const { leRegra, jogoFora, enderecoFora } = regras;
// O que volta do vm tem protótipo de outro realm: deepEqual só depois do JSON.
const puro = (v) => JSON.parse(JSON.stringify(v));

const REG = { v: 1, jogos: ["pokemon", "lorcana"], urls: ["pokemon", "disney-lorcana"], vintage: false, sal: "x", pin: "x" };
const regra = leRegra(JSON.stringify(REG));

test("o registro do aparelho: sem jogo nenhum ou ilegível é o mesmo que desligado", () => {
  assert.deepEqual(puro(regra), { jogos: REG.jogos, urls: REG.urls, vintage: false });
  for (const ruim of [null, "", "{", "null", "[]", "{}", '{"jogos":[]}', '{"jogos":"pokemon"}', '{"jogos":[1,null,""]}']) {
    assert.equal(leRegra(ruim), null, `leRegra(${ruim})`);
  }
  // Sem a resposta sobre os antigos, a página Vintage continua abrindo.
  assert.deepEqual(puro(leRegra('{"jogos":["magic",7]}')), { jogos: ["magic"], urls: [], vintage: true });
});

test("sessão neutra, 'Todos' e 'Vintage' não são jogo, e carta sem jogo não some", () => {
  for (const v of ["", "hub", "all", "vintage", null, undefined, "pokemon", "lorcana"]) assert.equal(jogoFora(v, regra), false, String(v));
  // Jogo que ainda nem existe já chega escondido.
  for (const v of ["naruto", "magic", "jogonovo", "*"]) assert.equal(jogoFora(v, regra), true, v);
});

test("todo endereço de /games/ segue o jogo dele, com o set e a carta embaixo", () => {
  const em = (u, r = regra) => enderecoFora(new URL(u, "https://sleevu.app"), r);
  const todos = leRegra(JSON.stringify({ jogos: JOGOS_URL.map((j) => j.game), urls: JOGOS_URL.map((j) => j.url) }));
  for (const j of JOGOS_URL) {
    const some = !REG.urls.includes(j.url);
    for (const resto of ["", "/", "/um-set", "/um-set/uma-carta-1", "?card=x"]) assert.equal(em(`/games/${j.url}${resto}`), some, j.url + resto);
    assert.equal(em(`/games/${j.url}/um-set`, todos), false, `${j.url} com todos liberados`);
  }
  assert.equal(em("/games"), false, "a lista de jogos abre");
  assert.equal(em("/games/"), false);
});

test("nas outras telas vale o ?game= e o ?filter=; as só do Pokémon somem com ele", () => {
  const em = (u, r = regra) => enderecoFora(new URL(u, "https://sleevu.app"), r);
  for (const u of ["/detail?set=x&game=naruto", "/collection?filter=magic", "/portfolio?filter=onepiece", "/explore?q=a&game=fab"]) assert.equal(em(u), true, u);
  for (const u of ["/detail?set=x&game=pokemon", "/collection?filter=all", "/collection?filter=vintage", "/hub", "/search?q=naruto", "/deck?s=abc"]) assert.equal(em(u), false, u);
  const semPokemon = leRegra('{"jogos":["magic"],"urls":["magic-the-gathering"]}');
  for (const u of ["/pokedex", "/pokedex.html", "/lore", "/trainers"]) {
    assert.equal(em(u), false, u);
    assert.equal(em(u, semPokemon), true, u);
  }
  assert.equal(em("/lorebook", semPokemon), false, "nome parecido não conta");
  // Vintage: a página só tem jogo antigo; sem nenhum liberado, abriria vazia.
  for (const u of ["/vintage", "/vintage.html", "/vintage/"]) {
    assert.equal(em(u), true, u);
    assert.equal(em(u, semPokemon), false, u);
  }
});

// O arquivo inteiro num navegador de mentira. `S` = o TCGShared.
function abre({ url = "https://sleevu.app/hub", registro = REG, guardado = {}, html = {}, S = {}, enderecos } = {}) {
  const st = { foi: [], observa: 0 };
  const el = () => ({ appendChild() {}, setAttribute() {}, textContent: "" });
  const sb = {
    URL, console, JSON, Object, Promise,
    location: Object.assign(new URL(url), { replace: (u) => st.foi.push(u) }),
    localStorage: makeLocalStorage({ ...(registro ? { "sleevu-responsavel-v1": JSON.stringify(registro) } : {}), ...guardado }),
    sessionStorage: makeLocalStorage(),
    document: { readyState: "loading", head: el(), documentElement: { getAttribute: (k) => html[k] ?? null }, createElement: el, addEventListener() {}, querySelector: () => null },
    MutationObserver: class { observe() { st.observa += 1; } }
  };
  sb.window = sb;
  if (enderecos) sb.SLEEVU = { enderecos, vintageDoJogo: (jogo, linha) => linha === "antiga" };
  // `location` é objeto de fora do vm: href e pathname continuam getters do URL.
  sb.location = { href: url, pathname: new URL(url).pathname, origin: new URL(url).origin, replace: (u) => st.foi.push(u) };
  vm.runInNewContext(fonte, sb);
  if (sb.TCGEscondidos) sb.TCGEscondidos.embrulha(S);
  return { sb, st, S, esc: sb.TCGEscondidos };
}
// Um TCGShared que anota o que foi pedido.
function sharedFalso(respostas = {}) {
  const pedidos = [];
  const f = (nome, volta) => async (...a) => { pedidos.push([nome, ...a]); return nome in respostas ? respostas[nome] : volta; };
  return { pedidos, S: {
    searchApi: f("searchApi", [{ id: "a" }]), searchApiFull: f("searchApiFull", { cards: [{ id: "a" }], total: 1 }),
    fetchTopViewed: f("fetchTopViewed", []), listShares: f("listShares", []), listMyShares: f("listMyShares", []), cmdkCardsByCode: f("cmdkCardsByCode", []),
    fetchShare: f("fetchShare", null), fetchPublicProfile: f("fetchPublicProfile", null),
    cardMatchesGameFilter: (c, filtro) => filtro === "all" || c.game === filtro
  } };
}

test("desligado não faz nada: nem olha a página, nem troca função", () => {
  const p = abre({ registro: null });
  assert.equal(p.esc, undefined);
  assert.equal(p.st.observa, 0);
  assert.deepEqual(p.st.foi, []);
});

test("jogo escondido pelo endereço, ou pelo <html> do deck estático, volta pra lista de jogos", () => {
  assert.deepEqual(abre({ url: "https://sleevu.app/games/magic-the-gathering/x" }).st.foi, ["/hub"]);
  assert.deepEqual(abre({ url: "https://sleevu.app/deck/um-deck", html: { "data-jogo": "naruto" } }).st.foi, ["/hub"]);
  assert.deepEqual(abre({ url: "https://sleevu.app/deck/um-deck", html: { "data-jogo": "pokemon" } }).st.foi, []);
  assert.match(ler("scripts/prerender-catalog.mjs"), /<html [^>]* data-jogo="\$\{escapeAttr\(deck\.game\)\}">/);
  // Sem isto o /hub mandaria pro /hub pra sempre.
  assert.deepEqual(abre({ url: "https://sleevu.app/hub" }).st.foi, []);
});

test("o jogo lembrado não pode ser um escondido, nem o Pokémon de quem nunca escolheu", () => {
  const SES = "tcg-collector-game-v1", SCAN = "tcg-scan-jogo-v1";
  const le = (guardado, registro) => { const { sb } = abre({ guardado, registro }); return [sb.localStorage.getItem(SES), sb.localStorage.getItem(SCAN)]; };
  assert.deepEqual(le({ [SES]: "naruto", [SCAN]: "naruto" }), ["pokemon", null]);
  assert.deepEqual(le({ [SES]: "lorcana", [SCAN]: "lorcana" }), ["lorcana", "lorcana"]);
  assert.deepEqual(le({ [SES]: "hub", [SCAN]: "*" }), ["hub", null], "'todos os jogos' do scanner também sai");
  assert.deepEqual(le({}, { jogos: ["magic"], urls: [] }), ["magic", null]);
});

test("a busca em todos os jogos vira a dos liberados, e a de um escondido nem sai do aparelho", async () => {
  const f = sharedFalso();
  const { S } = abre({ S: f.S });
  await S.searchApi("all", "luffy", 8);
  await S.searchApi("lorcana", "elsa", 8);
  await S.searchApiFull("all", "luffy");
  assert.deepEqual(f.pedidos, [["searchApi", "pokemon,lorcana", "luffy", 8], ["searchApi", "lorcana", "elsa", 8], ["searchApiFull", "pokemon,lorcana", "luffy"]]);
  assert.deepEqual(puro(await S.searchApi("naruto", "x")), []);
  assert.deepEqual(puro(await S.searchApiFull("naruto", "x")), { cards: [], pricing: {}, total: 0, truncated: false });
  assert.equal(f.pedidos.length, 3);
});

test("listas, Coleção e Desejos sem os escondidos; carta sem jogo fica", async () => {
  const misto = [{ id: 1, game: "pokemon" }, { id: 2, game: "naruto" }, { id: 3 }, null];
  const f = sharedFalso({ fetchTopViewed: misto, listShares: misto, listMyShares: null, cmdkCardsByCode: misto });
  const { S } = abre({ S: f.S });
  for (const nome of ["fetchTopViewed", "listShares", "cmdkCardsByCode"]) assert.deepEqual(puro(await S[nome](1)).map((x) => x.id), [1, 3], nome);
  assert.deepEqual(puro(await S.listMyShares()), []);
  assert.equal(S.cardMatchesGameFilter({ game: "naruto" }, "all"), false);
  assert.equal(S.cardMatchesGameFilter({ game: "pokemon" }, "all"), true);
  assert.equal(S.cardMatchesGameFilter({ game: "pokemon" }, "lorcana"), false, "o filtro da tela continua valendo");
});

test("link recebido: o misto perde só as cartas escondidas; o de um jogo só escondido sai da tela", async () => {
  const link = async (data) => {
    const f = sharedFalso({ fetchShare: data && { id: "x", data } });
    const { S, st } = abre({ S: f.S });
    const r = await Promise.race([S.fetchShare("x"), new Promise((ok) => setTimeout(ok, 20, "saiu"))]);
    return { r, foi: st.foi };
  };
  const misto = await link({ items: [{ i: 1 }, { i: 2, g: "naruto" }, { i: 3, g: "lorcana" }] });
  assert.deepEqual(misto.r.data.items.map((x) => x.i), [1, 3], "sem `g` é Pokémon");
  assert.deepEqual(misto.foi, []);
  for (const d of [{ items: [{ i: 2, g: "naruto" }] }, { game: "naruto", cards: [] }]) {
    const so = await link(d);
    assert.equal(so.r, "saiu");
    assert.deepEqual(so.foi, ["/hub"]);
  }
  // Link apagado e link vazio não são "jogo escondido": a tela diz o que houve.
  assert.equal((await link(null)).r, null);
  const vazio = await link({ items: [] });
  assert.deepEqual([vazio.r.data.items.length, vazio.foi], [0, []]);
});

test("perfil de outra pessoa: coleção, vendas e graduadas saem juntas", async () => {
  const itens = () => ({ items: [{ i: 1, g: "pokemon" }, { i: 2, g: "naruto" }] });
  const f = sharedFalso({ fetchPublicProfile: { handle: "ela", data: { collection: itens(), sales: itens(), graded: itens() } } });
  const { S } = abre({ S: f.S });
  const { data } = await S.fetchPublicProfile("ela");
  for (const k of ["collection", "sales", "graded"]) assert.deepEqual(data[k].items.map((x) => x.i), [1], k);
  const vazio = abre({ S: sharedFalso().S }).S;
  assert.equal(await vazio.fetchPublicProfile("ninguem"), null);
});

test("endereço de jogo que mudou, ou linha nova de um liberado, entra no registro sozinho", () => {
  const enderecos = [["pokemon", "pokemon"], ["lorcana-novo", "lorcana"], ["pokemon-de-bolso", "pokemon", "pocket"], ["magic-the-gathering", "magic"]];
  const p = abre({ S: sharedFalso().S, enderecos });
  const r = JSON.parse(p.sb.localStorage.getItem("sleevu-responsavel-v1"));
  assert.deepEqual(r, { ...REG, urls: ["pokemon", "lorcana-novo", "pokemon-de-bolso"] }, "o resto do registro (PIN e sal) fica como estava");
  // Um liberado que ganha linha antiga passa a ter o que mostrar na Vintage.
  const q = abre({ S: sharedFalso().S, enderecos: [["pokemon", "pokemon"], ["disney-lorcana", "lorcana"], ["pokemon-carddass", "pokemon", "antiga"]] });
  assert.equal(JSON.parse(q.sb.localStorage.getItem("sleevu-responsavel-v1")).vintage, true);
});

// Se alguma mudar de nome no shared.js, o controle deixaria de valer calado, ou
// derrubaria a página de quem o ligou.
test("tudo o que ele troca existe no shared.js de verdade", () => {
  const { TCGShared } = loadShared("");
  const trocadas = Object.keys(sharedFalso().S);
  for (const nome of trocadas) assert.equal(typeof TCGShared[nome], "function", nome);
  const antes = { ...TCGShared };
  abre({ S: TCGShared });
  for (const nome of trocadas) assert.notEqual(TCGShared[nome], antes[nome], `${nome} não foi trocada`);
  assert.deepEqual(Object.keys(TCGShared).filter((k) => TCGShared[k] !== antes[k]).sort(), trocadas.sort(), "e só elas");
});

test("a tag é escrita só com a chave no aparelho, e a chave não é das que 'Excluir dados' apaga", () => {
  const CHAVE = "sleevu-responsavel-v1";
  for (const f of ["src/theme.js", "src/escondidos.js", "src/responsavel.js"]) assert.match(ler(f), new RegExp(`= "${CHAVE}"`), f);
  assert.match(ler("src/theme.js"), /if \(controle\) document\.write\('<script src="\/src\/escondidos\.js"/);
  assert.ok(!CHAVE.startsWith("tcg-"));
  const sw = ler("sw.js");
  for (const f of ["src/responsavel.js", "src/escondidos.js", "src/i18n-responsavel.js"]) assert.ok(sw.includes(`"${f}"`), `${f} fora do SHELL_ASSETS: sem rede o controle cairia`);
});

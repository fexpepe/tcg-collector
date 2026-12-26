// Passos 2 e 3 da troca de público (docs/IDIOMAS.md e ADR-6 em
// docs/seo/IMPLEMENTATION.md): o endereço da RAIZ de um jogo é a página em
// inglês. O piloto (2026-12-03) foi Naruto Data Carddass e Gundam Carddass, e
// no passo 3 (2026-12-04) entraram todos os jogos. O que se trava:
//   - o registro (JOGOS_RAIZ_EN) tem todo jogo do catálogo, e só ele;
//   - a tela do jogo, a do set e a da carta escritas em inglês (o <html lang>,
//     título, descrição, "Sobre", JSON-LD, índices, ficha, trilha), com o
//     português e o espanhol como tradução (títulos em data-titulo-*, o texto
//     da carta em <template>);
//   - a página do set sem hreflang (a -en deixa de existir);
//   - os 301: <set>-en pra raiz em todo jogo, set renomeado e set que mudou
//     de jogo sem o -en, o /set/<slug> antigo direto pra raiz (um 301 só);
//   - "lista completa" / "complete list" só quando o set tem todas as cartas
//     impressas (listaCompleta), também na prévia do /detail;
//   - o prerender não escreve a -en nem a põe no sitemap, e as páginas
//     estáticas (/games, artista, deck) saem em inglês.
// Roda com: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JOGOS_RAIZ_EN, JOGOS_URL, idiomaDoJogo, jogoDaUrl } from "../functions/_lib/jogos.js";
import { metaDoJogo, onRequestGet, provisoria } from "../functions/games/[[path]].js";
import { pecasDoSet, SET_L10N, listaCompleta } from "../functions/_lib/pagina-set.js";
import { pecasDaCarta } from "../functions/_lib/pagina-carta.js";
import { rotuloDoDesempate } from "../functions/_lib/desempate-carta.js";
import { atributosDoTitulo, cabecaDaRota } from "../functions/_lib/decora-app.js";
import { slugsDasCartas } from "../functions/_lib/slug-carta.js";
import { destinoDoSetAntigo } from "../functions/set/[slug].js";
import { TEXTOS_CASCA_EN } from "../functions/_lib/casca-en-textos.js";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ler = (...p) => readFileSync(join(raiz, ...p), "utf8").replace(/\r\n/g, "\n");
const NDC = jogoDaUrl("naruto-data-carddass");
const GCD = jogoDaUrl("gundam-carddass");
const SOBRE_NDC = JSON.parse(ler("data", "sobre", "naruto-data-carddass.json"));
const SET = "Narutimate Card Battle Promotional Cards";
const CARTAS = [
  { id: "nrt-dc-dnp-001", name: "Naruto Uzumaki", number: "DNP-001", set: SET, setId: "nrt-dc-p", language: "ja", setTotal: 3, setReleaseDate: "2005-03-01", rarity: "Promo" },
  { id: "nrt-dc-dnp-002", name: "Sasuke Uchiha", number: "DNP-002", set: SET, setId: "nrt-dc-p", language: "ja", setTotal: 3, setReleaseDate: "2005-03-01", rarity: "Promo" }
];
const semTags = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("o registro: todo jogo do catálogo com a raiz em inglês (passo 3), e só ele", () => {
  assert.deepEqual([...JOGOS_RAIZ_EN].sort(), JOGOS_URL.map((j) => j.url).sort());
  for (const j of JOGOS_URL) assert.equal(idiomaDoJogo(j), "en", j.url);
  assert.equal(idiomaDoJogo("naruto-data-carddass"), "en");
  assert.equal(idiomaDoJogo(GCD), "en", "aceita o objeto do jogo");
  assert.equal(idiomaDoJogo("pokemon"), "en");
  assert.equal(idiomaDoJogo(jogoDaUrl("pokemon-carddass")), "en");
  // O que não é jogo do registro fica no padrão antigo.
  assert.equal(idiomaDoJogo("nao-existe"), "pt");
  assert.equal(idiomaDoJogo(null), "pt");
  assert.equal(idiomaDoJogo(""), "pt");
});

test("tela do jogo em inglês: título, descrição do Sobre, JSON-LD e índice em inglês; pt e es nos atributos", () => {
  const sets = [{ slug: "a", nome: "Alpha", cartas: 3, data: "2005-01-01" }, { slug: "b", nome: "Beta", cartas: 1, data: "2007-01-01" }];
  const m = metaDoJogo(NDC, sets, SOBRE_NDC, "en", TEXTOS_CASCA_EN);
  assert.equal(m.lang, "en");
  assert.equal(m.titulo, "Naruto Data Carddass — history, sets and cards | Sleevu");
  assert.equal(m.tituloPt, "Naruto Data Carddass — história, sets e cartas | Sleevu");
  assert.equal(m.tituloEs, "Naruto Data Carddass — historia, sets y cartas | Sleevu");
  assert.equal(m.tituloEn, undefined, "o inglês é o do próprio <title>");
  assert.deepEqual(atributosDoTitulo(m), [["data-titulo-pt", m.tituloPt], ["data-titulo-es", m.tituloEs]]);
  // A descrição é o resumo do Sobre na língua da página: o mesmo texto que a
  // pessoa lê, nada escrito à parte pra SEO.
  assert.equal(m.desc, SOBRE_NDC.resumo.en);
  assert.match(m.sobreHtml, /class="sx-sobre"[^>]*data-idioma="en"/);
  const ld = JSON.parse(m.jsonLd.replace(/^<script[^>]*>|<\/script>$/g, ""));
  assert.equal(ld.inLanguage, "en");
  assert.equal(ld.description, SOBRE_NDC.resumo.en);
  // O índice com o texto fixo em inglês e as mesmas marcas (o cliente troca
  // pro idioma de quem lê).
  assert.match(m.indiceHtml, /<h2><span data-i18n="idx\.setsOf">All sets of<\/span> Naruto Data Carddass<\/h2>/);
  assert.match(m.indiceHtml, /<span data-i18n="idx\.viewList">View the list<\/span> \(2\)/);
  assert.match(m.indiceHtml, /<small>3 <span data-i18n="idx\.cardsWord">cards<\/span><\/small>/);
  assert.match(m.indiceHtml, /<small>1 <span data-i18n="idx\.cardWord">card<\/span><\/small>/);
  // Sem Sobre (Gundam Carddass): a CollectionPage em inglês.
  const g = metaDoJogo(GCD, sets, null, "en", TEXTOS_CASCA_EN);
  assert.equal(g.titulo, "Gundam Carddass — sets and cards | Sleevu");
  assert.equal(g.desc, "All 2 Gundam Carddass sets, from 2005 to 2007, each with its card list. Track prices and your collection progress on Sleevu, for free.");
  const gld = JSON.parse(g.jsonLd.replace(/^<script[^>]*>|<\/script>$/g, ""));
  assert.equal(gld["@type"], "CollectionPage");
  assert.equal(gld.inLanguage, "en");
  assert.equal(gld.mainEntity.name, "Gundam Carddass sets");
  assert.equal(metaDoJogo(GCD, sets.slice(0, 1), null, "en").desc, "The Gundam Carddass set, with its card list. Track prices and your collection progress on Sleevu, for free.");
  assert.equal(metaDoJogo(GCD, [], null, "en").desc, "Gundam Carddass sets and cards on Sleevu: track prices and your collection progress, for free.");
  // O português de sempre não muda (e não leva tituloPt).
  const pt = metaDoJogo(NDC, sets, SOBRE_NDC);
  assert.equal(pt.lang, "pt");
  assert.equal(pt.desc, SOBRE_NDC.resumo.pt);
  assert.equal(pt.tituloPt, undefined);
  assert.match(pt.indiceHtml, /Todos os sets de/);
});

test("tela do set em inglês: título, descrição honesta, sem hreflang, trilha e índice em inglês", () => {
  const slugs = slugsDasCartas(CARTAS);
  const p = pecasDoSet({ jogo: NDC, slug: "narutimate", nome: SET, cartas: CARTAS, slugs, lang: "en", textos: TEXTOS_CASCA_EN });
  assert.equal(p.lang, "en");
  assert.equal(p.titulo, `${SET} (2005) | Sleevu`);
  assert.ok(p.tituloPt && p.tituloEs, "pt e es vão nos atributos do <title>");
  // 2 de 3 impressas: "catalogued", nunca "complete list".
  assert.equal(p.desc, `The 2 catalogued cards of the ${SET} set of Naruto Data Carddass, released on March 1, 2005. See images, numbers and rarities and build your collection on Sleevu.`);
  assert.deepEqual(p.alternates, [], "a -en vira 301: hreflang pra ela seria pra um redirecionamento");
  assert.equal(p.canonical, "https://sleevu.app/games/naruto-data-carddass/narutimate");
  assert.match(p.corpoHtml, /<h2><span data-i18n="idx\.cardsOf">All cards of<\/span> Narutimate/);
  assert.match(p.corpoHtml, /<span data-i18n="idx\.viewList">View the list<\/span> \(2\)/);
  const cabeca = cabecaDaRota(p, { caminho: "/games/naruto-data-carddass/narutimate" });
  assert.doesNotMatch(cabeca, /hreflang/);
  const lds = [...cabeca.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((x) => JSON.parse(x[1]));
  const trilha = lds.find((x) => x["@type"] === "BreadcrumbList");
  assert.equal(trilha.itemListElement[0].name, "Games");
  // A página em português (a de um jogo que saísse da lista) segue com o
  // hreflang pra -en.
  const pk = pecasDoSet({ jogo: jogoDaUrl("pokemon-carddass"), slug: "x", nome: "X", cartas: CARTAS, slugs });
  assert.equal(pk.lang, "pt");
  assert.equal(pk.alternates.length, 3);
});

test("\"lista completa\" só com todas as cartas impressas, nos dois idiomas", () => {
  assert.equal(listaCompleta(3, 3), true);
  assert.equal(listaCompleta(4, 3), true, "variantes a mais não desfazem o completo");
  assert.equal(listaCompleta(2, 3), false);
  assert.equal(listaCompleta(5, 0), false, "sem total impresso não dá pra dizer que é completa");
  assert.equal(listaCompleta(5, undefined), false);
  const fim = ["X", "Game", "March 1, 2005"];
  assert.match(SET_L10N.en.desc(3, ...fim, 3), /^Complete list of all 3 cards in the X set of Game/);
  assert.match(SET_L10N.en.desc(2, ...fim, 3), /^The 2 catalogued cards of the X set of Game/);
  assert.match(SET_L10N.en.desc(5, ...fim, 0), /^The 5 catalogued cards of the X set/);
  assert.match(SET_L10N.en.desc(1, ...fim, 1), /^The only card in the X set/);
  assert.match(SET_L10N.en.desc(1, ...fim, 9), /^The only catalogued card of the X set/);
  assert.match(SET_L10N.pt.desc(3, "X", "Jogo", "1 de março de 2005", 3), /^Lista completa das 3 cartas/);
  assert.match(SET_L10N.pt.desc(2, "X", "Jogo", "1 de março de 2005", 3), /^As 2 cartas catalogadas/);
  assert.match(SET_L10N.pt.desc(1, "X", "Jogo", "1 de março de 2005", 9), /^A única carta catalogada/);
  // A prévia do /detail (functions/detail.js) usa a mesma régua, em inglês.
  assert.match(ler("functions", "detail.js"), /L\.desc\(Number\(total\) \|\| 0, setNome, jogo\.nome, L\.fmtDate\(lancamento\), Number\(impresso\) \|\| 0\)/);
});

test("tela da carta em inglês: descrição, ficha, texto e trilha; pt e es em <template>", () => {
  const slugs = slugsDasCartas(CARTAS);
  const c = pecasDaCarta({ card: CARTAS[0], jogo: NDC, set: { slug: "narutimate", nome: SET }, cartas: CARTAS, slugs, preco: 0, lang: "en" });
  assert.equal(c.lang, "en");
  assert.equal(c.titulo, "Naruto Uzumaki DNP-001/3 · Naruto Data Carddass | Sleevu");
  assert.equal(c.desc, `Naruto Uzumaki DNP-001/3, Japanese edition, from the ${SET} set of Naruto Data Carddass. See the image, track the price and add it to your collection for free on Sleevu.`);
  assert.match(c.corpoHtml, /<h2>About this card: Naruto Uzumaki DNP-001\/3<\/h2>/);
  assert.match(c.corpoHtml, /<h3>Card details<\/h3>/);
  assert.match(c.corpoHtml, /<dt>Language<\/dt><dd>Japanese<\/dd>/);
  assert.match(c.corpoHtml, /<dt>Set release<\/dt><dd>March 1, 2005<\/dd>/);
  assert.match(c.corpoHtml, new RegExp(`<h3>More cards from ${SET}</h3>`));
  // O parágrafo visível em inglês, marcado com a língua; os outros dois em
  // <template> (o popup e o leitor em outro idioma trocam, src/detail.js).
  assert.match(c.corpoHtml, /<p class="seo-carta-texto" data-lingua="en">Naruto Uzumaki is a card from the Japanese edition/);
  assert.match(c.corpoHtml, /<template data-texto-carta="pt">Naruto Uzumaki é uma carta/);
  assert.match(c.corpoHtml, /<template data-texto-carta="es">Naruto Uzumaki es una carta/);
  assert.doesNotMatch(c.corpoHtml, /<template data-texto-carta="en">/);
  const visivel = semTags(c.corpoHtml.replace(/<template[\s\S]*?<\/template>/g, ""));
  assert.doesNotMatch(visivel, /\b(Sobre esta carta|Ficha técnica|Japonês|Lançamento do set|Veja o set)\b/, visivel);
  const trilha = cabecaDaRota(c, { caminho: "/games/naruto-data-carddass/narutimate/naruto-uzumaki-dnp-001-jp" });
  assert.match(trilha, /"name":"Games"/);
  // Em português segue como era: parágrafo sem data-lingua e o inglês em template.
  const pt = pecasDaCarta({ card: CARTAS[0], jogo: NDC, set: { slug: "narutimate", nome: SET }, cartas: CARTAS, slugs, preco: 0 });
  assert.equal(pt.lang, "pt");
  assert.match(pt.corpoHtml, /<p class="seo-carta-texto">Naruto Uzumaki é uma carta/);
  assert.match(pt.corpoHtml, /<template data-texto-carta="en">/);
  assert.match(pt.desc, /edição japonesa/);
});

test("o desempate das cartas iguais também fala inglês", () => {
  const en = { id: "a", name: "X", number: "1", language: "en", rarity: "Common" };
  const pt = { ...en, id: "a-pt", language: "pt" };
  const cn = { id: "c", name: "Y", number: "1", language: "zh-cn" };
  const hk = { ...cn, id: "c-hk", language: "zh-hk" };
  assert.equal(rotuloDoDesempate(pt, [en, pt], { lang: "en" }), "Portuguese");
  assert.equal(rotuloDoDesempate(pt, [en, pt]), "português");
  assert.equal(rotuloDoDesempate(cn, [cn, hk], { lang: "en" }), "Simplified Chinese");
  assert.equal(rotuloDoDesempate(hk, [cn, hk], { lang: "en" }), "Traditional Chinese", "zh-hk é o chinês tradicional");
  const azul = { id: "b", name: "Z", number: "1", language: "ja", color: "Blue" };
  const verde = { ...azul, id: "g", color: "Green" };
  assert.equal(rotuloDoDesempate(verde, [azul, verde], { lang: "en" }), "Green");
  assert.equal(rotuloDoDesempate(verde, [azul, verde]), "verde");
  const promo = { id: "p", name: "P", number: "1", variants: ["Normal"] };
  const rev = { ...promo, id: "p2", variants: ["Reverse"] };
  assert.equal(rotuloDoDesempate(rev, [promo, rev], { lang: "en" }), "Reverse Holo");
});

// A borda de verdade (onRequestGet), com um env.ASSETS de mentira. O 301 dos
// -en sai antes de qualquer casca ou chunk; a decoração (HTMLRewriter) não
// roda em node, e é aí que se vê a saída provisória (503).
function borda(jogo, sets, de) {
  const pedidos = [];
  const env = { ASSETS: { fetch: async (req) => {
    const url = new URL(req instanceof Request ? req.url : String(req));
    pedidos.push(url.pathname);
    if (url.pathname === `/data/game-pages/${jogo}.json`) return Response.json({ g: "x", s: sets, ...(de ? { r: de } : {}) });
    if (url.pathname.startsWith("/data/") && url.pathname.endsWith(".json")) return Response.json(CARTAS);
    if (url.pathname === "/detail.html") return new Response('<html><head><meta name="sleevu-build" content="abc12345"></head><body>casca</body></html>', { headers: { "content-type": "text/html; charset=utf-8" } });
    if (url.pathname === "/404.html") return new Response("não achou", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
    return new Response("", { status: 404 });
  } } };
  const pede = (caminho) => {
    const request = new Request(`https://sleevu.app${caminho}`);
    const path = new URL(request.url).pathname.split("/").slice(2);
    return onRequestGet({ request, env, params: { path }, waitUntil() {}, next: async () => new Response("estatica") });
  };
  return { pedidos, pede };
}
const SETS = { narutimate: { n: SET, f: ["data/naruto/sets/nrt-dc-p.json"], c: 2, d: "2005-03-01" } };

test("piloto: <set>-en leva 301 pra raiz, com a query, sem ler chunk", async () => {
  const { pedidos, pede } = borda("naruto-data-carddass", SETS);
  const r = await pede("/games/naruto-data-carddass/narutimate-en?utm_source=x");
  assert.equal(r.status, 301);
  assert.equal(r.headers.get("location"), "https://sleevu.app/games/naruto-data-carddass/narutimate?utm_source=x");
  assert.deepEqual(pedidos, ["/detail.html", "/data/game-pages/naruto-data-carddass.json"]);
  // Carta com -en no set não é a variante: segue o caminho de set que não existe.
  const c = await pede("/games/naruto-data-carddass/narutimate-en/naruto-uzumaki-dnp-001-jp");
  assert.notEqual(c.status, 301);
});

test("todo jogo: <set>-en leva 301 pra raiz (passo 3); set que mudou de jogo vai num 301 só", async () => {
  const { pede } = borda("pokemon-carddass", SETS);
  const r = await pede("/games/pokemon-carddass/narutimate-en");
  assert.equal(r.status, 301);
  assert.equal(r.headers.get("location"), "https://sleevu.app/games/pokemon-carddass/narutimate");
  // As séries do dbc que viraram jogo (jogoNovoDoSet): a -en vai direto pra
  // raiz do jogo novo, sem passar pelo -en de lá.
  const dbc = borda("dragon-ball-carddass", {});
  const s = await dbc.pede("/games/dragon-ball-carddass/dbc-sb01-1-en");
  assert.equal(s.headers.get("location"), "https://sleevu.app/games/dragon-ball-super-battle/dbc-sb01-1");
  const c = await dbc.pede("/games/dragon-ball-carddass/dbc-sb01-1/goku-1");
  assert.equal(c.headers.get("location"), "https://sleevu.app/games/dragon-ball-super-battle/dbc-sb01-1/goku-1");
});

test("piloto: set renomeado com -en vai pro nome de hoje SEM o -en (um 301 só)", async () => {
  // setRenomeado: o slug de antes é o de hoje sem o prefixo ganho.
  const sets = { "st-01-card-battle-promos": SETS.narutimate };
  const { pede } = borda("gundam-carddass", sets);
  const r = await pede("/games/gundam-carddass/card-battle-promos-en");
  assert.equal(r.status, 301);
  assert.equal(r.headers.get("location"), "https://sleevu.app/games/gundam-carddass/st-01-card-battle-promos");
  // Pelo de-para do build (campo r do mapa), idem.
  const dePara = borda("gundam-carddass", { "nome-novo": SETS.narutimate }, { "nome-antigo": "nome-novo" });
  const r3 = await dePara.pede("/games/gundam-carddass/nome-antigo-en");
  assert.equal(r3.headers.get("location"), "https://sleevu.app/games/gundam-carddass/nome-novo");
  const pk = borda("pokemon-carddass", sets);
  const r2 = await pk.pede("/games/pokemon-carddass/card-battle-promos-en");
  assert.equal(r2.headers.get("location"), "https://sleevu.app/games/pokemon-carddass/st-01-card-battle-promos");
});

test("piloto: se a decoração falha, a tela sai provisória (503 + Retry-After), nunca 200 com a casca", async () => {
  // Em node não há HTMLRewriter: a decoração quebra, como quebraria na borda
  // com um erro passageiro.
  assert.equal(typeof globalThis.HTMLRewriter, "undefined");
  const { pede } = borda("naruto-data-carddass", SETS);
  const r = await pede("/games/naruto-data-carddass/narutimate");
  assert.equal(r.status, 503);
  assert.equal(r.headers.get("retry-after"), "3600");
  assert.equal(provisoria(new Response("x", { status: 404 })).status, 404, "erro de verdade fica como é");
});

test("/set/<slug>-en antigo vai direto pra raiz", () => {
  const mapa = { narutimate: "naruto-data-carddass/narutimate", "base-set": "pokemon-carddass/base-set" };
  assert.equal(destinoDoSetAntigo(mapa, "narutimate-en"), "/games/naruto-data-carddass/narutimate");
  assert.equal(destinoDoSetAntigo(mapa, "narutimate"), "/games/naruto-data-carddass/narutimate");
  assert.equal(destinoDoSetAntigo(mapa, "base-set-en"), "/games/pokemon-carddass/base-set");
});

test("prerender: a -en não é escrita nem entra no sitemap; o mapa da prévia leva o total impresso; as estáticas em inglês", () => {
  const pre = ler("scripts", "prerender-catalog.mjs");
  assert.match(pre, /const IDIOMA_ESTATICA = "en";/);
  assert.match(pre, /const LANG_ESTATICA = LOCALE_ESTATICA\[IDIOMA_ESTATICA\];/);
  assert.equal((pre.match(/<html lang="\$\{LANG_ESTATICA\}" data-idioma-fixo data-traduzivel[^>]*>/g) || []).length, 3, "/games, artista e deck");
  assert.doesNotMatch(pre, /<html lang="pt-BR"/);
  assert.match(pre, /\["sitemap-sets-en\.xml", setPages\.filter\(\(s\) => idiomaDoJogo\(s\.url\) !== "en"\)/);
  assert.match(pre, /if \(idiomaDoJogo\(page\.url\) === "en"\) continue;\n\s*const dir = join\(GAMES_DIR, page\.url\);/);
  assert.match(pre, /cardsForLang\(page\.cards, "pt"\)\.length, data, Number\(page\.rep\.setTotal\) \|\| 0\]/);
});

test("o leitor em outro idioma: o Sobre do idioma do HTML some até o redesenho, e o popup acha o texto visível", () => {
  const css = ler("styles.css");
  assert.match(css, /html:not\(\[lang\^="pt"\]\) \.sx-sobre\[data-idioma="pt"\],\nhtml:not\(\[lang\^="en"\]\) \.sx-sobre\[data-idioma="en"\] \{ visibility: hidden; \}/);
  const det = ler("src", "detail.js");
  assert.match(det, /aVista\.getAttribute\("data-lingua"\) \|\| "pt"\) === lingua \? aVista : null/);
});

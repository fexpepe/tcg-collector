// A árvore /games (2026-09-30). O porquê da estrutura e o registro dos jogos
// estão em functions/_lib/jogos.js; o nome de cada carta no endereço, em
// functions/_lib/slug-carta.js.
//
// UMA Function pra árvore inteira, e não uma por nível: a Cloudflare aciona
// Function por prefixo (/games/*) de qualquer jeito, porque o _routes.json não
// sabe dizer "só o 2º nível". Então esta decide o que cada endereço é:
//   /games                       -> página estática games.html (next())
//   /games/<jogo>                -> a tela de Sets do jogo: o sets.html com a
//                                   vitrine, mais título, descrição, canonical
//                                   e índice de sets DO JOGO
//   /games/<jogo>/<set>          -> a tela do set do APP (detail.html), com
//                                   título, JSON-LD e índice de cartas DO SET
//                                   (2026-10-01; antes era uma página estática
//                                   à parte, e o app seguia em /detail?…)
//   /games/<jogo>/<set>-en       -> 301 pra raiz, que já é em inglês (os
//                                   jogos de JOGOS_RAIZ_EN, todos desde
//                                   2026-12-04). Jogo que saísse da lista
//                                   voltaria a servir a variante estática
//                                   do prerender (next())
//   /games/<jogo>/<set>/<carta>  -> a mesma casca, com a CARTA como página
//                                   (2026-10-13) e o SEO da carta
//   /games/<jogo>/_id/<id>?setName=  -> 301 pra página da carta (é o link
//                                   que o "compartilhar" do app gera: o app
//                                   sabe o id e o set, não o nome no endereço;
//                                   ?set= não, que o robots.txt barra)
//   /games/<apelido>/…           -> 301 pro endereço oficial (/games/swu)
//   set ou carta que mudou de    -> 301 pro endereço de hoje (o total do set
//   endereço                        cresceu, o set ganhou ou perdeu prefixo no
//                                   nome, a carta foi pra outro set…; ver
//                                   cartaParecida, setRenomeado, setDoDePara
//                                   e cartaQueMudouDeSet)
//   o resto                      -> 404 de verdade
//
// As páginas estáticas passarem por aqui custa uma execução de Function por
// visita (a conta é Workers Paid desde 10/09/2026).
import { buscaPagina, comVitrine } from "../_vitrine-csp.js";
import { jogoDaUrl, urlOficial, urlDaLinha, jogoNovoDoSet, idiomaDoJogo } from "../_lib/jogos.js";
import { slugify, slugsDasCartas, cartasDoSet, cartaParecida } from "../_lib/slug-carta.js";
import { cartaDeHoje } from "../_lib/aposentados.js";
import { pecasDaCarta, precoDeReferencia, escapeHtml, escapeAttr, ORIGEM } from "../_lib/pagina-carta.js";
import { pecasDoSet } from "../_lib/pagina-set.js";
import { verLista, nCartas, fixo } from "../_lib/indices.js";
import { decoraApp, tituloDaTela } from "../_lib/decora-app.js";
import { traduzCasca } from "../_lib/casca-en.js";
import { TEXTOS_CASCA_EN } from "../_lib/casca-en-textos.js";
import { naoAchou, redireciona, jsonDoSite, jsonDoSiteOuFalha, daBorda, guardaNaBorda, hasOwn, setRenomeado, setDoDePara, setAposentado } from "../_lib/borda.js";
import { jsonLdSeguro } from "../_lib/json-ld.js";
import { basePricingId } from "../api/_search-sql.js";
// O "Sobre" dos jogos vintage: o MESMO renderizador que o navegador usa (ver o
// cabeçalho do src/sobre-jogo.js). Script clássico: pendura globalThis.SleevuSobre.
import "../../src/sobre-jogo.js";

const SOBRE = globalThis.SleevuSobre;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
// Tela decorada (set ou carta) guardada na borda por um dia: o catálogo e os
// preços mudam no build diário, e a chave do cache leva o id do build (ver
// telaDoSet).
const BORDA_S = 86400;

// O que o endereço é. Pura: tests/games-rota.test.mjs cobre cada caso.
// `caminho` é o context.params.path (array de segmentos; vazio em /games);
// `busca`, a query (só o ?line= da tela do jogo pesa aqui).
// Redirecionamento com `busca` leva aquela query no lugar da que veio.
export function decideRota(caminho, pathname, busca = "") {
  const segs = (Array.isArray(caminho) ? caminho : [caminho]).map((s) => String(s == null ? "" : s)).filter(Boolean);
  if (!segs.length) return { tipo: "estatica" };
  if (segs.length > 3) return { tipo: "404" };
  // Barra no fim duplica o endereço (/games/pokemon e /games/pokemon/). Se
  // o endereço sem a barra também redireciona (apelido, ?line=), vai direto
  // pro destino final: um salto só.
  if (/\/$/.test(String(pathname || ""))) {
    const semBarra = decideRota(segs, `/games/${segs.join("/")}`, busca);
    return semBarra.tipo === "redirect" ? semBarra : { tipo: "redirect", destino: `/games/${segs.join("/")}` };
  }
  const [bruto, ...resto] = segs;
  const oficial = jogoDaUrl(bruto) ? bruto : urlOficial(bruto);
  if (!oficial) return { tipo: "404" };
  const jogo = jogoDaUrl(oficial);
  // ?line= na tela do jogo (/games/naruto?line=nrt-dc: link de quando a linha
  // era filtro do ?game=). Ia pro jogo principal com o ?line= junto, e a tela
  // apaga o ?line= no /games/<jogo> (src/game.js, detectGame): a linha se
  // perdia e o robô fazia dois saltos (SEO-011, 2026-12-04). A linha que o
  // registro conhece leva pro endereço dela, sem o ?line= e o ?game= (que a
  // tela apagaria); a que ele não conhece segue o caminho de sempre.
  if (!resto.length) {
    const q = new URLSearchParams(busca);
    const daLinha = urlDaLinha(jogo.game, q.get("line"));
    if (daLinha && daLinha !== bruto) {
      q.delete("line");
      q.delete("game");
      const sobra = q.toString();
      return { tipo: "redirect", destino: `/games/${daLinha}`, busca: sobra ? `?${sobra}` : "" };
    }
  }
  // Apelido (/games/swu) ou maiúscula (/games/Pokemon): 301 pro oficial. O
  // resto do caminho vai junto, com os slugs em minúsculo (o id fica como é).
  const restoOk = resto[0] === "_id" ? resto : resto.map((s) => s.toLowerCase());
  if (oficial !== bruto || restoOk.some((s, i) => s !== resto[i])) {
    return { tipo: "redirect", destino: `/games/${[oficial, ...restoOk].join("/")}` };
  }
  if (!resto.length) return { tipo: "jogo", jogo };
  if (resto.length === 1) {
    // /set/x.html sempre levou pro endereço limpo (o Pages faz isso com todo
    // .html); aqui a Function responde antes dele, então faz igual.
    const semHtml = resto[0].replace(/\.html$/, "");
    if (semHtml !== resto[0] && SLUG.test(semHtml)) return { tipo: "redirect", destino: `/games/${oficial}/${semHtml}` };
    // Set do app ou a variante -en estática: quem sabe é o mapa do jogo (um
    // set cujo nome termine em "-en" não pode virar a variante de outro).
    return SLUG.test(resto[0]) ? { tipo: "set", jogo, set: resto[0] } : { tipo: "404" };
  }
  if (resto[0] === "_id") return ID.test(resto[1]) ? { tipo: "id", jogo, id: resto[1] } : { tipo: "404" };
  if (!SLUG.test(resto[0]) || !SLUG.test(resto[1])) return { tipo: "404" };
  return { tipo: "carta", jogo, set: resto[0], carta: resto[1] };
}

// ── Tela de Sets do jogo ────────────────────────────────────────────────────
// Sets do mapa do build, mais novos primeiro (é a ordem em que a pessoa
// procura), com o nome como desempate.
export function listaDeSets(mapa) {
  const s = (mapa && mapa.s) || {};
  return Object.keys(s).map((slug) => ({ slug, nome: s[slug].n, cartas: s[slug].c || 0, data: s[slug].d || "" }))
    .sort((a, b) => String(b.data).localeCompare(String(a.data)) || a.nome.localeCompare(b.nome));
}

// Título, descrição, canonical e o índice de sets em HTML. O índice é o que o
// robô que não roda JS encontra (a grade da tela é desenhada no navegador), e
// é por ele que a página do jogo linka as páginas de set. Fica recolhido num
// <details> pra não competir com a grade.
// Com JS, ele espera a grade (html[data-game] + grade vazia = escondido): antes
// dela ficava na primeira dobra e descia quando os sets chegavam — CLS de 0,8
// no celular (2026-10-03, docs/PLANO-TECNICO.md S3). O robô sem JS não tem o
// data-game e vê o índice como sempre. data-indice-jogo deixa o app.js
// tirar o índice se uma cópia guardada chegar pra OUTRO jogo (o service
// worker guarda cada /games/<jogo> na entrada dele; é só uma garantia).
//
// Jogo vintage com "Sobre" (data/sobre/<url>.json, `sobre` aqui): o bloco vai
// pro HTML no idioma da página (sobreHtml, antes da contagem de sets), com o
// JSON-LD do jogo (jsonLd), e o título e a descrição passam a falar da
// história. A descrição é o resumo do bloco: é o texto que diz o que o jogo
// FOI, e o Google mostra.
//
// O IDIOMA da página (2026-12-03, passo 2 da troca de público): português, ou
// inglês nos jogos de JOGOS_RAIZ_EN (jogos.js). É o idioma do <html>, do
// título, da descrição, do "Sobre", do JSON-LD e do índice, ou seja, o que o
// robô lê. Os outros dois idiomas vão como tradução: o título em
// data-titulo-<idioma> (src/app.js) e o resto pelo cliente, como sempre.
// `textos`: a tabela do inglês da casca (TEXTOS_CASCA_EN), pros índices.
const TEXTOS_DO_JOGO = {
  pt: {
    completo: "história, sets e cartas", curto: "sets e cartas",
    umSet: (j) => `O set de ${j}, com a lista de cartas. Acompanhe preços e o progresso da sua coleção no Sleevu, grátis.`,
    nSets: (n, j, de, ate) => `Todos os ${n} sets de ${j}${de ? `, de ${de} a ${ate}` : ""}, com a lista de cartas de cada um. Acompanhe preços e o progresso da sua coleção no Sleevu, grátis.`,
    semSets: (j) => `Sets e cartas de ${j} no Sleevu: acompanhe preços e o progresso da sua coleção, grátis.`,
    colecao: (j) => `${j} — sets e cartas`,
    lista: (j) => `Sets de ${j}`,
    inLanguage: "pt-BR"
  },
  en: {
    completo: "history, sets and cards", curto: "sets and cards",
    umSet: (j) => `The ${j} set, with its card list. Track prices and your collection progress on Sleevu, for free.`,
    nSets: (n, j, de, ate) => `All ${n} ${j} sets${de ? `, from ${de} to ${ate}` : ""}, each with its card list. Track prices and your collection progress on Sleevu, for free.`,
    semSets: (j) => `${j} sets and cards on Sleevu: track prices and your collection progress, for free.`,
    colecao: (j) => `${j} — sets and cards`,
    lista: (j) => `${j} sets`,
    inLanguage: "en"
  },
  es: { completo: "historia, sets y cartas", curto: "sets y cartas" }
};
export function metaDoJogo(jogo, sets, sobre, lang = "pt", textos = null) {
  const n = sets.length;
  const L = TEXTOS_DO_JOGO[lang] || TEXTOS_DO_JOGO.pt;
  const idioma = L === TEXTOS_DO_JOGO.en ? "en" : "pt";
  // O título nos três idiomas (2026-11-22): o <title> do HTML é o do idioma da
  // página (o que o robô lê); os outros dois vão em data-titulo-<idioma> do
  // <title> e o cliente os põe no document.title de quem lê noutro idioma
  // (src/app.js). Mesma régua de 65 caracteres e mesma ordem de queda em cada.
  const tituloEm = (l) => {
    const { completo, curto } = TEXTOS_DO_JOGO[l];
    const t = sobre ? `${jogo.nome} — ${completo} | Sleevu` : `${jogo.nome} — ${curto} | Sleevu`;
    if (t.length <= 65) return t;
    const c = `${jogo.nome} — ${curto} | Sleevu`;
    return c.length <= 65 ? c : `${jogo.nome} | Sleevu`;
  };
  const titulos = { pt: tituloEm("pt"), en: tituloEm("en"), es: tituloEm("es") };
  const titulo = titulos[idioma];
  const anos = sets.map((s) => String(s.data).slice(0, 4)).filter((a) => /^\d{4}$/.test(a)).sort();
  const varios = anos.length > 1 && anos[0] !== anos[anos.length - 1];
  const resumo = sobre ? String(SOBRE.tx(sobre.resumo, idioma) || "").trim() : "";
  const desc = resumo
    ? resumo
    : n === 1
    ? L.umSet(jogo.nome)
    : n
    ? L.nSets(n, jogo.nome, varios ? anos[0] : "", varios ? anos[anos.length - 1] : "")
    : L.semSets(jogo.nome);
  const canonical = `${ORIGEM}/games/${jogo.url}`;
  const sobreHtml = sobre ? SOBRE.html(sobre, idioma) : "";
  // Jogo sem "Sobre" (os modernos, 2026-11-14): uma CollectionPage que diz
  // de que jogo é a página e quantos sets ela lista. Sem isso, a página do
  // Pokémon (3.500 palavras no HTML) não dizia a robô nenhum que é do jogo
  // "Pokémon TCG", e busca e IA ligam página a assunto por essa entidade.
  const ld = sobre ? SOBRE.jsonLd(sobre, canonical, idioma) : {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: L.colecao(jogo.nome),
    url: canonical,
    description: desc,
    inLanguage: L.inLanguage,
    about: { "@type": "Game", name: jogo.nome },
    isPartOf: { "@type": "WebSite", name: "Sleevu", url: `${ORIGEM}/` },
    ...(n ? { mainEntity: { "@type": "ItemList", name: L.lista(jogo.nome), numberOfItems: n } } : {})
  };
  const jsonLd = `<script type="application/ld+json">${jsonLdSeguro(ld)}</script>`;
  // Trilha Jogos > jogo, a mesma régua da tela do set e da carta
  // (pagina-set.js, pagina-carta.js): o Google troca a URL crua do resultado
  // por ela. Faltava só aqui (SEO-023, 2026-12-04). Num <script> à parte, como
  // nas outras telas, pra não mexer no grafo do jogo.
  const trilhaLd = `<script type="application/ld+json">${jsonLdSeguro({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: idioma === "en" ? "Games" : "Jogos", item: `${ORIGEM}/games` },
      { "@type": "ListItem", position: 2, name: jogo.nome, item: canonical }
    ]
  })}</script>`;
  // Só a tabela do idioma da página: em português, os textos fixos de sempre.
  const fixos = idioma === "en" ? textos : null;
  const indiceHtml = n ? `<section class="jogo-indice" data-indice-jogo="${escapeAttr(jogo.url)}">
        <style>html[data-game] #cardGrid:empty~.jogo-indice{display:none}.jogo-indice{margin:40px 0 8px}.jogo-indice h2{font-size:1.05rem;margin:0 0 8px}.jogo-indice summary{cursor:pointer;color:var(--muted,#9ba4b3)}.jogo-indice ul{list-style:none;padding:0;margin:12px 0 0;columns:3 220px;column-gap:24px}.jogo-indice li{margin:0 0 6px;break-inside:avoid}.jogo-indice a{color:var(--accent-ink,#f37272);text-decoration:none}.jogo-indice small{color:var(--muted,#9ba4b3)}</style>
        <h2>${fixo("idx.setsOf", fixos)} ${escapeHtml(jogo.nome)}</h2>
        <details><summary>${verLista(n, fixos)}</summary><ul>${sets.map((s) =>
          `<li><a href="/games/${escapeAttr(jogo.url)}/${escapeAttr(s.slug)}">${escapeHtml(s.nome)}</a>${s.cartas ? ` <small>${nCartas(Number(s.cartas), fixos)}</small>` : ""}</li>`).join("")}</ul></details>
      </section>` : "";
  // Os títulos que vão nos atributos: os dos idiomas que NÃO são o da página.
  const outros = Object.fromEntries(Object.entries(titulos).filter(([l]) => l !== idioma)
    .map(([l, t]) => [`titulo${l[0].toUpperCase()}${l.slice(1)}`, t]));
  return { lang: idioma, titulo, ...outros, desc, canonical, ogTitulo: `${jogo.nome} — Sleevu`, indiceHtml, sobreHtml, jsonLd, trilhaLd };
}

const atributo = (nome, valor) => ({ element(el) { el.setAttribute(nome, valor); } });

// O 1º nível da trilha (o "Jogos" → hub do sets.html) vira "Vintage" →
// /vintage na tela de um jogo vintage (2026-12-09, pedido do Fernando): a
// lista de onde a pessoa veio, que o hub não mostra. O shared.js monta o
// mesmo (setCrumbs); aqui é pra tela não piscar de um pro outro antes do JS,
// e pro robô sem JS ler o link certo. "Vintage" é igual nos três idiomas.
export const SELETOR_RAIZ_DA_TRILHA = 'nav.crumbs > a[data-i18n="nav.games"]';
export const raizVintage = { element(el) {
  el.setAttribute("href", "vintage");
  el.setAttribute("data-i18n", "hub.vintage");
  el.setInnerContent("Vintage");
} };

async function telaDoJogo(context, jogo) {
  const { env, request } = context;
  try {
    // O "Sobre" só de quem tem (SOBRE.tem): os outros jogos não pagam o pedido.
    // Sem o arquivo (null), a tela sai como a dos modernos.
    const [casca, mapa, sobre] = await Promise.all([
      buscaPagina(env, request, "/sets.html"),
      // Mapa ou Sobre que falhou (não o que não existe) lança: o catch dá 503.
      jsonDoSiteOuFalha(env, request, `/data/game-pages/${jogo.url}.json`),
      SOBRE.tem(jogo.url) ? jsonDoSiteOuFalha(env, request, `/data/sobre/${jogo.url}.json`) : null
    ]);
    const lang = idiomaDoJogo(jogo);
    const meta = metaDoJogo(jogo, listaDeSets(mapa), sobre, lang, TEXTOS_CASCA_EN);
    let rw = new HTMLRewriter()
      // O <title> da tela vem com data-i18n: sem tirar o atributo, a tradução do
      // cliente trocava o título do jogo por "Sets - Sleevu" (o mesmo cuidado do
      // functions/detail.js). O tituloDaTela (decora-app.js) tira o atributo, põe
      // o título do idioma da página no texto e os outros em data-titulo-<idioma>.
      .on("title", tituloDaTela(meta))
      .on('meta[name="description"]', atributo("content", meta.desc))
      .on('link[rel="canonical"]', atributo("href", meta.canonical))
      .on('meta[property="og:url"]', atributo("content", meta.canonical))
      .on('meta[property="og:title"]', atributo("content", meta.ogTitulo))
      .on('meta[property="og:description"]', atributo("content", meta.desc))
      .on('meta[name="twitter:title"]', atributo("content", meta.ogTitulo))
      .on('meta[name="twitter:description"]', atributo("content", meta.desc))
      // O nome do jogo no H1 já no HTML, como TEXTO (2026-11-16): sem esperar o
      // JS, a tela não pisca de "Sets" pra "Star Wars: Unlimited Sets", e o
      // robô lê "Star Wars: Unlimited Sets" (até aqui era um data-game que o
      // CSS desenhava, e o h1 de toda tela de jogo era "Sets" pra busca).
      .on(".page-head h1 .h1-jogo", { element(el) { el.setInnerContent(jogo.nome); el.removeAttribute("hidden"); } })
      // O "Sobre" entra logo acima da contagem de sets: é o topo da tela, no
      // lugar do destaque do "Último set" (que o app.js não desenha nesses jogos).
      .on("section.results-header", { element(el) { if (meta.sobreHtml) el.before(meta.sobreHtml, { html: true }); } })
      .on("head", { element(el) { if (meta.jsonLd) el.append(meta.jsonLd + (meta.trilhaLd || ""), { html: true }); } })
      .on("main", { element(el) { if (meta.indiceHtml) el.append(meta.indiceHtml, { html: true }); } });
    // Jogo vintage: a trilha começa em "Vintage" (antes do traduzCasca, que
    // então não acha a chave na tabela dele e deixa o texto).
    if (jogo.vintage) rw = rw.on(SELETOR_RAIZ_DA_TRILHA, raizVintage);
    // Jogo com o endereço em inglês (JOGOS_RAIZ_EN): o <html lang> e o texto
    // de interface da casca também (casca-en.js). Depois dos manipuladores de
    // cima: o do <title> tira o data-i18n antes.
    if (lang === "en") rw = traduzCasca(rw.on("html", atributo("lang", "en")), TEXTOS_CASCA_EN, jogo.nome);
    return comVitrine(rw.transform(casca), request);
  } catch (e) {
    // A tela sem os dados do jogo continua funcionando: o game.js lê o jogo do
    // endereço.
    return provisoria(await env.ASSETS.fetch(new URL("/sets.html", request.url)));
  }
}

// A casca crua num endereço indexado, quando a decoração falha. Ela traz o
// canonical pra /sets (e a do detail.html, noindex): com 200, um erro
// passageiro dizia ao Google que a página do jogo, do set ou da carta não
// era pra indexar. 503 com Retry-After diz "volte depois" (2026-10-13). A
// pessoa vê a mesma tela (o navegador mostra o corpo de qualquer status, e o
// service worker, com cópia guardada, prefere a cópia num 5xx).
export function provisoria(resposta) {
  const headers = new Headers(resposta.headers);
  headers.set("retry-after", "3600");
  headers.set("cache-control", "no-store");
  return new Response(resposta.body, { status: resposta.ok ? 503 : resposta.status, headers });
}

// ── Tela do set (e da carta) ────────────────────────────────────────────────
// Build da casca: o carimbo que o deploy põe em toda página. Vai na chave do
// cache da borda, e assim, depois de um deploy, a cópia decorada do build
// anterior (que aponta arquivos com hash já apagados) deixa de ser achada.
export function buildDaCasca(html) {
  return (/<meta name="sleevu-build" content="([^"]*)"/.exec(String(html || "")) || [])[1] || "";
}

// As cartas da página do set: os chunks listados no mapa (os mesmos que o app
// baixa), filtrados pelo nome do set. `arquivo` diz de qual chunk cada carta
// veio, pra achar o preço no chunk de preço irmão. Chunk que não veio LANÇA
// (2026-12-04): o mapa o lista, então faltar é falha, e seguir sem ele dava a
// página do set com "0 cartas" e a da carta com 404 (ver jsonDoSiteOuFalha).
async function cartasDaPagina(env, request, entrada) {
  const arquivos = Array.isArray(entrada.f) ? entrada.f : [];
  const listas = await Promise.all(arquivos.map(async (f) => {
    const lista = await jsonDoSiteOuFalha(env, request, "/" + f);
    if (!Array.isArray(lista)) throw new Error(`/${f}: chunk ausente ou sem lista`);
    return lista;
  }));
  const arquivo = new Map();
  const todas = [];
  listas.forEach((lista, i) => {
    if (!Array.isArray(lista)) return;
    for (const c of lista) { arquivo.set(c, arquivos[i]); todas.push(c); }
  });
  return { cartas: cartasDoSet(todas, entrada.n), arquivo };
}

// Os preços da página: carta -> entrada do chunk de preço irmão ({ u, e, v, g })
// ou null. Desde 2026-11-11 a página da carta usa os preços das OUTRAS cartas
// do set também (a posição dela no set, ver mercadoDaCarta), então lê o chunk
// de preço de cada arquivo da página, e não só o da carta. Quase todo set é
// um arquivo só: é a mesma leitura de antes.
async function precosDaPagina(env, request, arquivo) {
  const arquivos = [...new Set(arquivo.values())];
  const tabelas = new Map(await Promise.all(arquivos.map(async (f) =>
    [f, await jsonDoSite(env, request, "/" + f.replace("/sets/", "/pricing-chunks/"))])));
  return (card) => {
    const tabela = tabelas.get(arquivo.get(card));
    if (!tabela || !card) return null;
    const id = String(card.id);
    return (hasOwn(tabela, id) ? tabela[id] : tabela[basePricingId(id)]) || null;
  };
}

// Carta que mudou de SET (2026-11-02): o endereço de hoje ("<jogo>/<set>/
// <carta>", sem o /games/), ou null. Vem pronto no mapa do jogo (campo "m",
// escrito pelo prerender a partir do data/cartas-movidas.json): o
// cartaParecida só procura no set do endereço, e procurar nos outros sets
// leria um chunk a mais por set em cada 404. O prerender nunca põe ali um
// endereço que hoje é de outra carta, então a consulta vem antes de tudo.
export function cartaQueMudouDeSet(mapa, set, carta) {
  const m = mapa && mapa.m;
  const chave = `${set}/${carta}`;
  if (!m || !hasOwn(m, chave)) return null;
  const destino = String(m[chave] || "");
  return /^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/.test(destino) ? destino : null;
}

// A tela do set do app no endereço do set; com `rota.carta`, a mesma casca com
// a página da carta (o detail.js lê a rota do <meta> que vai no HTML).
// Exceção na decoração (um chunk ou mapa fora do formato, um caso que as peças
// não previram) virava a página de erro da Cloudflare (2026-10-08). A casca
// crua abre a mesma tela: o detail.js acha o set e a carta pelo endereço — a
// tela do jogo (telaDoJogo) já fazia assim. Com 503 (ver provisoria).
async function telaDoSet(context, rota) {
  try {
    return await telaDoSetDecorada(context, rota);
  } catch (e) {
    return provisoria(await context.env.ASSETS.fetch(new URL("/detail.html", context.request.url)));
  }
}
async function telaDoSetDecorada(context, rota) {
  const { env, request } = context;
  const busca = new URL(request.url).search;
  const caminho = `/games/${rota.jogo.url}/${rota.set}${rota.carta ? `/${rota.carta}` : ""}`;
  const casca = await buscaPagina(env, request, "/detail.html");
  // Só a casca inteira (200) é decorada e vai pro cache da borda. A que falhou
  // sai como veio, mas só depois do mapa: o 301 do endereço antigo não usa casca.
  const inteira = casca.status === 200;
  const cascaHtml = inteira ? await casca.text() : "";
  const chave = new Request(`${ORIGEM}${caminho}?b=${encodeURIComponent(buildDaCasca(cascaHtml) || "dev")}`);
  // Com ?setId= ou ?region= a tela baixa UMA edição do set, e o preload dos
  // arquivos (cabecaDaRota) não vale. A chave do cache não leva a query, então
  // essa resposta nem lê nem grava o cache: se a primeira visita do dia fosse
  // uma dessas, a página sem preload ficaria guardada pra todo mundo (2026-11-22).
  const estreita = /[?&](setId|region)=/.test(busca);
  // O cache ANTES do mapa do jogo (21/12/2026): a página pronta também lia o
  // mapa inteiro (135 KB o do Pokémon) só pra conferir o endereço. Só
  // página que existe entra no cache, e a chave leva o build, que é o mesmo do
  // mapa: endereço que mudou neste build nunca está guardado nela.
  const guardada = !inteira || estreita ? null : await daBorda(chave);
  if (guardada) return comVitrine(guardada, request);

  // Mapa que falhou lança (503 pelo telaDoSet); o que não existe (jogo sem
  // sets) segue null e o set dá 404, como sempre.
  const mapa = await jsonDoSiteOuFalha(env, request, `/data/game-pages/${rota.jogo.url}.json`);
  const sets = (mapa && mapa.s) || {};
  const movida = rota.carta ? cartaQueMudouDeSet(mapa, rota.set, rota.carta) : null;
  if (movida) return redireciona(request, `/games/${movida}${busca}`, 301);
  if (!hasOwn(sets, rota.set)) {
    // Set que mudou de JOGO (as séries do dbc que viraram jogo, 2026-11-13):
    // mesmo slug de set e de carta, outro /games/<jogo>. Vale pro -en também.
    // A -en vai direto pra raiz do jogo novo quando ele é em inglês: um 301
    // só, em vez de um pro -en do jogo novo e outro dali pra raiz (2026-12-04).
    const outroJogo = jogoNovoDoSet(rota.jogo.url, rota.set);
    if (outroJogo) {
      const setNoNovo = !rota.carta && /-en$/.test(rota.set) && idiomaDoJogo(outroJogo) === "en" ? rota.set.slice(0, -3) : rota.set;
      return redireciona(request, `/games/${outroJogo}/${setNoNovo}${rota.carta ? `/${rota.carta}` : ""}${busca}`, 301);
    }
    // A variante em inglês (<set>-en) é página estática do prerender. Nos
    // jogos com o endereço da raiz em inglês (JOGOS_RAIZ_EN, 2026-12-03) ela
    // não existe mais: 301 pra raiz, que é a página em inglês.
    const raizEn = idiomaDoJogo(rota.jogo) === "en";
    if (!rota.carta && /-en$/.test(rota.set) && hasOwn(sets, rota.set.slice(0, -3))) {
      return raizEn ? redireciona(request, `/games/${rota.jogo.url}/${rota.set.slice(0, -3)}${busca}`, 301) : context.next();
    }
    // Set renomeado: 301 pro nome de hoje, com a carta junto (se o nome dela
    // também mudou, o próximo pedido resolve). Primeiro o de-para do build
    // (setDoDePara), depois o prefixo ganho (setRenomeado).
    const chaves = Object.keys(sets);
    const novo = setDoDePara(mapa, rota.set) || setRenomeado(chaves, rota.set);
    if (novo) return redireciona(request, `/games/${rota.jogo.url}/${novo}${rota.carta ? `/${rota.carta}` : ""}${busca}`, 301);
    const en = !rota.carta && /^(.+)-en$/.exec(rota.set);
    const novoEn = en && (setDoDePara(mapa, en[1]) || setRenomeado(chaves, en[1]));
    if (novoEn) return redireciona(request, `/games/${rota.jogo.url}/${novoEn}${raizEn ? "" : "-en"}${busca}`, 301);
    // Set aposentado, dividido em outros (2026-12-09): a página do jogo lista
    // os de hoje. A carta dele já saiu acima, pelo cartaQueMudouDeSet.
    if (setAposentado(mapa, rota.set) || (en && setAposentado(mapa, en[1]))) {
      return redireciona(request, `/games/${rota.jogo.url}${busca}`, 301);
    }
    return naoAchou(env, request);
  }
  if (!inteira) return casca;
  const entrada = sets[rota.set];
  const { cartas, arquivo } = await cartasDaPagina(env, request, entrada);
  const slugs = slugsDasCartas(cartas);
  const lang = idiomaDoJogo(rota.jogo);
  let pecas;
  let card = null;
  if (rota.carta) {
    card = cartas.find((c) => slugs.get(String(c.id)) === rota.carta) || null;
    if (!card) {
      // Endereço de antes da carta (o total do set mudou, o nome mudou…).
      const hoje = cartaParecida(cartas, slugs, rota.carta);
      return hoje
        ? redireciona(request, `/games/${rota.jogo.url}/${rota.set}/${hoje}${busca}`, 301)
        : naoAchou(env, request);
    }
    const precoDe = await precosDaPagina(env, request, arquivo);
    const preco = precoDeReferencia(precoDe(card));
    pecas = pecasDaCarta({ card, jogo: rota.jogo, set: { slug: rota.set, nome: entrada.n }, cartas, slugs,
      preco: preco ? preco.valor : 0, moeda: preco ? preco.moeda : "USD", precoDe, lang });
  } else {
    pecas = pecasDoSet({ jogo: rota.jogo, slug: rota.set, nome: entrada.n, cartas, slugs, lang, textos: TEXTOS_CASCA_EN });
  }
  const decorada = decoraApp(new Response(cascaHtml, casca), pecas,
    { caminho, game: rota.jogo.game, nomeDoJogo: rota.jogo.nome, set: entrada.n, card: card ? String(card.id) : "", arquivos: entrada.f, estreita },
    TEXTOS_CASCA_EN);
  // Os cabeçalhos da casca trazem a CSP e o resto do _headers; o comVitrine
  // troca a CSP pela com nonce a cada resposta, por isso o que vai pro cache
  // da borda é a página ANTES dele.
  const headers = new Headers(casca.headers);
  for (const h of ["content-length", "etag", "last-modified", "content-encoding"]) headers.delete(h);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", `public, max-age=0, s-maxage=${BORDA_S}, must-revalidate`);
  const resposta = new Response(await decorada.text(), { status: 200, headers });
  if (!estreita) guardaNaBorda(context.waitUntil, chave, resposta);
  return comVitrine(resposta, request);
}

// Link de compartilhar do app: /games/<jogo>/_id/<id>?setName=<nome do set>.
// O parâmetro não é ?set=: o robots.txt barra /*?set= (filtro do Explorar), e
// o robô do X respeita o robots — o link sairia sem prévia.
async function cartaPeloId(context, rota) {
  const { env, request } = context;
  const nomeDoSet = new URL(request.url).searchParams.get("setName") || "";
  const mapa = await jsonDoSite(env, request, `/data/game-pages/${rota.jogo.url}.json`);
  // Link compartilhado antes de o set ser renomeado leva o nome antigo: o
  // slug dele é a chave do de-para.
  const achado = mapa && mapa.s
    ? Object.keys(mapa.s).find((slug) => mapa.s[slug].n === nomeDoSet) || setDoDePara(mapa, slugify(nomeDoSet))
    : null;
  const cartas = achado ? (await cartasDaPagina(env, request, mapa.s[achado])).cartas : [];
  const slug = slugsDasCartas(cartas).get(rota.id);
  if (slug) return redireciona(request, `/games/${rota.jogo.url}/${achado}/${slug}`, 301);
  // Id aposentado (2026-12-25): a carta existe com outro id, talvez em outro set.
  const hoje = mapa && await cartaDeHoje(env, request, mapa.s, rota.id, achado);
  if (hoje) return redireciona(request, `/games/${rota.jogo.url}/${hoje}`, 301);
  return redireciona(request, `/games/${rota.jogo.url}${achado ? `/${achado}` : ""}`, 302);
}

// HEAD: a mesma resposta do GET, sem o corpo. Sem isto a Function não
// respondia HEAD e o Pages caía no 404 (não há arquivo nesses endereços):
// verificador de link, monitor de uptime e robô que pergunta antes de baixar
// viam a tela do jogo e a do set como quebradas.
export async function onRequestHead(context) {
  const resposta = await onRequestGet(context);
  return new Response(null, { status: resposta.status, headers: resposta.headers });
}

export async function onRequestGet(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const rota = decideRota(params && params.path, url.pathname, url.search);
  switch (rota.tipo) {
    case "estatica": return context.next();
    case "redirect": return redireciona(request, rota.destino + (rota.busca != null ? rota.busca : url.search), 301);
    case "jogo": return telaDoJogo(context, rota.jogo);
    case "set":
    case "carta": return telaDoSet(context, rota);
    // Link de compartilhar com o mapa ou o chunk fora do ar: leva pro jogo
    // (302, passageiro), em vez de derrubar a Function.
    case "id": return cartaPeloId(context, rota).catch(() => redireciona(request, `/games/${rota.jogo.url}`, 302));
    default: return naoAchou(env, request);
  }
}

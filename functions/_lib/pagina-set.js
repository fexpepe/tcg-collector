// Página de SET no endereço /games/<jogo>/<set> (2026-10-01).
//
// O endereço é a tela do set do APP (detail.html), servida pela borda em
// functions/games/[[path]].js: é o que a pessoa vê navegando no site, o que
// ela copia da barra e o que o Google indexa, tudo no mesmo lugar. Daqui sai o
// que precisa estar no HTML antes de qualquer JS: título, descrição,
// canonical, hreflang, Open Graph, JSON-LD e o índice das cartas (os links pras
// páginas de carta, que o robô sem JS segue).
//
// A variante em inglês (/games/<jogo>/<set>-en) continua estática, gerada pelo
// prerender com os MESMOS textos: por isso o SET_L10N e as réguas de título,
// data e lista moram aqui e o prerender importa daqui.
import { cardCode } from "./card-code.js";
import { verLista, fixo } from "./indices.js";
import { ORIGEM, escapeHtml, escapeAttr, imagemDePrevia, dataNaLingua, naData, partesDaData } from "./pagina-carta.js";

// ORÇAMENTO DE TÍTULO. O Google mostra ~60-65 caracteres e corta o resto com
// "…". O NOME do set nunca é truncado (é o que a pessoa digitou); quem sai são
// as partes descritivas, da menos importante pra mais.
const TITULO_MAX = 65;
// Recebe as variantes da parte descritiva em ordem decrescente de informação e
// devolve a primeira que couber; se nenhuma couber, fica só o nome + a marca.
export function tituloSet(nome, variantes) {
  const sufixo = " | Sleevu";
  for (const v of variantes) {
    const t = `${nome} — ${v}${sufixo}`;
    if (t.length <= TITULO_MAX) return t;
  }
  return nome + sufixo;
}

// As réguas de data moram no pagina-carta.js (partesDaData): dia, só o mês
// ou só o ano, como o vintage guarda (2026-11-16).
export function fmtDatePt(iso) { return dataNaLingua(iso, "pt"); }
export function fmtDateEn(iso) { return dataNaLingua(iso, "en"); }

// A lista do set é COMPLETA? (2026-12-03.) A descrição dizia "Lista completa
// das N cartas" em todo set, e em 668 dos 3.047 o catálogo tem menos cartas
// que o total impresso (medido no build de 03/12): a frase prometia o que a
// página não tem. Completa é quando o catálogo tem, uma por número, pelo menos
// o total impresso do set (o setTotal). Sem o total impresso não dá pra saber,
// e a página não afirma. Nos dois casos o número é o de cartas na página.
export const listaCompleta = (n, total) => Number(total) > 0 && Number(n) >= Number(total);

// Textos da página de set nos DOIS idiomas (pt = o endereço sem sufixo, en =
// a variante -en, que é também o x-default do hreflang; nos jogos de
// JOGOS_RAIZ_EN, o inglês é o endereço sem sufixo, 2026-12-03).
// desc(n, nome, jogo, data, total): `total` é o impresso (setTotal), 0 se não há.
export const SET_L10N = {
  pt: {
    htmlLang: "pt-BR",
    fmtDate: fmtDatePt,
    // "lista de cartas" é o que se digita (e o que o en diz: "card list"). O
    // "cartas do set Pokémon TCG" de antes lia como se o set se chamasse
    // "Pokémon TCG" (2026-10-13).
    title: (name, gameLabel) => tituloSet(name, [`lista de cartas de ${gameLabel}`, gameLabel]),
    desc: (n, name, gameLabel, dateHuman, total) => {
      const quais = listaCompleta(n, total)
        ? (n === 1 ? "A única carta" : `Lista completa das ${n} cartas`)
        : (n === 1 ? "A única carta catalogada" : `As ${n} cartas catalogadas`);
      return `${quais} do set ${name} de ${gameLabel}${dateHuman ? `, lançado em ${dateHuman}` : ""}. Veja imagens, números e raridades e monte sua coleção no Sleevu.`;
    },
    // Sem o total impresso, sem "N cartas oficiais": o número seria o do
    // catálogo com outro nome.
    sub: (gameLabel, total, dateHuman, n) => `${gameLabel}${total ? ` · ${total} cartas oficiais` : ""}${dateHuman ? ` · lançado em ${dateHuman}` : ""} · ${n} no catálogo do Sleevu`,
    cta: "Abrir o set no Sleevu",
    othersAria: "Outros sets",
    others: (gameLabel) => `Outros sets de ${gameLabel}`,
    navAria: "Páginas",
    // Mesmo rótulo do menu do app (nav.collection). O "Minha Coleção" de antes
    // não cabia ao lado de Sets e Pokédex numa linha de celular de 360px.
    navCollection: "Coleção"
  },
  en: {
    htmlLang: "en",
    fmtDate: fmtDateEn,
    title: (name, gameLabel) => tituloSet(name, [`${gameLabel} card list`, gameLabel]),
    desc: (n, name, gameLabel, dateHuman, total) => {
      const completa = listaCompleta(n, total);
      const quais = n === 1
        ? `The only ${completa ? "" : "catalogued "}card ${completa ? "in" : "of"} the`
        : completa ? `Complete list of all ${n} cards in the` : `The ${n} catalogued cards of the`;
      // "the Base Set set": set cujo nome já termina em "Set" não ganha outro
      // (a régua da descrição da carta, em pagina-carta.js).
      return `${quais} ${name}${/\bset$/i.test(name) ? "" : " set"} of ${gameLabel}${dateHuman ? `, released ${naData(dateHuman, "en")}` : ""}. See images, numbers and rarities and build your collection on Sleevu.`;
    },
    sub: (gameLabel, total, dateHuman, n) => `${gameLabel}${total ? ` · ${total} official cards` : ""}${dateHuman ? ` · released ${dateHuman}` : ""} · ${n} in Sleevu's catalog`,
    cta: "Open this set on Sleevu",
    othersAria: "Other sets",
    others: (gameLabel) => `Other ${gameLabel} sets`,
    navAria: "Pages",
    navCollection: "Collection"
  }
};

// Ordena "4/102" < "10/102" pelo primeiro inteiro (localeCompare erraria).
export function cmpNumber(a, b) {
  const na = parseInt(String(a || "").match(/\d+/), 10);
  const nb = parseInt(String(b || "").match(/\d+/), 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return String(a).localeCompare(String(b));
}

// Uma carta por NÚMERO, na língua da variante da página. Os chunks do Pokémon
// são por idioma e a página junta as edições pelo NOME do set, então "151"
// chega com as 207 cartas em inglês MAIS as 207 em português: sem isto a lista
// repetia cada carta e anunciava "415 cartas" num set de 207.
// Preferência: a língua da página → inglês → o que houver.
export function cardsForLang(cards, lang) {
  const porNumero = new Map();
  const peso = (c) => (c.language === lang ? 0 : c.language === "en" ? 1 : 2);
  for (const c of cards) {
    // Sem número não dá pra parear impressões: entra sempre (chave própria).
    const chave = c.number ? `${c.setId || ""}|${c.number}` : `id|${c.id}`;
    const atual = porNumero.get(chave);
    if (!atual || peso(c) < peso(atual)) porNumero.set(chave, c);
  }
  return [...porNumero.values()];
}

// A carta que representa o set (logo, data, total): a primeira com logo, senão
// a primeira com data, senão a primeira. As cartas vêm em ordem de número.
export function repDoSet(cards) {
  return cards.find((c) => c.setLogo) || cards.find((c) => c.setReleaseDate) || cards[0] || {};
}

// O nome do set no TÍTULO, com o ano no vintage (2026-11-16): "本弾 特別弾
// (1997)". É assim que se procura carta antiga, e o nome sozinho, muitas vezes
// em japonês ou só "Part 3", não diz de quando é. O h1 e o resto da página
// seguem com o nome puro. O prerender da variante -en usa o mesmo.
export function nomeDoSetNoTitulo(nome, rep, jogo) {
  const ano = jogo && jogo.vintage ? (partesDaData(rep && rep.setReleaseDate) || {}).ano : "";
  return ano && !String(nome).includes(ano) ? `${nome} (${ano})` : nome;
}

// As peças da página do set, pra borda pôr na tela do app.
// jogo: a entrada do registro (functions/_lib/jogos.js); slug: o do set no
// endereço; cartas: todas as da página (as do mapa, fora as aposentadas);
// slugs: Map id -> nome da carta no endereço (slugsDasCartas).
// lang: o idioma da página, "pt" ou "en" (os jogos de JOGOS_RAIZ_EN,
// 2026-12-03); textos: a tabela do inglês da casca (TEXTOS_CASCA_EN), pro
// texto fixo do índice.
export const MAX_ITENS_LD = 300; // cartas no ItemList do JSON-LD (ver `colecao`)
export function pecasDoSet({ jogo, slug, nome, cartas, slugs, lang = "pt", textos = null }) {
  const idioma = lang === "en" ? "en" : "pt";
  const L = SET_L10N[idioma];
  const ordenadas = [...(cartas || [])].sort((a, b) => cmpNumber(a.number, b.number));
  const lista = cardsForLang(ordenadas, idioma);
  const rep = repDoSet(ordenadas);
  const total = rep.setTotal || lista.length;
  const quando = L.fmtDate(rep.setReleaseDate);
  const base = `/games/${jogo.url}/${slug}`;
  const canonical = `${ORIGEM}${base}`;
  const nomeNoTitulo = nomeDoSetNoTitulo(nome, rep, jogo);
  const titulo = L.title(nomeNoTitulo, jogo.nome);
  // O título que o cliente põe na aba de quem lê em outro idioma (2026-11-22,
  // ver atributosDoTitulo em decora-app.js). Inglês = o da página -en (o mesmo
  // SET_L10N.en que o prerender usa). Espanhol = o texto do português: "lista de
  // cartas de ..." é espanhol válido, e não há variante es do set.
  const tituloPt = SET_L10N.pt.title(nomeNoTitulo, jogo.nome);
  const titulos = idioma === "en"
    ? { tituloPt, tituloEs: tituloPt }
    : { tituloEn: SET_L10N.en.title(nomeNoTitulo, jogo.nome), tituloEs: tituloPt };
  const desc = L.desc(lista.length, nome, jogo.nome, quando, Number(rep.setTotal) || 0);
  const urlDaCarta = (c) => `${base}/${slugs.get(String(c.id))}`;
  const codigo = (c) => (c.number ? cardCode({ id: c.id, number: c.number, setTotal: c.setTotal || total }) : "");
  const rotulo = (c) => `${c.name}${codigo(c) ? ` ${codigo(c)}` : ""}`;
  const fixos = idioma === "en" ? textos : null;

  // CollectionPage com a lista (nome + endereço de cada carta). Sem a imagem de
  // cada uma, que a página estática antiga levava: aqui o JSON-LD viaja dentro
  // da tela do app, e 300 URLs de imagem pesavam no HTML de quem só quer usar.
  // As primeiras MAX_ITENS_LD cartas (2026-10-08): o JSON-LD mora no <head>, e
  // o "The List" do Magic (5,6 mil cartas) saía com 1,5 MB de HTML (176 KB em
  // brotli) antes de o navegador chegar ao corpo. O numberOfItems segue com o
  // total, e o caminho do robô até TODAS as páginas de carta é o índice no pé
  // da tela (corpoHtml, abaixo), que continua completo.
  const colecao = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${nome} — ${jogo.nome}`,
    url: canonical,
    description: desc,
    isPartOf: { "@type": "WebSite", "@id": ORIGEM + "/#website", name: "Sleevu", url: ORIGEM + "/" },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: lista.length,
      itemListElement: lista.slice(0, MAX_ITENS_LD).map((c, i) => ({ "@type": "ListItem", position: i + 1, name: rotulo(c), url: `${ORIGEM}${urlDaCarta(c)}` }))
    }
  };
  // Trilha Jogos > jogo > set: o Google troca a URL crua do resultado por ela.
  const trilha = [
    { nome: idioma === "en" ? "Games" : "Jogos", url: `${ORIGEM}/games` },
    { nome: jogo.nome, url: `${ORIGEM}/games/${jogo.url}` },
    { nome, url: canonical }
  ];
  const trilhaLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trilha.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.nome, item: t.url }))
  };

  // Com JS, ele espera a grade (html[data-game] + grade vazia = escondido) —
  // antes dela ficava na primeira dobra e descia quando as cartas chegavam
  // (CLS, 2026-10-03, docs/PLANO-TECNICO.md S3); o robô sem JS vê como sempre.
  // Índice das cartas, recolhido num <details> no pé da tela: é o caminho do
  // robô que não roda JS até as páginas de carta (a grade do app é desenhada
  // no navegador). data-indice-set deixa o detail.js tirar o índice de uma
  // cópia guardada que chegue pra OUTRO set.
  const corpoHtml = lista.length ? `<section class="set-indice" data-indice-set="${escapeAttr(base)}">
        <style>html[data-game] #detailGrid:empty~.set-indice{display:none}.set-indice{margin:40px 0 8px}.set-indice h2{font-size:1.05rem;margin:0 0 8px}.set-indice summary{cursor:pointer;color:var(--muted,#9ba4b3);min-height:44px;display:flex;align-items:center;gap:.3em}.set-indice ul{list-style:none;padding:0;margin:12px 0 0;columns:3 220px;column-gap:24px}.set-indice li{margin:0 0 6px;break-inside:avoid}.set-indice a{color:var(--accent-ink,#f37272);text-decoration:none}.set-indice small{color:var(--muted,#9ba4b3)}</style>
        <h2>${fixo("idx.cardsOf", fixos)} ${escapeHtml(nome)}</h2>
        <details><summary>${verLista(lista.length, fixos)}</summary><ul>${lista.map((c) =>
          `<li><a href="${escapeAttr(urlDaCarta(c))}">${escapeHtml(c.name)}</a>${codigo(c) ? ` <small>${escapeHtml(codigo(c))}</small>` : ""}</li>`).join("")}</ul></details>
        <p><a href="/games/${escapeAttr(jogo.url)}">${fixo("idx.setsOf", fixos)} ${escapeHtml(jogo.nome)}</a> · <a href="/games">${fixo("idx.allLists", fixos)}</a></p>
      </section>` : "";

  return {
    lang: idioma,
    titulo,
    ...titulos,
    desc,
    canonical,
    h1: nome,
    ogTitulo: `${nome} — ${jogo.nome}`,
    ogImagem: imagemDePrevia(rep.setLogo),
    // Página em inglês na raiz (JOGOS_RAIZ_EN): um endereço só, sem variante
    // pra apontar (o -en leva 301 pra cá).
    alternates: idioma === "en" ? [] : [
      { hreflang: "pt-BR", href: canonical },
      { hreflang: "en", href: `${canonical}-en` },
      // x-default = inglês: é pra onde o Google manda quem busca num idioma
      // que não temos (francês, alemão...). Era o pt, e o mesmo visitante que
      // o app abriria em inglês (theme.js, detectLang) chegava pela busca na
      // versão em português (2026-10-27). Tem que bater com o prerender-catalog.
      { hreflang: "x-default", href: `${canonical}-en` }
    ],
    jsonLds: [colecao, trilhaLd],
    corpoHtml
  };
}

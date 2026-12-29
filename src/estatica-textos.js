// Textos das páginas ESTÁTICAS do prerender (2026-12-03): a /games, a de
// artista (/artist/<slug>) e a de deck (/deck/<slug>). Elas não carregam o
// shared.js nem o i18n do app (são páginas de entrada, leves de propósito: só o
// styles.css e o theme.js), e até aqui saíam em português pra todo mundo,
// enquanto o resto do site traduz até o conteúdo. Quem chegava pelo Google com
// o navegador em inglês ou espanhol abria a única tela do site que não falava a
// língua dele.
//
// UM arquivo, dois lugares, no molde do src/sobre-jogo.js:
//   - no build, o scripts/prerender-catalog.mjs importa este arquivo e escreve
//     o texto no idioma do HTML (o que o robô lê, e o que a página mostra sem
//     JS), com as marcas data-tx* em volta;
//   - no navegador, a própria página carrega este arquivo (defer) e ele troca o
//     texto marcado pro idioma de quem lê, que o theme.js decidiu.
// Por isso é um script clássico que pendura um objeto no globalThis e só toca
// no DOM quando existe um.
//
// O ROBÔ continua vendo o idioma do HTML: o theme.js não troca o idioma dele
// (pareceRobo), então aqui nada é traduzido e o <html lang> fica como veio.
//
// Marcas (escritas pelo marca() abaixo, nunca à mão):
//   data-tx="chave"          texto do elemento
//   data-tx-aria="chave"     aria-label
//   data-tx-alt="chave"      alt da imagem
//   data-tx-v='{"n":3}'      variáveis das chaves do mesmo elemento
//   data-tx-sufixo-alt="k"   num contêiner: o alt de cada <img> dele termina
//                            com o texto da chave (", arte de X" na página de
//                            artista), e só esse final é trocado. Marcar as 120
//                            imagens uma a uma pesaria no HTML à toa.
//
// Chave com o mesmo nome de uma do i18n do app (nav.*, aria.pages) tem de ter
// o mesmo texto de lá, nos três idiomas, e as deck.zona.* o das
// decks.zone.* do src/i18n-decks.js: o tests/estatica-textos.test.mjs
// confere. (O nome é outro de propósito: a guarda 7 do check.mjs reprova
// chave do pacote de decks citada num arquivo carregado por página que não
// carrega o pacote.) Idioma novo: um bloco a mais em
// TEXTOS (chave que faltar cai no inglês, depois no português) e o mesmo passo
// a passo do docs/IDIOMAS.md.
(function (root) {
  "use strict";

  const LOCALE = { pt: "pt-BR", en: "en", es: "es" };
  const num = (l, n) => Number(n).toLocaleString(LOCALE[l] || "en");
  // Plural simples: os três idiomas de hoje só distinguem 1 de "o resto".
  const pl = (n, um, varios) => (Number(n) === 1 ? um : varios);
  const precoUsd = (v) => (v.preco ? ` — US$ ${v.preco}` : "");

  const TEXTOS = {
    pt: {
      // Cabeçalho (os mesmos textos do menu do app).
      "aria.pages": "Páginas",
      "nav.artists": "Artistas",
      "nav.sets": "Sets",
      "nav.collection": "Coleção",
      "nav.decks": "Decks",
      "nav.explore": "Explorar",
      "nav.games": "Jogos",

      // /games
      "jogos.titulo": "Catálogo de cartas TCG e listas por coleção | Sleevu",
      "jogos.h1": "Catálogo de cartas TCG e listas por coleção",
      "jogos.stats": "Cobertura e preços por jogo",
      "jogos.guide": "Como escolher um aplicativo",
      "jogos.sub": (v) => `${v.n} jogos e ${v.extra} linhas adicionais. Consulte ${num("pt", v.cards)} itens de checklist em ${num("pt", v.sets)} coleções, de Pokémon e Magic a Carddass vintage.`,
      "jogos.meta": (v, l) => `${v.sets} ${pl(v.sets, "set", "sets")} · ${num(l, v.cartas)} ${pl(v.cartas, "carta", "cartas")}`,

      // /artist/<slug>
      "artista.titulo": (v) => `Cartas ilustradas por ${v.nome} — Sleevu`,
      "artista.h1": (v) => `Cartas ilustradas por ${v.nome}`,
      "artista.meta": (v) => `${v.n} ${pl(v.n, "carta", "cartas")} · ${v.jogos}`,
      "artista.cta": "Ver no Sleevu",
      "artista.alt": (v) => `, arte de ${v.nome}`,
      "artista.mais": (v) => `E mais ${v.n} ${pl(v.n, "carta", "cartas")}`,
      "artista.verTodas": "ver todas no Sleevu",
      "artista.ondeAria": "Onde este artista aparece",
      "artista.onde": (v) => `Onde ${v.nome} aparece`,
      "artista.noJogo": (v) => `${v.jogo} · ${v.n} ${pl(v.n, "carta", "cartas")}`,

      // /deck/<slug>
      "deck.titulo": (v) => `${v.deck} — deck de ${v.jogo} (${v.n} cartas)${precoUsd(v)} | Sleevu`,
      "deck.voltar": "Decks da comunidade",
      "deck.capa": (v) => `Capa do deck ${v.nome}`,
      "deck.cartas": (v) => `${v.n} cartas`,
      "deck.por": (v) => `por @${v.autor}`,
      "deck.custo": "Custo de referência",
      "deck.cta": "Abrir no Sleevu — valor, curva de custo e copiar o deck",
      "deck.lista": "Lista de cartas",
      "deck.rodape": "Ver este deck com preços e análise no Sleevu →",
      // Zonas do deck: os rótulos das decks.zone.* do src/i18n-decks.js.
      "deck.zona.commander": "Comandante",
      "deck.zona.leader": "Líder",
      "deck.zona.hero": "Herói",
      "deck.zona.legend": "Lenda",
      "deck.zona.base": "Base",
      "deck.zona.main": "Deck",
      "deck.zona.side": "Side Deck",
      "deck.zona.extra": "Extra Deck",
      "deck.zona.egg": "Deck de Ovos",
      "deck.zona.maybe": "Talvez",
      "deck.zona.resource": "Deck de Recursos",
      "deck.zona.equipment": "Equipamento e armas",
      "deck.zona.rune": "Deck de Runas",
      "deck.zona.battlefield": "Campos de batalha",
      "deck.zona.ride": "Ride Deck",
      "deck.zona.gdeck": "Deck G",
      "deck.zona.lb": "Deck LB",
      "deck.zona.material": "Deck de Material",

      // Só o prerender usa (descrição, og e JSON-LD): o robô lê o idioma do
      // HTML, e o navegador não troca o <head>.
      "jogos.desc": (v) => `${v.n} jogos e ${v.extra} linhas adicionais. Consulte ${num("pt", v.cards)} itens de checklist em ${num("pt", v.sets)} coleções, de Pokémon e Magic a Carddass vintage.`,
      "jogos.ldNome": "Jogos de cartas colecionáveis no Sleevu",
      "artista.desc": (v) => `${v.n} ${pl(v.n, "carta ilustrada", "cartas ilustradas")} por ${v.nome} em ${v.jogos}. Veja a arte, o set de cada uma e marque as que você tem.`,
      "deck.desc": (v) => `Lista completa do deck "${v.deck}" de ${v.jogo}: ${v.top}${v.mais ? "…" : "."}${v.preco ? ` Custo de referência: US$ ${v.preco}.` : ""} Veja a curva, o que falta na sua coleção e copie pra sua conta no Sleevu.`,
      "deck.headline": (v) => `${v.deck} — deck de ${v.jogo}`
    },

    en: {
      "aria.pages": "Pages",
      "nav.artists": "Artists",
      "nav.sets": "Sets",
      "nav.collection": "Collection",
      "nav.decks": "Decks",
      "nav.explore": "Explore",
      "nav.games": "Games",

      "jogos.titulo": "TCG card lists by game and set | Sleevu",
      "jogos.h1": "TCG card lists by game and set",
      "jogos.stats": "Catalog statistics and price coverage",
      "jogos.guide": "Choosing a collection tracker",
      "jogos.sub": (v) => `${v.n} games and ${v.extra} additional lines. Browse ${num("en", v.cards)} checklist entries across ${num("en", v.sets)} sets, from Pokémon and Magic to vintage Carddass.`,
      "jogos.meta": (v, l) => `${v.sets} ${pl(v.sets, "set", "sets")} · ${num(l, v.cartas)} ${pl(v.cartas, "card", "cards")}`,

      "artista.titulo": (v) => `Cards illustrated by ${v.nome} — Sleevu`,
      "artista.h1": (v) => `Cards illustrated by ${v.nome}`,
      "artista.meta": (v) => `${v.n} ${pl(v.n, "card", "cards")} · ${v.jogos}`,
      "artista.cta": "View on Sleevu",
      "artista.alt": (v) => `, art by ${v.nome}`,
      "artista.mais": (v) => `And ${v.n} more ${pl(v.n, "card", "cards")}`,
      "artista.verTodas": "see them all on Sleevu",
      "artista.ondeAria": "Where this artist appears",
      "artista.onde": (v) => `Where ${v.nome} appears`,
      "artista.noJogo": (v) => `${v.jogo} · ${v.n} ${pl(v.n, "card", "cards")}`,

      "deck.titulo": (v) => `${v.deck} — ${v.jogo} deck (${v.n} cards)${precoUsd(v)} | Sleevu`,
      "deck.voltar": "Community decks",
      "deck.capa": (v) => `${v.nome} deck cover`,
      "deck.cartas": (v) => `${v.n} cards`,
      "deck.por": (v) => `by @${v.autor}`,
      "deck.custo": "Reference cost",
      "deck.cta": "Open on Sleevu — value, cost curve and copy the deck",
      "deck.lista": "Card list",
      "deck.rodape": "See this deck with prices and analysis on Sleevu →",
      "deck.zona.commander": "Commander",
      "deck.zona.leader": "Leader",
      "deck.zona.hero": "Hero",
      "deck.zona.legend": "Legend",
      "deck.zona.base": "Base",
      "deck.zona.main": "Deck",
      "deck.zona.side": "Side Deck",
      "deck.zona.extra": "Extra Deck",
      "deck.zona.egg": "Egg Deck",
      "deck.zona.maybe": "Maybe",
      "deck.zona.resource": "Resource Deck",
      "deck.zona.equipment": "Equipment & Weapons",
      "deck.zona.rune": "Rune Deck",
      "deck.zona.battlefield": "Battlefields",
      "deck.zona.ride": "Ride Deck",
      "deck.zona.gdeck": "G Deck",
      "deck.zona.lb": "LB Deck",
      "deck.zona.material": "Material Deck",

      "jogos.desc": (v) => `${v.n} games and ${v.extra} additional lines. Browse ${num("en", v.cards)} checklist entries across ${num("en", v.sets)} sets, from Pokémon and Magic to vintage Carddass.`,
      "jogos.ldNome": "Trading card games on Sleevu",
      "artista.desc": (v) => `${v.n} ${pl(v.n, "card", "cards")} illustrated by ${v.nome} in ${v.jogos}. See the art and the set of each one, and mark the ones you own.`,
      "deck.desc": (v) => `Full card list of the "${v.deck}" ${v.jogo} deck: ${v.top}${v.mais ? "…" : "."}${v.preco ? ` Reference cost: US$ ${v.preco}.` : ""} See the cost curve and what your collection is missing, and copy it to your account on Sleevu.`,
      "deck.headline": (v) => `${v.deck} — ${v.jogo} deck`
    },

    es: {
      "aria.pages": "Páginas",
      "nav.artists": "Artistas",
      "nav.sets": "Sets",
      "nav.collection": "Colección",
      "nav.decks": "Decks",
      "nav.explore": "Explorar",
      "nav.games": "Juegos",

      "jogos.titulo": "Catálogo de cartas TCG por juego y colección | Sleevu",
      "jogos.h1": "Catálogo de cartas TCG por juego y colección",
      "jogos.stats": "Estadísticas y precios por juego",
      "jogos.guide": "Cómo elegir una aplicación",
      "jogos.sub": (v) => `${v.n} juegos y ${v.extra} líneas adicionales. Explora ${num("es", v.cards)} entradas en ${num("es", v.sets)} colecciones, desde Pokémon y Magic hasta Carddass vintage.`,
      "jogos.meta": (v, l) => `${v.sets} ${pl(v.sets, "set", "sets")} · ${num(l, v.cartas)} ${pl(v.cartas, "carta", "cartas")}`,

      "artista.titulo": (v) => `Cartas ilustradas por ${v.nome} — Sleevu`,
      "artista.h1": (v) => `Cartas ilustradas por ${v.nome}`,
      "artista.meta": (v) => `${v.n} ${pl(v.n, "carta", "cartas")} · ${v.jogos}`,
      "artista.cta": "Ver en Sleevu",
      "artista.alt": (v) => `, arte de ${v.nome}`,
      "artista.mais": (v) => `Y ${v.n} ${pl(v.n, "carta más", "cartas más")}`,
      "artista.verTodas": "verlas todas en Sleevu",
      "artista.ondeAria": "Dónde aparece este artista",
      "artista.onde": (v) => `Dónde aparece ${v.nome}`,
      "artista.noJogo": (v) => `${v.jogo} · ${v.n} ${pl(v.n, "carta", "cartas")}`,

      "deck.titulo": (v) => `${v.deck} — deck de ${v.jogo} (${v.n} cartas)${precoUsd(v)} | Sleevu`,
      "deck.voltar": "Decks de la comunidad",
      "deck.capa": (v) => `Portada del deck ${v.nome}`,
      "deck.cartas": (v) => `${v.n} cartas`,
      "deck.por": (v) => `por @${v.autor}`,
      "deck.custo": "Costo de referencia",
      "deck.cta": "Abrir en Sleevu — valor, curva de costo y copiar el deck",
      "deck.lista": "Lista de cartas",
      "deck.rodape": "Ver este deck con precios y análisis en Sleevu →",
      "deck.zona.commander": "Comandante",
      "deck.zona.leader": "Líder",
      "deck.zona.hero": "Héroe",
      "deck.zona.legend": "Leyenda",
      "deck.zona.base": "Base",
      "deck.zona.main": "Deck",
      "deck.zona.side": "Side Deck",
      "deck.zona.extra": "Extra Deck",
      "deck.zona.egg": "Deck de Huevos",
      "deck.zona.maybe": "Quizás",
      "deck.zona.resource": "Mazo de Recursos",
      "deck.zona.equipment": "Equipo y armas",
      "deck.zona.rune": "Mazo de Runas",
      "deck.zona.battlefield": "Campos de batalla",
      "deck.zona.ride": "Ride Deck",
      "deck.zona.gdeck": "Mazo G",
      "deck.zona.lb": "Mazo LB",
      "deck.zona.material": "Mazo de Material",

      "jogos.desc": (v) => `${v.n} juegos y ${v.extra} líneas adicionales. Explora ${num("es", v.cards)} entradas en ${num("es", v.sets)} colecciones, desde Pokémon y Magic hasta Carddass vintage.`,
      "jogos.ldNome": "Juegos de cartas coleccionables en Sleevu",
      "artista.desc": (v) => `${v.n} ${pl(v.n, "carta ilustrada", "cartas ilustradas")} por ${v.nome} en ${v.jogos}. Mira el arte y el set de cada una y marca las que tienes.`,
      "deck.desc": (v) => `Lista completa del deck "${v.deck}" de ${v.jogo}: ${v.top}${v.mais ? "…" : "."}${v.preco ? ` Costo de referencia: US$ ${v.preco}.` : ""} Mira la curva y lo que le falta a tu colección, y cópialo a tu cuenta en Sleevu.`,
      "deck.headline": (v) => `${v.deck} — deck de ${v.jogo}`
    }
  };

  // Texto da chave no idioma; o que faltar cai no inglês (a versão
  // internacional do site) e por último no português. null = chave que não
  // existe em lugar nenhum: o elemento fica como veio no HTML.
  function tx(lingua, chave, vars) {
    const v = vars || {};
    const ordem = [lingua, "en", "pt"];
    for (let i = 0; i < ordem.length; i++) {
      const tabela = TEXTOS[ordem[i]];
      const t = tabela && tabela[chave];
      if (t != null) return typeof t === "function" ? t(v, ordem[i]) : t;
    }
    return null;
  }

  const escAttr = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // Atributos de marca pro prerender: marca("artista.h1", { nome }) devolve
  // ` data-tx="artista.h1" data-tx-v="{&quot;nome&quot;:…}"`. tipo: "tx" (texto),
  // "aria", "alt" ou "sufixo-alt".
  function marca(chave, vars, tipo) {
    const attr = !tipo || tipo === "tx" ? "data-tx" : `data-tx-${tipo}`;
    let s = ` ${attr}="${escAttr(chave)}"`;
    if (vars && Object.keys(vars).length) s += ` data-tx-v="${escAttr(JSON.stringify(vars))}"`;
    return s;
  }

  // Troca o texto marcado de `doc` do idioma `de` (o do HTML) pro `para`.
  function traduz(doc, para, de) {
    const vars = (el) => {
      try { return JSON.parse(el.getAttribute("data-tx-v") || "{}"); } catch (e) { return {}; }
    };
    const cada = (sel, fn) => {
      const els = doc.querySelectorAll(sel);
      for (let i = 0; i < els.length; i++) fn(els[i]);
    };
    const poe = (attr, fn) => cada(`[${attr}]`, (el) => {
      const t = tx(para, el.getAttribute(attr), vars(el));
      if (t != null) fn(el, t);
    });
    poe("data-tx", (el, t) => { el.textContent = t; });
    poe("data-tx-aria", (el, t) => { el.setAttribute("aria-label", t); });
    poe("data-tx-alt", (el, t) => { el.setAttribute("alt", t); });
    cada("[data-tx-sufixo-alt]", (caixa) => {
      const chave = caixa.getAttribute("data-tx-sufixo-alt");
      const v = vars(caixa);
      const velho = tx(de, chave, v), novo = tx(para, chave, v);
      if (!velho || novo == null || velho === novo) return;
      const imgs = caixa.querySelectorAll("img[alt]");
      for (let i = 0; i < imgs.length; i++) {
        const alt = imgs[i].getAttribute("alt");
        if (alt.slice(-velho.length) === velho) imgs[i].setAttribute("alt", alt.slice(0, -velho.length) + novo);
      }
    });
  }

  root.SleevuEstatica = { TEXTOS, LOCALE, tx, marca, traduz };

  // No navegador: o theme.js já decidiu o idioma de quem lê (SLEEVU_LANG) e,
  // se ele não é o do HTML, escondeu o texto marcado (data-i18n-espera, com
  // prazo de 3 s). Aqui o texto troca, o <html lang> passa a dizer a verdade e
  // o texto aparece. Pro robô o SLEEVU_LANG é o do HTML: nada acontece.
  if (typeof document === "undefined" || !document.documentElement) return;
  const raiz = document.documentElement;
  try {
    const doHtml = String(raiz.getAttribute("lang") || "").slice(0, 2).toLowerCase();
    const leitor = root.SLEEVU_LANG;
    if (raiz.hasAttribute("data-traduzivel") && leitor && leitor !== doHtml) {
      traduz(document, leitor, doHtml);
      raiz.setAttribute("lang", LOCALE[leitor] || leitor);
    }
  } catch (e) {
    /* tradução quebrada: fica o texto do HTML, que é uma página inteira e certa */
  } finally {
    raiz.removeAttribute("data-i18n-espera");
  }
})(typeof globalThis !== "undefined" ? globalThis : window);

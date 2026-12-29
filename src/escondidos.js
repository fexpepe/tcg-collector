// Controle dos pais (2026-12-25): some com os jogos que o responsável não
// liberou neste aparelho.
//
// Por quê: a arte de algumas cartas tem sangue, monstro ou roupa provocante, e
// a lei pede que a família tenha como evitar o que não é da idade (Lei
// 15.211/2025, art. 14, parágrafo único; ver docs/ECA-DIGITAL.md). Quem escolhe
// os jogos e o PIN é o src/responsavel.js, nas Configurações.
//
// Só é baixado por quem ligou: é o src/theme.js que escreve a tag, ANTES do
// corpo da página, pra o jogo escondido nem piscar na tela. Faz quatro coisas:
//   1. endereço de jogo escondido volta pra lista de jogos, com um aviso;
//   2. o que leva a ele some: tile, carta, deck, botão e opção de filtro (e a
//      página Vintage, quando nenhum jogo antigo foi liberado);
//   3. a busca, as mais vistas, a galeria de decks, o link recebido e o perfil
//      de outra pessoa já chegam sem ele (`embrulha`, chamado pelo shared.js),
//      então a contagem sai certa;
//   4. as telas de entrada dizem que o controle está ligado.
//
// As telas que montam a própria lista (binder, pastas, vendas…) perguntam ao
// `fora`; no binder a carta vira um cadeado, no lugar dela.
//
// NÃO mexe em dado nenhum. A carta de jogo escondido segue na coleção, na
// nuvem e no backup; só não aparece. Os números que falam da coleção inteira
// (patrimônio, Portfólio, badges) seguem contando com ela: o ponto do dia do
// histórico sai deles, e um total cortado viraria uma queda que não houve. Por
// isso também o GAME_SLUGS do shared.js fica inteiro: há módulo que regrava o
// jogo do item por ele, e uma lista cortada estragaria a coleção.
//
// O registro guarda os jogos que APARECEM, e não os escondidos: jogo novo no
// site chega escondido até o responsável liberar.
(function () {
  "use strict";

  // <regras> (tests/escondidos.test.mjs)
  // O registro do aparelho: { jogos: [jogo], urls: [endereço em /games/], vintage:
  // algum deles é de jogo antigo? }, ou null (desligado ou ilegível).
  function leRegra(texto) {
    const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : []);
    try {
      const r = JSON.parse(texto);
      const jogos = lista(r && r.jogos);
      return jogos.length ? { jogos, urls: lista(r.urls), vintage: r.vintage !== false } : null;
    } catch (e) { return null; }
  }
  // Valores que aparecem no lugar de um jogo e não são jogo: a sessão neutra e
  // os filtros "Todos" e "Vintage".
  const SEM_JOGO = ["", "hub", "all", "vintage"];
  const jogoFora = (jogo, regra) => typeof jogo === "string" && !SEM_JOGO.includes(jogo) && !regra.jogos.includes(jogo);
  // As telas que só existem no Pokémon: o endereço não diz o jogo.
  const SO_POKEMON = /^\/(pokedex|lore|trainers)(\.html)?$/;
  // O jogo de um endereço do site (URL) está escondido? Vale pro /games/<jogo> e
  // tudo abaixo dele, pro ?game= das outras telas e pro ?filter= da Coleção e do
  // Portfólio.
  function enderecoFora(u, regra) {
    const m = /^\/games\/([^/]+)/.exec(u.pathname);
    if (m) return !regra.urls.includes(m[1]);
    if (SO_POKEMON.test(u.pathname)) return jogoFora("pokemon", regra);
    if (/^\/vintage(\.html)?\/?$/.test(u.pathname)) return !regra.vintage; // abriria vazia
    return ["game", "filter"].some((p) => jogoFora(u.searchParams.get(p), regra));
  }
  // </regras>

  const CHAVE = "sleevu-responsavel-v1";
  let regra = null;
  try { regra = leRegra(localStorage.getItem(CHAVE)); } catch (e) { /* sem armazenamento */ }
  if (!regra) return;
  const fora = (jogo) => jogoFora(jogo, regra);

  // ── 1. Endereço de jogo escondido ─────────────────────────────────────────
  const BLOQUEOU = "sleevu-jogo-escondido"; // só pra lista de jogos dizer por quê
  function sai() {
    try { sessionStorage.setItem(BLOQUEOU, "1"); } catch (e) { /* abre sem o aviso */ }
    location.replace("/hub");
  }
  // O jogo em que o site abre as telas sem endereço próprio (/cards, /sets) é o
  // último visitado, e o Pokémon pra quem nunca escolheu: nenhum dos dois pode
  // ser um escondido.
  try {
    const SESSAO = "tcg-collector-game-v1", SCANNER = "tcg-scan-jogo-v1";
    if (fora(localStorage.getItem(SESSAO) || "pokemon")) localStorage.setItem(SESSAO, regra.jogos[0]);
    // O scanner também lembra o último ("*" = todos os jogos, que aqui conta como escondido).
    if (fora(localStorage.getItem(SCANNER) || "")) localStorage.removeItem(SCANNER);
  } catch (e) { /* ignora */ }
  // A página estática de um deck (/deck/<nome>) diz o jogo dela no <html>
  // (scripts/prerender-catalog.mjs): no endereço não dá pra saber.
  if (enderecoFora(new URL(location.href), regra) || fora(document.documentElement.getAttribute("data-jogo"))) sai();

  // ── 2. O que leva a um jogo escondido ─────────────────────────────────────
  const COM_JOGO = ["data-game", "data-game-accent", "data-game-filter", "data-dkc-chip", "data-meus-jogo", "data-pick-game", "data-wz-game", "data-facet-game", "data-scan-jogo-op"];
  // O <html> leva data-game e data-game-accent com o jogo da página: por isso os
  // atributos só contam nestas tags.
  const ALVOS = ["a[href]", "option[value]"].concat(COM_JOGO.flatMap((a) => ["a", "li", "article", "button"].map((tag) => `${tag}[${a}]`))).join(",");
  // O link é um pedaço do cartão (a imagem, o nome): some o cartão inteiro.
  const CARTOES = ".card-tile, .progress-row, .nov-card, .nov-linha, .nov-topo, .wish-drop-chip, tr";
  const MARCA = "data-escondido";
  const listas = new Set(); // <ul> de onde saiu tile: vazia, some com a seção

  function linkFora(a) {
    if (!/games\/|game=|filter=|pokedex|lore|trainers/.test(a.getAttribute("href"))) return false; // quase todos
    try {
      const u = new URL(a.href);
      return u.origin === location.origin && enderecoFora(u, regra);
    } catch (e) { return false; }
  }
  function caixaDe(el) {
    const cartao = el.closest(CARTOES);
    if (cartao) return cartao;
    if (el.parentElement && el.parentElement.tagName === "LI") return el.parentElement;
    // Link no meio de um texto fica: sem ele a frase perde o sentido, e quem
    // tocar cai no aviso.
    return el.tagName !== "A" || el.querySelector("img") || COM_JOGO.some((a) => el.hasAttribute(a)) ? el : null;
  }
  function avalia(el) {
    if (el.tagName === "OPTION") {
      // Só os <select> de jogo. A opção sai de verdade: o iPhone ignora
      // display:none em <option>. A escolhida fica, senão o campo mudaria sozinho.
      // O "*" é o "todos os jogos" do scanner.
      const todos = window.SLEEVU && window.SLEEVU.games;
      if ((el.value === "*" || (todos && Object.prototype.hasOwnProperty.call(todos, el.value))) && fora(el.value) && !el.selected) el.remove();
      return;
    }
    // O jogo escrito na peça vale mais que o endereço dela: o tile de um jogo
    // liberado que mudou de endereço (ver atualizaEnderecos) não some.
    const jogo = COM_JOGO.map((a) => el.getAttribute(a)).find(Boolean);
    const esconde = jogo ? fora(jogo) : el.tagName === "A" && linkFora(el);
    const caixa = caixaDe(el);
    if (!caixa) return;
    if (!esconde) {
      // Peça reaproveitada: o mesmo link passou a apontar pra um jogo liberado.
      if (caixa.hasAttribute(MARCA) && el.tagName === "A") caixa.removeAttribute(MARCA);
      return;
    }
    // Enquanto o HTML ainda chega, o tile sai de verdade: o hub.js e o
    // vintage.js montam a página (contagem, marcas) com o que encontram nela.
    if (document.readyState === "loading" && caixa.tagName === "LI") {
      if (caixa.parentElement) listas.add(caixa.parentElement);
      caixa.remove();
    } else caixa.setAttribute(MARCA, "");
  }

  const estilo = document.createElement("style");
  // Novidade que não é de um jogo só (a de um jogo escondido já some pelo link)
  // mostra carta de vários, e a imagem não diz de qual é: fica só o texto. Mês em
  // que não sobrou nota nenhuma sai com o título.
  estilo.textContent = `[${MARCA}]{display:none!important}
:is(.nov-card,.nov-topo):not(:has(a[href^="/games/"])) .nov-arte:has(.nov-carta){display:none}
.nov-mes:has([${MARCA}]):not(:has(:is(.nov-card,.nov-linha):not([${MARCA}]))){display:none}
${regra.vintage ? "" : '.hub-switch,.hub-porta,nav a[href$="vintage"]{display:none!important}'}
.esc-aviso{display:flex;align-items:center;gap:10px;min-height:44px;margin:0 0 16px;padding:8px 14px;border:1px solid var(--line);background:var(--panel);color:var(--text);font-size:14px;line-height:1.4;text-decoration:none}
.esc-aviso svg{flex:none;color:var(--muted)}
.esc-aviso span{flex:1;min-width:0}
.esc-aviso b{flex:none;font-weight:700;color:var(--accent-ink)}
.esc-bloqueio{margin:0 0 10px;color:var(--text);font-weight:700}`;
  (document.head || document.documentElement).appendChild(estilo);

  new MutationObserver((mudancas) => {
    for (const m of mudancas) {
      if (m.type === "attributes") { avalia(m.target); continue; }
      const link = m.target.closest && m.target.closest("a[href]"); // a imagem chegou depois do <a>
      if (link) avalia(link);
      for (const no of m.addedNodes) {
        if (no.nodeType !== 1) continue;
        if (no.matches(ALVOS)) avalia(no);
        no.querySelectorAll(ALVOS).forEach(avalia);
      }
    }
    poeAviso();
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });

  document.addEventListener("readystatechange", () => {
    if (document.readyState !== "interactive") return;
    listas.forEach((ul) => {
      if (ul.querySelector("li")) return;
      const secao = ul.closest("section"), titulo = ul.previousElementSibling;
      (secao || ul).setAttribute(MARCA, "");
      // Nas páginas estáticas o título é solto, logo acima da lista.
      if (!secao && titulo && /^H[2-6]$/.test(titulo.tagName)) titulo.setAttribute(MARCA, "");
    });
    listas.clear();
  });

  // ── 3. Busca, mais vistas e decks ─────────────────────────────────────────
  // Endereço de jogo muda, e jogo liberado pode ganhar uma linha nova: a tabela
  // do game.js, que as páginas estáticas não têm, mantém o registro em dia.
  function atualizaEnderecos() {
    const site = window.SLEEVU || {};
    const meus = (site.enderecos || []).filter((e) => regra.jogos.includes(e[1]));
    const urls = meus.map((e) => e[0]), vintage = meus.some((e) => site.vintageDoJogo(e[1], e[2]));
    if (!urls.length || (urls.join() === regra.urls.join() && vintage === regra.vintage)) return;
    Object.assign(regra, { urls, vintage });
    try {
      localStorage.setItem(CHAVE, JSON.stringify(Object.assign(JSON.parse(localStorage.getItem(CHAVE)), { urls, vintage })));
    } catch (e) { /* fica pra próxima página */ }
  }
  // Troca as funções do TCGShared pelas que já respondem sem os escondidos.
  function embrulha(S) {
    atualizaEnderecos();
    // "Todos os jogos" vira a lista dos liberados: a borda aceita (ver
    // functions/api/search.js), e o total já volta sem os outros.
    const busca = (fn, nada) => (jogo, ...resto) => (jogo === "all" ? fn(regra.jogos.join(","), ...resto)
      : fora(jogo) ? Promise.resolve(nada()) : fn(jogo, ...resto));
    S.searchApi = busca(S.searchApi, () => []);
    S.searchApiFull = busca(S.searchApiFull, () => ({ cards: [], pricing: {}, total: 0, truncated: false }));
    for (const nome of ["fetchTopViewed", "listShares", "listMyShares", "cmdkCardsByCode"]) {
      const fn = S[nome];
      S[nome] = async (...a) => ((await fn(...a)) || []).filter((x) => x && !fora(x.game));
    }
    // Coleção e Desejos: como se o filtro de jogo estivesse sempre nos
    // liberados. A contagem de cima bate com as cartas de baixo.
    const noFiltro = S.cardMatchesGameFilter;
    S.cardMatchesGameFilter = (carta, filtro) => !(carta && fora(carta.game)) && noFiltro(carta, filtro);
    // O que outra pessoa publicou. As cartas do link de coleção e do perfil vêm
    // copiadas lá dentro, com o jogo em `g` (sem `g` é Pokémon): tirando na
    // chegada, saem de uma vez da grade, das abas, das capas e dos números.
    const aVista = (dono) => {
      if (dono && Array.isArray(dono.items)) dono.items = dono.items.filter((x) => !(x && fora(x.g || "pokemon")));
    };
    // Link só de jogo escondido (um deck, uma pasta): o jogo só se sabe quando
    // ele chega. A promessa que não volta deixa a tela carregando até sair.
    const abreLink = S.fetchShare;
    S.fetchShare = async (id) => {
      const r = await abreLink(id);
      const d = r && r.data;
      if (!d) return r;
      const tinha = Array.isArray(d.items) && d.items.length;
      aVista(d);
      if (!fora(d.game) && !(tinha && !d.items.length)) return r;
      sai();
      return new Promise(() => {});
    };
    const abrePerfil = S.fetchPublicProfile;
    S.fetchPublicProfile = async (quem) => {
      const r = await abrePerfil(quem);
      if (r && r.data) [r.data.collection, r.data.sales, r.data.graded].forEach(aVista);
      return r;
    };
  }

  // ── 4. O aviso ────────────────────────────────────────────────────────────
  // Textos aqui dentro, e não num pacote do i18n: as páginas estáticas não têm
  // pacote, e este arquivo só existe pra quem ligou o controle.
  const TEXTOS = {
    pt: {
      um: "Controle dos pais ligado: aparece 1 jogo, escolhido por um responsável.",
      varios: "Controle dos pais ligado: aparecem {n} jogos, escolhidos por um responsável.",
      mudar: "Mudar", bloqueio: "Essa página está escondida neste aparelho.",
      carta: "Carta de um jogo escondido"
    },
    en: {
      um: "Parental control is on: 1 game shows up, picked by a guardian.",
      varios: "Parental control is on: {n} games show up, picked by a guardian.",
      mudar: "Change", bloqueio: "That page is hidden on this device.",
      carta: "Card from a hidden game"
    },
    es: {
      um: "Control parental activado: aparece 1 juego, elegido por una persona adulta.",
      varios: "Control parental activado: aparecen {n} juegos, elegidos por una persona adulta.",
      mudar: "Cambiar", bloqueio: "Esa página está oculta en este dispositivo.",
      carta: "Carta de un juego oculto"
    }
  };
  const textos = () => TEXTOS[window.SLEEVU_LANG] || TEXTOS.en;
  const CADEADO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  // O bolso do binder com carta de jogo escondido: um cadeado no lugar dela, sem
  // ação nenhuma. Sumir com o bolso mudaria as páginas de lugar, e um "+" ali
  // convidaria a pôr outra carta por cima.
  const bolso = () => `<div class="binder-slot binder-slot-empty" role="img" aria-label="${textos().carta}" title="${textos().carta}">${CADEADO}</div>`;
  // As telas por onde se entra e se procura. Nas outras o que falta é só o que
  // já se sabe que falta.
  const COM_AVISO = /^\/(home|hub|vintage|explore|search|decks|lancamentos|games|dashboard|collection)(\.html)?\/?$/;
  let pronto = !COM_AVISO.test(location.pathname);
  function poeAviso() {
    const main = !pronto && document.querySelector("main");
    const topo = main && main.querySelector(":scope > .page-head, :scope > .pr-hero"); // .pr-hero: página estática
    // Espera o cabeçalho da tela terminar de chegar: o aviso entra logo abaixo
    // dele. Tela sem cabeçalho: no alto, quando o HTML acaba.
    if (!main || (document.readyState === "loading" && (!topo || !topo.nextElementSibling))) return;
    pronto = true;
    const t = textos();
    const n = regra.jogos.length;
    const a = document.createElement("a");
    a.className = "esc-aviso";
    a.href = "/settings#settingsPais";
    a.innerHTML = CADEADO + "<span></span><b></b>";
    a.querySelector("span").textContent = (n === 1 ? t.um : t.varios).replace("{n}", n);
    a.querySelector("b").textContent = t.mudar;
    if (topo) topo.after(a); else main.prepend(a);
    let veioDeBloqueio = null;
    try {
      veioDeBloqueio = sessionStorage.getItem(BLOQUEOU);
      sessionStorage.removeItem(BLOQUEOU);
    } catch (e) { /* sem o aviso extra */ }
    if (!veioDeBloqueio) return;
    const p = document.createElement("p");
    p.className = "esc-bloqueio";
    p.setAttribute("role", "status");
    p.textContent = t.bloqueio;
    a.before(p);
  }
  document.addEventListener("DOMContentLoaded", poeAviso);

  window.TCGEscondidos = {
    fora, // (jogo) => está escondido?
    bolso,
    embrulha
  };
})();

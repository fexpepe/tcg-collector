(function () {
  // HUB: grade de jogos do Sleevu. Os hrefs dos tiles (sets.html?game=...) ficam
  // direto no HTML — assim NÃO dependem deste JS (um hub.js velho em cache não
  // consegue reescrever pra link antigo). Aqui só revelamos o logo de cada jogo
  // e pintamos cada tile com a cor do próprio jogo.

  // Revela o logo do jogo quando o arquivo existe (assets/games/). Se faltar ou
  // falhar, fica o nome em texto — sem ícone de imagem quebrada. (Inline onerror
  // não dá por causa do CSP script-src 'self'.)
  //
  // O invisível-até-carregar é por CLASSE (opacity no CSS), não pelo atributo
  // `hidden`: hidden é display:none, e um <img loading="lazy"> sem caixa de
  // layout NUNCA é considerado "perto do viewport" — o navegador não baixa, o
  // load não dispara e o logo ficava em texto pra sempre (galinha-e-ovo que
  // deixou metade da grade sem logo, com os arquivos no servidor o tempo todo;
  // só os 6 primeiros, sem lazy, apareciam).
  //
  // --r = proporção do arquivo (largura/altura). É dela que o CSS tira o
  // tamanho de cada logo pro equilíbrio óptico da prateleira (ver .hub-logo no
  // styles.css). Gravada ANTES do is-loaded: o logo já aparece no tamanho final.
  document.querySelectorAll(".hub-logo").forEach(function (img) {
    var reveal = function () {
      if (img.naturalWidth > 0) {
        img.style.setProperty("--r", (img.naturalWidth / img.naturalHeight).toFixed(3));
        img.classList.add("is-loaded");
        var text = img.parentElement && img.parentElement.querySelector(".hub-logo-text");
        if (text) text.hidden = true;
      }
    };
    img.addEventListener("load", reveal);
    if (img.complete) reveal();
  });

  // Sets e cartas de cada jogo, embaixo do nome (2026-12-09, o tile no molde
  // do cartão do Vintage). O número vem do data/game-pages/contagem.json que o
  // prerender-catalog.mjs publica no deploy — o mesmo que o Vintage lê, chave
  // = o endereço /games/<jogo> do tile. Sem o arquivo (desenvolvimento, ou um
  // deploy que falhou nele), o tile fica só com o nome: a linha já tem altura
  // reservada no CSS e nada pula quando o número chega.
  var sharedJa = window.TCGShared;
  if (sharedJa && sharedJa.tn) {
    fetch("data/game-pages/contagem.json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (contagem) {
        if (!contagem) return;
        var locale = sharedJa.getLocale ? sharedJa.getLocale() : undefined;
        var numero = function (n) { return Number(n).toLocaleString(locale); };
        document.querySelectorAll("a.hub-tile").forEach(function (a) {
          var alvo = a.querySelector("[data-hub-conta]");
          var url = (a.getAttribute("href") || "").replace(/^\/games\//, "");
          var c = contagem[url];
          if (!alvo || !c || !(c[1] > 0)) return;
          alvo.textContent = sharedJa.tn("hub.sets", c[0], { n: numero(c[0]) }) + " · " + sharedJa.tn("hub.cards", c[1], { n: numero(c[1]) });
        });
      })
      .catch(function () { /* sem contagem: o tile fica só com o nome */ });
  }

  // Cor do jogo por TILE: o carimbo data-game-accent faz o --accent daquele
  // tile virar o do jogo do link (o anel do hover e o contorno do foco saem
  // nessa cor — a mesma das páginas do jogo depois do clique). O jogo sai do
  // data-game do tile, ao lado do href; os vintage herdam a cor do jogo-pai
  // (o Carddass do One Piece leva data-game="onepiece"). Respeita a preferência
  // "cores por jogo" das Configurações: desligada, nada é carimbado e o tile
  // segue no neutro da página.
  var shared = window.TCGShared;
  var colorsOn = !(shared && shared.gameColorsEnabled) || shared.gameColorsEnabled();
  if (!colorsOn) return;
  document.querySelectorAll("a.hub-tile").forEach(function (a) {
    // O tile leva o jogo no data-game desde que o link virou /games/<jogo>
    // (2026-09-30); o ?game= é o do hub antigo, que ainda pode estar no cache.
    var game = a.getAttribute("data-game") || "";
    if (!game) {
      try { game = new URL(a.href).searchParams.get("game") || ""; } catch (e) { /* href estranho: fica neutro */ }
    }
    if (/^[a-z]+$/.test(game)) a.setAttribute("data-game-accent", game);
  });
})();

// Preferências que precisam valer ANTES da primeira pintura — script SÍNCRONO
// no <head> (o CSP 'self' impede inline). O toggle e a persistência ficam no
// shared.js. Regra dos dois: preferência salva vence; sem escolha, segue o
// sistema/navegador (como os apps nativos).
(function () {
  // --- localStorage à prova de navegador que BLOQUEIA armazenamento -------
  // No Safari com "Bloquear todos os cookies" (e em vários navegadores
  // embutidos de app), só LER `window.localStorage` já lança SecurityError —
  // não é o setItem que falha, é o acesso à propriedade. Este arquivo e o
  // game.js envolvem os seus acessos em try/catch, mas o shared.js tem ~150 e
  // pelo menos um roda no corpo do módulo: a exceção matava o módulo inteiro,
  // `window.TCGShared` nunca era definido e TODA página do site abria em
  // branco ("Cannot destructure property ... of 'shared'"). É o que acontecia
  // com quem recebia um link e abria nesse tipo de navegador: o site não abria,
  // e não havia como a pessoa saber por quê.
  //
  // Aqui, na primeira linha do primeiro script síncrono de toda página, o
  // acesso é testado UMA vez; se lançar, `localStorage` (e o `sessionStorage`)
  // viram um objeto em memória com a mesma API. O site funciona inteiro — só
  // não lembra de nada entre visitas, que é exatamente o que a pessoa pediu ao
  // bloquear o armazenamento.
  function memoria() {
    var dados = Object.create(null);
    var api = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(dados, String(k)) ? dados[String(k)] : null; },
      setItem: function (k, v) { dados[String(k)] = String(v); },
      removeItem: function (k) { delete dados[String(k)]; },
      clear: function () { dados = Object.create(null); },
      key: function (i) { return Object.keys(dados)[i] || null; }
    };
    Object.defineProperty(api, "length", { get: function () { return Object.keys(dados).length; } });
    return api;
  }
  ["localStorage", "sessionStorage"].forEach(function (nome) {
    try {
      window[nome].getItem("__sleevu");
      return; // funciona: nada a fazer
    } catch (e) { /* bloqueado: cai no substituto */ }
    try {
      Object.defineProperty(window, nome, { configurable: true, value: memoria(), writable: false });
    } catch (e) { /* nem redefinir dá: o try/catch de cada leitura segura o resto */ }
  });

  // --- Erros de JS: a fila nasce AQUI (2026-10-03) ------------------------
  // Antes os ouvintes viviam no shared.js, e tudo que quebrava antes dele (o
  // próprio boot, o i18n) — justamente o que deixa a tela em branco — nunca
  // chegava ao /admin. Aqui só se enfileira; o shared.js liga a fila ao envio
  // (window.__sleevuErroNovo) e o src/erros.js monta o contexto. Ver
  // docs/PLANO-TECNICO.md (D1/D2).
  //  - Recurso: só <script> e FOLHA DE ESTILO do próprio site. Imagem de carta
  //    falha o tempo todo e tem cadeia de reserva própria. Os outros <link>
  //    (o preload da fonte em todo HTML, o prefetch de preço do app.js) são
  //    adiantamento: se falham, a fonte reserva entra e o fetch de verdade
  //    pede de novo, nada quebra. Até 2026-11-14 contavam, e o preload da
  //    fonte era o erro nº 1 do painel (103 em 30 dias, 99 navegadores, todos
  //    Chrome 114–140 no Mac — robô que não baixa fonte).
  //  - CSP: script inline barrado é o da detecção de robô do Cloudflare, que
  //    a política recusa de propósito (functions/_vitrine-csp.js) — fica fora.
  //    E só conta BLOQUEIO de verdade (disposition "enforce"). O monitor de
  //    scripts do Cloudflare (Page Shield) põe numa amostra das respostas um
  //    Content-Security-Policy-Report-Only com `connect-src 'none'`, que acusa
  //    até o script do próprio site e a conexão com o Supabase sem barrar
  //    nada. Cada página dessas mandava até 8 jserror: foi o que levou o
  //    "erros a cada mil páginas" a 413,7 em 12/11/2026 (antes 96,7).
  try {
    var fila = window.__sleevuErros = [];
    var poe = window.__sleevuErroPoe = function (x) {
      if (fila.length >= 20) return;
      fila.push(x);
      if (typeof window.__sleevuErroNovo === "function") window.__sleevuErroNovo();
    };
    // A primeira falha não diz se a página ficou sem o arquivo. Preserve
    // a posição na cascata, media, nonce e integridade no próprio link.
    // A segunda URL continua apontando para a MESMA versão da folha.
    function tentaFolha(link, url) {
      var fonte = url.split(/[?#]/)[0];
      var nova = new URL(url);
      if (link.disabled || nova.searchParams.has("sleevu_retry")) return false;
      nova.searchParams.set("sleevu_retry", "1");
      link.__sleevuTentativa = true;
      function fim(e) {
        link.removeEventListener("load", fim);
        link.removeEventListener("error", fim);
        delete link.__sleevuTentativa;
        if (link.href !== nova.href) return;
        poe({ k: e.type === "load" ? "recuperado" : "persistente", m: "Folha de estilo", s: fonte });
      }
      setTimeout(function () {
        if (!link.isConnected || link.href !== url || link.disabled) {
          delete link.__sleevuTentativa;
          return;
        }
        link.addEventListener("load", fim);
        link.addEventListener("error", fim);
        link.href = nova.href;
      }, 350);
      return true;
    }
    window.addEventListener("error", function (e) {
      var alvo = e.target;
      if (alvo && alvo !== window && alvo.tagName) {
        // Os dados do catálogo e a segunda tentativa do CSS têm um único
        // registro no fim. A captura acontece antes do onerror do elemento.
        if (alvo.__sleevuTentativa) return;
        var u = String(alvo.src || alvo.href || "");
        var conta = alvo.tagName === "SCRIPT" || (alvo.tagName === "LINK" && /(^|\s)stylesheet(\s|$)/i.test(String(alvo.rel || "")));
        if (conta && u.indexOf(location.origin + "/") === 0) {
          if (alvo.tagName === "LINK" && alvo.isConnected && tentaFolha(alvo, u)) return;
          poe({ k: "recurso", m: alvo.tagName.toLowerCase() + " não carregou", s: u.split(/[?#]/)[0] });
        }
        return;
      }
      poe({ k: "js", m: e.message, s: e.filename ? e.filename + ":" + e.lineno + ":" + e.colno : "", p: e.error && e.error.stack });
    }, true);
    window.addEventListener("unhandledrejection", function (e) {
      var r = e && e.reason;
      poe({ k: "promise", m: r && r.message ? r.message : String(r), p: r && r.stack });
    });
    document.addEventListener("securitypolicyviolation", function (e) {
      if (e.disposition === "report" || e.blockedURI === "inline" || e.blockedURI === "eval") return;
      poe({ k: "csp", m: e.effectiveDirective + " " + String(e.blockedURI).replace(/^(https?:\/\/[^/]+).*$/, "$1"), s: e.sourceFile || "" });
    });
  } catch (e) { /* sem ouvinte: o site segue igual, só sem rastreio */ }

  // --- Reserva da foto nas páginas ESTÁTICAS (2026-12-02) -----------------
  // O set em inglês e o artista (scripts/prerender-catalog.mjs) pedem a grade
  // ao espelho de imagens, como o app, mas não têm o shared.js e a cadeia de
  // reserva dele: carta que entrou no catálogo depois da última rodada do
  // espelho dava 404 e um buraco na grade. A <img> traz a origem em
  // data-reserva (e o srcset dela em data-reserva-srcset); no erro, troca UMA
  // vez (o atributo sai antes, então a origem falhando não volta aqui). Este é
  // o único script dessas páginas, síncrono no <head>: o ouvinte já está de pé
  // quando a primeira <img> da grade aparece. No app nenhuma <img> tem
  // data-reserva, então isto não toca a cadeia do shared.js.
  try {
    document.addEventListener("error", function (e) {
      var img = e.target;
      if (!img || img.tagName !== "IMG" || !img.hasAttribute("data-reserva")) return;
      var src = img.getAttribute("data-reserva");
      var srcset = img.getAttribute("data-reserva-srcset");
      img.removeAttribute("data-reserva");
      img.removeAttribute("data-reserva-srcset");
      // srcset antes do src: com o do espelho ainda no lugar, o navegador
      // escolheria de novo uma candidata dele e ignoraria o src novo.
      if (srcset) img.setAttribute("srcset", srcset); else img.removeAttribute("srcset");
      img.setAttribute("src", src);
    }, true);
  } catch (e) { /* sem ouvinte: a foto que falhar fica sem reserva */ }

  // --- Link colado com "&amp;" (query escapada como HTML) -----------------
  // Alguns apps de mensagem e clientes de e-mail escapam a URL antes de
  // entregar, e o link chega com "&amp;" no lugar de "&":
  //   /detail?type=set&amp;name=30th+Celebration&amp;setId=cel30
  // O navegador lê UM parâmetro (type) e os outros viram "amp;name",
  // "amp;setId": a página abre vazia, como se o set não existisse. Desfazer
  // isso aqui — antes de qualquer script ler parâmetro — faz o link do amigo
  // abrir igual ao original, e ainda limpa a barra de endereço
  // (replaceState: sem entrada nova no histórico).
  try {
    if (location.search.indexOf("&amp;") >= 0) {
      var q = location.search;
      for (var i = 0; i < 3 && q.indexOf("&amp;") >= 0; i++) q = q.replace(/&amp;/g, "&");
      history.replaceState(history.state, "", location.pathname + q + location.hash);
    }
  } catch (e) { /* history bloqueado: segue com a URL como veio */ }

  // --- Apresentação ("Começar agora") ou "Hoje no Sleevu" (/home)? --------
  // Regra do Fernando (2026-12-29): na PRIMEIRA vez a pessoa tem que ver a
  // apresentação, que é a landing (/); daí em diante, e pra quem tem conta, o
  // começo do site é o /home. Aqui, síncrono no <head>, pra a landing nem pintar
  // antes de sair.
  //  - Com conta: a landing sempre passa pro /home, venha de onde vier (até
  //    2026-12-29 o clique no logo ficava nela). Só a PRESENÇA da sessão conta
  //    (cookie, ou o localStorage fora de *.sleevu.app, como o getSession do
  //    shared.js): vencida, a /home, que é pública, mostra o convite.
  //  - Sem conta: só passa quem já viu a landing neste aparelho e chega DE FORA
  //    (referrer vazio ou de outro site). O clique no logo segue mostrando a
  //    landing, e recarregar ou voltar também: trocar o idioma ou a moeda
  //    recarrega a página, e tiraria dela quem está na primeira visita.
  //  - Com #âncora (/#apoiar, ou o #access_token do link mágico, que quem
  //    consome é o shared.js) ninguém sai.
  // A query vai junto (2026-12-08): quem toca num anúncio do Meta cai aqui com o
  // ?utm_… dele, e sem ela a visita paga chegava ao /admin como "direto". Quem lê
  // e limpa a etiqueta é o shared.js, já na /home.
  // A marca "sleevu-inicio-v1": "1" = já viu a landing, ou tem conta; "0" = só
  // passou pela /home (link de alguém), e a landing ainda vai aparecer quando
  // digitar sleevu.app. Sem marca nenhuma, o "Início" do menu leva à landing
  // (data-estreia, lido pelo shared.js). Quem está na /home nunca é tirado dela
  // pelo próprio Início, que foi o defeito da estreia.
  var estreia = false;
  try {
    var temConta = /(?:^|; )sleevu_session=/.test(document.cookie) || !!localStorage.getItem("tcg-supabase-session-v1");
    var marca = localStorage.getItem("sleevu-inicio-v1");
    var ehLanding = /^\/(index(\.html)?|en\/?)?$/.test(location.pathname);
    var ehHome = /^\/home(\.html)?$/.test(location.pathname);
    var sair = false;
    if (ehLanding && !location.hash) {
      var deFora = (document.referrer || "").indexOf(location.origin + "/") !== 0;
      var jeito = "navigate";
      try { jeito = performance.getEntriesByType("navigation")[0].type; } catch (e) { /* sem a API: conta como chegada */ }
      sair = temConta || (marca === "1" && deFora && jeito === "navigate");
    }
    estreia = !temConta && !marca && !ehLanding && !ehHome;
    var nova = temConta || ehLanding ? "1" : ehHome ? "0" : null;
    if (nova && marca !== "1" && marca !== nova) localStorage.setItem("sleevu-inicio-v1", nova);
    if (sair) location.replace("/home" + location.search);
  } catch (e) { /* cookie/armazenamento bloqueado: fica na landing */ }

  // --- Navegador embutido de app (Instagram, Facebook, TikTok…) -----------
  // O anúncio abre DENTRO do app, e lá o Google recusa o login (403
  // disallowed_useragent): quem tocava em "Continuar com Google" caía numa
  // página de erro do Google e não voltava — e nada disso chegava ao /admin
  // (2026-10-03, docs/PLANO-TECNICO.md S5). Carimbado aqui, síncrono, pra o
  // /login já nascer sem o botão do Google (nada pisca nem pula) e o pageview
  // levar o app junto. Mesma lista do familia() do src/erros.js; "; wv)" é a
  // WebView do Android, que o Google também recusa.
  // O nosso app (Capacitor, mobile/) entra primeiro, como "app": no Android a
  // WebView dele cairia em "webview", e no iOS o WKWebView não se denuncia no
  // user-agent — o botão do Google apareceria e abriria o Safari, que loga o
  // SITE e não o app. O Capacitor põe o objeto dele antes de qualquer script.
  try {
    var ua = navigator.userAgent || "";
    var cap = window.Capacitor;
    var iab = cap && cap.isNativePlatform && cap.isNativePlatform() ? "app"
      : /Instagram/.test(ua) ? "instagram"
        : /FBAN|FBAV|FB_IAB|FBIOS/.test(ua) ? "facebook"
          : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? "tiktok"
            : /\bLine\//.test(ua) ? "line"
              : /Snapchat/.test(ua) ? "snapchat"
                : /Pinterest/.test(ua) ? "pinterest"
                  : /LinkedInApp/.test(ua) ? "linkedin"
                    : /; wv\)/.test(ua) ? "webview" : "";
    if (iab) document.documentElement.setAttribute("data-iab", iab);
    // No app não há apresentação: quem instalou já foi convencido.
    if (estreia && iab !== "app") document.documentElement.setAttribute("data-estreia", "");
    // Dentro do app: a cola com o nativo (login, compartilhar, voltar), e a
    // tela de entrada, que pra todo mundo é o "Hoje no Sleevu" (2026-12-29; antes
    // era o Painel pra quem tem conta e o Hub dos jogos pra quem não tem). A home
    // de divulgação não faz sentido pra quem já instalou. A casca nova abre direto
    // no /home. A 1.0.0 da loja abre em /hub, e quem a leva é o sw.js ou a
    // functions/hub.js, antes de existir página (abrindoOApp, 2027-01-01): daqui já
    // eram duas páginas seguidas, e a tela às vezes pulava. Isto fica de reserva,
    // pra quando nenhum dos dois pegou. Só na abertura: o sessionStorage do WebView
    // morre com o app, então marca uma vez por uso e depois disso o Hub abre normal.
    if (iab === "app") {
      var cola = document.createElement("script");
      cola.src = "/src/app-casca.js";
      document.head.appendChild(cola);
      var abrindo = !sessionStorage.getItem("sleevu-app-aberto");
      sessionStorage.setItem("sleevu-app-aberto", "1");
      var naLanding = /^\/(index(\.html)?)?$/.test(location.pathname) && !location.hash;
      if (naLanding || (abrindo && /^\/hub(\.html)?$/.test(location.pathname))) location.replace("/home");
    }
  } catch (e) { /* sem user-agent: segue como navegador comum */ }

  // --- "Tentar de novo" da saída de emergência (.falha-boot) --------------
  // É um href="" (recarregar a própria tela). Nas telas com <base href="/">
  // (a de Sets e a do set, que respondem em /games/…) ele resolveria na raiz e
  // levaria pro início; data-recarrega pede a URL de verdade. Quem acerta o
  // href é um ouvinte inline no <head> dessas duas páginas, no toque: ele roda
  // até quando ESTE arquivo não chegou (o boot.js com 404 é justamente um dos
  // jeitos de o cartão aparecer). Aqui fica a reserva pra página que saiu sem
  // a CSP de nonce (aí o inline é barrado), também no TOQUE: até 2026-10-07
  // era no DOMContentLoaded, que espera os scripts `defer` — com o shared.js
  // ainda baixando, o cartão aparecia aos 15 s com o href vazio e "Tentar de
  // novo" levava pro início (sets do Cyberpunk, no celular).
  try {
    document.addEventListener("click", function (e) {
      var retry = e.target && e.target.closest && e.target.closest(".falha-boot [data-recarrega]");
      if (retry) retry.href = location.href;
    }, true);
  } catch (e) { /* sem DOM de verdade: sem saída de emergência pra acertar */ }

  // --- A saída de emergência deixa rastro (2026-10-07) --------------------
  // O cartão aparece pelo CSS, e nada chegava ao /admin: a pessoa via "Esta
  // tela não terminou de carregar" e o painel ficava zerado. Aos 15 s sem
  // data-app (a mesma régua do CSS), a tela guarda uma marca com o endereço e
  // os scripts do site que ainda não tinham chegado; a PRÓXIMA página (a do
  // "Tentar de novo", ou a do início) a põe na fila, e o shared.js dela manda
  // com o aparelho e o navegador. Na própria tela não dá: o shared.js é o que
  // não subiu. Só o endereço, sem a query (a mesma regra do resto do rastreio).
  // O cartão que aparece NA HORA (sem data-game: este arquivo nem rodou) não
  // deixa marca — não há JS do site pra marcar. Página sem o cartão (as
  // pré-renderizadas carregam este arquivo sem o shared.js e nunca ganham o
  // data-app) também não.
  try {
    var MARCA_FALHA = "sleevu-falha-boot";
    var marca = sessionStorage.getItem(MARCA_FALHA);
    if (marca) {
      sessionStorage.removeItem(MARCA_FALHA);
      poe(JSON.parse(marca));
    }
    setTimeout(function () {
      try {
        if (document.documentElement.hasAttribute("data-app") || !document.querySelector(".falha-boot")) return;
        var chegou = {};
        (performance.getEntriesByType ? performance.getEntriesByType("resource") : []).forEach(function (r) { chegou[r.name] = 1; });
        var faltam = [].filter.call(document.scripts, function (s) {
          return s.src && s.src.indexOf(location.origin + "/") === 0 && !chegou[s.src];
        }).map(function (s) { return s.src.slice(location.origin.length + 1); });
        sessionStorage.setItem(MARCA_FALHA, JSON.stringify({
          k: "falha",
          m: "saída de emergência: a tela não subiu em 15 s",
          s: location.pathname + (faltam.length ? " · faltavam " + faltam.slice(0, 3).join(" ") : "")
        }));
      } catch (e) { /* sem armazenamento: o cartão segue valendo, só sem rastro */ }
    }, 15000);
  } catch (e) { /* sem fila ou sem armazenamento: sem rastro */ }

  // --- Tema: salvo > prefers-color-scheme ---------------------------------
  try {
    var saved = localStorage.getItem("tcg-collector-theme-v1");
    var theme = (saved === "light" || saved === "dark")
      ? saved
      : (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    if (theme === "light") {
      document.documentElement.setAttribute("data-theme", "light");
    }
  } catch (e) { /* ignora */ }

  // --- Modo Colecionador: esconde valores/preços no site todo -------------
  // Carimbado AQUI (síncrono) pra CSS já nascer escondendo — se ficasse só no
  // shared.js (defer), os preços piscariam na tela antes de sumir a cada
  // navegação. O toggle (olhinho no header) vive no shared.js.
  try {
    if (localStorage.getItem("tcg-collector-pref-collector-mode") === "on") {
      document.documentElement.setAttribute("data-collector-mode", "on");
    }
  } catch (e) { /* ignora */ }

  // --- Quem não tem carta nenhuma (2026-12-24) ----------------------------
  // Carimba html[data-sem-carta], e o CSS mostra a frase que ensina o "+"
  // (.ajuda-mais, na tela Jogos e acima da grade do set). Aqui, antes da
  // primeira pintura, pra frase não empurrar as cartas depois de prontas. Pelo
  // mesmo motivo ela não some no toque do primeiro "+" (a grade pularia sob o
  // dedo): some na tela seguinte.
  try {
    var temCarta = false;
    for (var i = 0; i < localStorage.length && !temCarta; i++) {
      var k = localStorage.key(i);
      // "{}" é coleção esvaziada.
      if (/^tcg-collector-.+-collection-v3$/.test(k)) temCarta = (localStorage.getItem(k) || "").length > 2;
    }
    if (!temCarta) document.documentElement.setAttribute("data-sem-carta", "");
  } catch (e) { /* ignora */ }

  // --- Idioma da interface: salvo > idioma do navegador -------------------
  // Roda AQUI (e não só no shared.js) pra o <html lang> já nascer certo: o
  // shared.js é `defer`, então até ele rodar o documento anunciaria pt-BR mesmo
  // numa página que vai ser renderizada em inglês — leitor de tela e buscador
  // leem esse atributo antes.
  // NÃO grava nada: só a escolha explícita do usuário é persistida, senão
  // "detectado" viraria indistinguível de "escolhido" e a detecção nunca mais
  // acompanharia uma troca de idioma do navegador.
  //
  // Duas exceções (2026-09-30), pelo mesmo motivo: o buscador indexa o DOM
  // DEPOIS do JS, e o Google estava guardando o site em inglês.
  //  - Página de idioma FIXO (data-idioma-fixo: as pré-renderizadas de set,
  //    carta e artista). O texto já nasce no HTML, em pt-BR ou em inglês, e
  //    nada o traduz depois. Trocar o lang aqui só fazia o documento mentir: a
  //    página em português anunciava "en" pro Googlebot e pro leitor de tela
  //    de quem usa o navegador em inglês. (As que TÊM tradução no cliente
  //    levam também data-traduzivel: ver o caso logo abaixo.)
  //  - Robô. Ele não tem idioma: o navigator.languages do Googlebot é o
  //    padrão do servidor (en-US). Por isso a home, o hub e o FAQ entravam no
  //    índice traduzidos, com o título "Sleevu - For Collectors!", e sumiam da
  //    busca em português, que era o público do site. O robô vê o idioma que o
  //    HTML declara, o mesmo do canonical (o inglês desde o passo 4 da troca
  //    de público, 2026-12-04; o português no blog). Gente segue com a
  //    detecção.
  try {
    var LANGS = { pt: "pt-BR", en: "en", es: "es" };
    var raiz = document.documentElement;
    var doHtml = String(raiz.getAttribute("lang") || "").slice(0, 2).toLowerCase();
    // Página sem lang: o idioma do site, o inglês desde o passo 4 da troca de
    // público (2026-12-04; até ali, o português).
    if (!LANGS[doHtml]) doHtml = "en";
    if (raiz.hasAttribute("data-idioma-fixo")) {
      window.SLEEVU_LANG = doHtml;
      // Página estática TRADUZÍVEL (data-traduzivel, 2026-12-03: /games,
      // artista e deck). Ela carrega o src/estatica-textos.js, que troca o
      // texto marcado e só DEPOIS o <html lang>: o documento nunca anuncia um
      // idioma que o texto ainda não tem. Aqui só se decide o idioma de quem
      // lê (escolha salva > navegador, como no app) e se esconde o texto
      // marcado até a troca (a mesma espera de 3 s do bloco do i18n abaixo).
      // O robô fica no idioma do HTML, como em toda página.
      if (raiz.hasAttribute("data-traduzivel") && !pareceRobo()) {
        var escolhido = localStorage.getItem("tcg-collector-ui-lang-v1");
        var leitor = LANGS[escolhido] ? escolhido : detectLang();
        if (leitor !== doHtml) {
          window.SLEEVU_LANG = leitor;
          raiz.setAttribute("data-i18n-espera", "");
          setTimeout(soltaTexto, 3000);
        }
      }
    } else {
      var savedLang = localStorage.getItem("tcg-collector-ui-lang-v1");
      // (De 2026-11-28 ao passo 4 da troca de público, 2026-12-04, havia aqui o
      // data-idioma-padrao da home em inglês em /en/. A /en/ virou 301 pra
      // home, que já é em inglês, e o atributo saiu.)
      var lang = LANGS[savedLang] ? savedLang : (pareceRobo() ? doHtml : detectLang());
      window.SLEEVU_LANG = lang;
      raiz.setAttribute("lang", LANGS[lang]);
      // Post do blog com mais de um idioma (2026-10-06): a borda põe no <html>
      // o mapa idioma → endereço das versões (data-versoes), e quem lê vai pra
      // versão da bandeirinha ANTES de a página pintar — o post acompanha o
      // idioma do site. Robô não sai do lugar (o lang dele é o do HTML), nem a
      // conferência do editor (?fresco), que abre a versão que escolheu.
      var versoes = raiz.getAttribute("data-versoes");
      if (versoes && lang !== doHtml && !/[?&]fresco\b/.test(location.search)) {
        var destino = JSON.parse(versoes)[lang];
        if (destino && destino !== location.pathname) location.replace(destino + location.hash);
      }
    }
  } catch (e) { /* ignora: fica o lang do HTML */ }

  // --- i18n por idioma (só em produção) -----------------------------------
  // O deploy (scripts/split-i18n.mjs) reparte cada src/i18n*.js em um arquivo
  // por idioma, troca as tags estáticas por um data-i18n-packs="i18n,i18n-docs" no
  // <html> e preenche o mapa abaixo com os NOMES REAIS (literais, porque o
  // hash-assets reescreve referência por regex — nome concatenado viraria 404
  // imutável). Aqui a página carrega só o idioma ativo: document.write de um
  // script same-origin durante o parse vira um defer normal, que executa antes
  // do shared.js — a mesma posição que o monólito ocupava.
  // Em dev o mapa é null e o atributo não existe: as tags estáticas dos
  // monólitos seguem valendo e este bloco não faz nada.
  //
  // Esqueleto da tabela ANTES de qualquer pacote (2026-10-08): o arquivo do
  // idioma é um pedido de rede como outro qualquer, e quando ele falhava (rede
  // do celular oscilou, 404 momentâneo) o shared.js rodava mesmo assim, lia
  // TCG_MESSAGES indefinido e o primeiro t() lançava TypeError antes de marcar
  // o data-app: tela sem navegação e o cartão de emergência aos 15 s
  // (reproduzido em produção abortando só o i18n.pt). Com o pt:{} aqui, o t()
  // cai no `return key` e a tela sobe com as chaves cruas. Os pacotes mesclam
  // por idioma (o `|| {}` do topo de cada um), então nenhum deles apaga isto.
  window.TCG_MESSAGES = window.TCG_MESSAGES || { pt: {} };
  var I18N = null; /* SLEEVU_I18N */
  try {
    // data-i18n-packs: "data-i18n" puro é o marcador de elemento traduzível do
    // shared.js — usado no <html>, o aplicador apagaria a página inteira.
    var pacotes = document.documentElement.getAttribute("data-i18n-packs");
    // Páginas com vitrine rodam com CSP de nonce + 'strict-dynamic'
    // (functions/_vitrine-csp.js). Nesse modo, script escrito por
    // document.write conta como "do parser" e só roda com o nonce — sem isto o
    // idioma não carregava e a página inteira mostrava as chaves cruas. O
    // nonce vem do próprio script que está rodando (a borda carimba todos).
    var eu = document.currentScript;
    var nonce = (eu && (eu.nonce || eu.getAttribute("nonce"))) || "";
    if (!/^[A-Za-z0-9+\/=]+$/.test(nonce)) nonce = "";
    if (I18N && pacotes) {
      var uiLang = window.SLEEVU_LANG || "en";
      // Quem NÃO lê português (2026-11-22). O HTML nasce em pt e quem traduzia
      // era só o shared.js, o último script a rodar: medido em produção com o
      // navegador em inglês, 4G lento, a home pintava em português aos 1,5 s e
      // só virava inglês aos 8,0 s. Agora (1) o pacote do idioma desce com
      // prioridade alta, (2) o texto traduzível fica invisível enquanto ele não
      // chega (data-i18n-espera + uma regra no styles.css; o layout não muda) e
      // (3) assim que o ÚLTIMO pacote da página executa, o traduzCedo() abaixo
      // já troca o texto, sem esperar o shared.js, que depois reaplica o mesmo.
      // Prazo de 3 s: pacote lento ou perdido solta o texto do HTML em vez de
      // deixar a tela muda. No idioma do HTML e pra robô (que fica nele) nada
      // disto acontece. Em dev também não: lá não há pacote por idioma (I18N é
      // null). Desde o passo 4 da troca de público (2026-12-04) o HTML nasce
      // em inglês, e é quem lê em português ou espanhol que espera.
      // O idioma em que os textos do HTML JÁ vêm: o do <html lang> que a página
      // trouxe (doHtml, lido antes de o bloco de cima trocá-lo). Desde o passo
      // 4 da troca de público (2026-12-04) é o inglês em todo o site, menos o
      // blog, que segue em português (docs/IDIOMAS.md). Quem lê no idioma do
      // HTML não espera pacote nenhum: segurar o texto que já está certo
      // atrasaria a página à toa; quem lê em outro (pt ou es no site, en no
      // blog) espera o pacote dele, como quem lia en no site em português.
      var htmlEm = doHtml || "en";
      var cedo = uiLang !== htmlEm;
      var faltam = 0;
      var chegou = function () { if (--faltam > 0) return; traduzCedo(); soltaTexto(); };
      pacotes.split(",").forEach(function (base) {
        var arq = I18N[base] && (I18N[base][uiLang] || I18N[base].pt);
        if (!arq) return;
        document.write('<script defer src="' + arq + '" fetchpriority="high"' + (nonce ? ' nonce="' + nonce + '"' : "") + '><\/script>');
        if (!cedo) return;
        // O script recém-escrito é o último do documento neste instante.
        var escrito = document.scripts[document.scripts.length - 1];
        if (!escrito || escrito.getAttribute("src") !== arq) return;
        faltam++;
        escrito.addEventListener("load", chegou);
        escrito.addEventListener("error", chegou);
      });
      if (cedo && faltam) {
        document.documentElement.setAttribute("data-i18n-espera", "");
        setTimeout(soltaTexto, 3000);
      }
    }
  } catch (e) { /* i18n quebrado é melhor que página quebrada: t() devolve a chave */ }

  // --- Controle dos pais (2026-12-25) -------------------------------------
  // Jogo que o responsável escondeu neste aparelho não pode nem piscar na
  // tela: o src/escondidos.js entra aqui, SÍNCRONO, antes do corpo da página.
  // Só existe pra quem ligou (Configurações): sem a chave, nada é baixado.
  // A chave não começa com "tcg-" de propósito: "Excluir conta e dados" apaga
  // tudo que começa assim, e não pode ser o jeito de desligar o controle.
  // Em produção este arquivo e o game.js são um só (boot.js), então o script
  // escrito aqui roda DEPOIS do game.js; em dev, antes. Ele não depende disso.
  try {
    var CONTROLE = "sleevu-responsavel-v1";
    var controle = localStorage.getItem(CONTROLE);
    if (controle) document.write('<script src="/src/escondidos.js"' + (nonce ? ' nonce="' + nonce + '"' : "") + '><\/script>');
    // Página de antes da mudança: outra aba aberta, ou a que o "voltar" devolve
    // pronta, sem rodar script nenhum de novo.
    var confereControle = function () { if (localStorage.getItem(CONTROLE) !== controle) location.reload(); };
    window.addEventListener("pageshow", function (e) { if (e.persisted) confereControle(); });
    window.addEventListener("storage", function (e) { if (e.key === CONTROLE) confereControle(); });
  } catch (e) { /* sem armazenamento não há controle pra ligar */ }

  function soltaTexto() { document.documentElement.removeAttribute("data-i18n-espera"); }

  // Tradução do HTML estático assim que a tabela do idioma existe. É o mesmo
  // efeito do applyTranslations do shared.js pro que está À VISTA (texto, HTML
  // de confiança e placeholder), com a mesma troca do {game}; title e
  // aria-label ficam pro shared.js. Chave que a tabela não tem fica como está
  // no HTML: quem decide o que fazer com ela continua sendo o t().
  function traduzCedo() {
    try {
      var tabela = (window.TCG_MESSAGES || {})[window.SLEEVU_LANG];
      if (!tabela) return;
      var jogo = (window.SLEEVU && window.SLEEVU.name) || "Pokémon";
      var aplica = function (attr, poe) {
        var els = document.querySelectorAll("[" + attr + "]");
        for (var i = 0; i < els.length; i++) {
          var texto = tabela[els[i].getAttribute(attr)];
          if (texto != null) poe(els[i], String(texto).split("{game}").join(jogo));
        }
      };
      aplica("data-i18n", function (el, v) { el.textContent = v; });
      aplica("data-i18n-html", function (el, v) { el.innerHTML = v; });
      aplica("data-i18n-placeholder", function (el, v) { el.placeholder = v; });
    } catch (e) { /* o shared.js traduz depois, como sempre */ }
  }

  // Varre a lista NA ORDEM de preferência do usuário: ["es","pt"] cai em
  // espanhol (temos), ["en-US","pt-BR"] cai em inglês (ele prefere inglês).
  // Idioma que não temos -> inglês, que é a versão internacional.
  function detectLang() {
    var list = (navigator.languages && navigator.languages.length)
      ? navigator.languages
      : [navigator.language || ""];
    for (var i = 0; i < list.length; i++) {
      var code = String(list[i] || "").toLowerCase();
      if (code.indexOf("pt") === 0) return "pt";
      if (code.indexOf("en") === 0) return "en";
      if (code.indexOf("es") === 0) return "es";
    }
    return "en";
  }

  // Mesma régua do events_guard (migração 20260914a): "bot" como PALAVRA
  // (Googlebot/, bingbot/, Applebot/, YandexBot/) e não como pedaço de marca de
  // celular (CUBOT_X18). Mais os robôs do Google que não se chamam "bot": o da
  // inspeção de URL do Search Console (é ele que mostra ao Fernando o que o
  // Google viu), o do AdSense e o do Lighthouse/PageSpeed.
  function pareceRobo() {
    return /bot(\/|;|\)|\s|$)|crawl|spider|slurp|headless|lighthouse|google-inspectiontool|googleother|mediapartners-google|adsbot-google/i
      .test(String(navigator.userAgent || ""));
  }
})();

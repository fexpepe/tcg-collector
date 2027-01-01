// Service worker do Sleevu. Duas responsabilidades:
//
// 1. Imagens (cache-first): toda imagem de carta já vista fica no Cache Storage
//    e sobrevive a um outage do CDN (a TCGdex é um servidor comunitário que às
//    vezes cai). São imutáveis por URL, então cache-first é seguro.
//
// 2. App shell + dados (network-first): HTML/CSS/JS e os JSON do catálogo vêm
//    da rede quando online (assim um deploy novo é sempre pego, sem o app ficar
//    preso numa versão velha) e caem no cache quando offline — fazendo o app
//    abrir e a coleção já vista funcionar sem internet (PWA instalável).
// v228: o catálogo (data/) saiu do network-first e virou stale-while-revalidate
// (ver staleWhileRevalidate lá embaixo), e a página de login ganhou um script
// novo no <head> (src/login-boot.js). Bump obrigatório por causa do login: o
// HTML antigo em cache não pede esse arquivo, e é ele que evita o formulário
// piscar na volta do link mágico.
// v237: descarta os caches envenenados por resposta REDIRECIONADA (ver
// semRedirect) — era a tela de "site não existe" ao navegar depois de deploy.
// v261: os links internos perderam o `.html` (o Pages redirecionava /x.html ->
// /x, 615ms por navegação no 4G). O navigationFast já casa os dois formatos —
// URL limpa cai no fallback que procura "<caminho>.html" no shell —, então o
// cache antigo continua servindo; o bump é pra o HTML novo (com os links
// limpos) entrar de uma vez, em vez de uma navegação atrás.
// v265 (2026-09-14): navegação passa a ter noção de VERSÃO. O Portfólio (e
// qualquer página) abria numa versão velha e quebrada antes da nova: o HTML
// cacheado da leva anterior era servido na hora, e os arquivos com hash que
// ele pedia já não existiam (o SW novo apaga o cache velho e o Pages só serve
// a leva atual). Três mudanças, todas aqui e no shared.js:
//   1. a chave de cache de uma página é UMA só (ver chaveDeNavegacao) — o
//      precache do deploy e a navegação escreviam em entradas diferentes, e a
//      da navegação (velha) ganhava da do precache (nova);
//   2. a primeira navegação depois de um tempo parado vai à REDE primeiro
//      (com teto de espera); dentro de uma sessão ativa segue cache-first;
//   3. quando o SW novo assume, a página aberta compara o build dela com o
//      dele e recarrega sozinha se for outra (antes só mostrava um aviso, e
//      a página velha seguia rodando sem os arquivos dela).
// O bump apaga de uma vez as entradas duplicadas (/portfolio e portfolio.html).
// v266 (2026-09-29): set que "não abria" no PWA do iPhone — a tela ficava em
// "Carregando", sem menu nem barra, porque o boot.js não rodou. Duas portas pra
// uma página de OUTRA leva chegar sem os arquivos dela, as duas fechadas aqui:
//   1. a navegação de histórico devolve a cópia velha do cache HTTP e o SW a
//      entregava mesmo sabendo que o build não era o dele (ver paginaDaRede);
//   2. o install aceitava shell com buraco (ver a conta dos buracos no install).
// E a mesma tela pedida de novo (recarregar, o "Tentar de novo" da saída de
// emergência) vai à rede primeiro (ver pediuDeNovo).
// v267 (2026-09-30): a tela de Sets de cada jogo mora em /games/<jogo>, e o
// sets.html ganhou <base href="/">. Cada /games/<jogo> tem a SUA entrada (a
// borda põe título e índice do jogo na página), e a do sets.html, que o
// install guarda, é a reserva de quem ainda não tem a dele (ver
// reservaDaNavegacao): a tela de qualquer jogo segue abrindo offline, como o
// /sets?game= abria.
// v268 (2026-10-01): a tela do set também ganhou endereço (/games/<jogo>/<set>
// e, com o popup de uma carta, /games/<jogo>/<set>/<carta>). Mesmo desenho:
// entrada própria por endereço e a do detail.html de reserva (o detail.js acha
// o set e a carta pelo caminho quando a cópia não traz a rota da borda).
// v269 (2026-10-01): endereços das ferramentas em inglês (ferramentas.html →
// tools.html, condicao.html → condition.html; os antigos têm 301 no
// _redirects) e o Centering Tool v2 em página própria (centering.html, com o
// núcleo, as graduadoras e o pacote de i18n dele). Sem subir a versão, o
// install não guardaria as páginas novas e a navegação offline pra /tools,
// /condition e /centering cairia sem cópia.
// v271 (2026-10-08): deploy novo deixa de competir com a página aberta. O SW
// não pede mais a própria atualização no meio da navegação (a página pede,
// depois da carga e de um respiro — ver o register no shared.js), o install
// baixa no máximo INSTALL_PARALELO arquivos por vez e as páginas por último,
// o HTML de outra leva só é pedido de novo quando pode ter vindo do cache
// HTTP (veioDoServidorAgora), /api/ e /cdn-cgi/ saem do SW, erro 5xx da rede
// não passa por cima de cópia guardada, e o precache perde as páginas raras
// (admin, FAQ, termos, privacidade) e ganha o src/mercado.js, que a tela de
// Sets carrega e ficava fora.
const SHELL_CACHE = "tcg-shell-v271";
// Id do build: o hash-assets.mjs (deploy) acrescenta "-<8 hex>" ao nome acima,
// calculado do conteúdo do shell (JS, CSS E as páginas HTML). É o mesmo id que
// ele carimba em <meta name="sleevu-build"> de todo HTML — assim a página sabe
// se foi gerada pela mesma leva que este SW. Em dev não há id (string vazia).
const BUILD_ID = (SHELL_CACHE.match(/^tcg-shell-v\d+-(.+)$/) || [])[1] || "";
// IMAGE_CACHE vai a v2: a versão anterior do SW podia cravar um erro 404/timeout
// como imagem "opaca" por 7 dias (imagem quebrada presa até um hard refresh).
// Renomear o cache faz o activate apagar o antigo UMA vez — limpa os erros
// cacheados; as imagens boas são re-baixadas sob demanda.
// v3: limpa de uma vez as imagens presas de sets NOVOS (ver MUTABLE_IMAGE_HOSTS).
const IMAGE_CACHE = "tcg-images-v3";
const DATA_CACHE = "tcg-data-v1";
const OPAQUE_TS_CACHE = "tcg-images-opaque-ts-v2"; // TTL das entradas opacas do IMAGE_CACHE
// Metadados do próprio SW (hoje: a hora da última confirmação de que o shell
// em cache é o da rede — ver confirmadoHaPouco). Cache Storage e não memória
// porque o navegador mata o SW ocioso em ~30 s e um global zeraria toda hora.
const META_CACHE = "tcg-meta-v1";
// Cópia das cartas da coleção e das mais vistas (2026-11-27). Quem escreve e lê
// é a PÁGINA (src/colecao-guardada.js), não este SW: o nome está aqui só pra o
// activate não apagar a cópia a cada deploy, que é quando ela mais serve.
const COLECAO_CACHE = "tcg-colecao-v1";
// Redes e índices do scanner (src/scan-motor.js, 2026-12-23): 12 a 16 MB que o worker
// dele guarda e limpa. Mesma razão da linha de cima: sem o nome aqui, todo deploy
// fazia quem escaneia baixar tudo de novo.
const SCAN_CACHE = "tcg-scan-v1";
const CACHES = [SHELL_CACHE, IMAGE_CACHE, DATA_CACHE, OPAQUE_TS_CACHE, META_CACHE, COLECAO_CACHE, SCAN_CACHE];

const IMAGE_HOSTS = new Set([
  "img.sleevu.app",               // espelho das imagens de carta no R2 (scripts/mirror-r2.mjs); imutável por URL
  "assets.tcgdex.net",            // cartas e logos do catálogo
  "images.pokemontcg.io",         // fallback de cartas EN
  "raw.githubusercontent.com",    // artes da PokéAPI (Pokédex)
  "tcgplayer-cdn.tcgplayer.com",  // imagens JP da PPT (onde a TCGdex não tem)
  "cards.lorcast.io",             // imagens de cartas do Lorcana (Lorcast)
  "cards.scryfall.io",            // imagens de cartas do Magic (Scryfall)
  "svgs.scryfall.io",             // ícones de set do Magic (Scryfall)
  "wsrv.nl"                       // proxy de resize (scans vintage do One Piece Carddass)
]);

// Imagens ESPELHADAS localmente (logos de set e os scans vintage baixados pelos
// mirror-*.mjs). Moram debaixo de /data/, então caíam na mesma rota do catálogo
// e disputavam os 3.000 slots do DATA_CACHE com os chunks — um jogo grande
// entrando expulsava os logos, que voltavam pra rede na visita seguinte. São
// imagens: pertencem ao IMAGE_CACHE, e são imutáveis de verdade (carta de 1999
// não muda; trocar um logo é subir arquivo com outro nome).
const LOCAL_IMAGE_RE = /\/(?:set-logos|vintage-images|vintage-images-2002)\//;

// Hosts onde a URL NÃO é imutável. O TCGplayer publica a carta assim que ela
// entra no catálogo, muitas vezes com uma arte provisória (a da carta base), e
// TROCA o arquivo na MESMA URL quando o scan real chega. Com cache-first puro
// isso congela a arte errada pra sempre — foi o que aconteceu com uma alt art
// de Gundam de um set de 2026: a miniatura (400x400, vista cedo) ficou com a
// arte da carta base, enquanto o popup (1000x1000, buscado depois) mostrava a
// certa. Duas URLs, dois momentos, duas artes.
// Aqui elas passam a valer pelo mesmo TTL das respostas opacas: servem do cache
// (rápido e offline), mas depois de 7 dias são conferidas de novo.
const MUTABLE_IMAGE_HOSTS = new Set(["tcgplayer-cdn.tcgplayer.com"]);
// O ESPELHO das imagens do TCGplayer (img.sleevu.app/tcgplayer-cdn…) herda a
// mesma regra (2026-10-08): o job regrava a mesma chave quando a arte muda na
// origem, e como imutável o aparelho ficava com a arte velha pra sempre.
const imagemMutavel = (url) => MUTABLE_IMAGE_HOSTS.has(url.hostname)
  || (url.hostname === "img.sleevu.app" && url.pathname.startsWith("/tcgplayer-cdn.tcgplayer.com/"));

// Esqueleto do app: arquivos que existem tanto local quanto em produção
// (os JS de src e o styles não são trocados pelo deploy; o HTML é, mas a
// estratégia network-first sempre busca a versão fresca quando há rede).
// Virada pra true no deploy (scripts/hash-assets.mjs), junto com o hash nos
// nomes. Ver o uso no install.
const HASHED_ASSETS = false; /* SLEEVU_HASHED */

// Páginas raras FICAM DE FORA (2026-10-08): admin.html (e os scripts dele, ~40 KB
// que iam pra todo visitante), faq.html, privacy.html e terms.html. O carimbo
// do build muda todo HTML a cada deploy, então cada página da lista desce de
// novo 5 a 6 vezes por dia em todo aparelho com o app. Visitadas uma vez, a
// navegação guarda a cópia delas como guarda qualquer outra (navigationFast).
const SHELL_ASSETS = [
  "./", "index.html", "home.html", "hub.html", "vintage.html", "pokedex.html", "lore.html", "sets.html", "artists.html",
  "trainers.html", "collection.html", "wishlist.html", "portfolio.html", "explore.html", "dashboard.html", "badges.html",
  "backup.html", "detail.html", "binders.html", "cards.html", "sales.html", "about.html", "whats-new.html", "blog.html", "lancamentos.html", "comparar.html", "help.html", "login.html", "settings.html", "profile.html",
  "decks.html", "my-decks.html", "pastas.html", "troca.html", "tools.html", "condition.html", "centering.html", "sleeves.html", "search.html", "account.html",
  "styles.css", "favicon.svg", "icon.svg", "assets/brand/sleevu-wordmark.svg", "manifest.json",
  // Fonte da marca (auto-hospedada): precisa estar no shell pra o app abrir
  // offline com a tipografia certa, sem "trocar de fonte" ao reconectar.
  "assets/fonts/outfit-latin.woff2", "assets/fonts/outfit-latin-ext.woff2",
  "src/theme.js", "src/game.js", "src/login-boot.js", "src/i18n.js", "src/i18n-docs.js", "src/i18n-decks.js", "src/i18n-binders.js", "src/i18n-pastas.js", "src/i18n-denuncia.js", "src/i18n-moderacao.js", "src/i18n-conecta.js", "src/i18n-links.js", "src/i18n-responsavel.js", "src/i18n-vendas.js", "src/i18n-lore.js", "src/i18n-entidades.js", "src/i18n-perfil.js", "src/i18n-novidades.js", "src/i18n-hoje.js", "src/i18n-blog.js", "src/i18n-ferramentas.js", "src/i18n-centering.js", "src/i18n-vintage.js", "src/shared.js", "src/app.js", "src/collection.js", "src/publicacao.js", "src/detail.js", "src/explore.js", "src/dashboard.js", "src/primeiros-passos.js", "src/badges.js", "src/lancamentos.js", "src/goldfish.js",
  "src/home.js", "src/hoje.js", "src/news.js", "src/wishlist.js", "src/portfolio.js", "src/binders.js",
  "src/backup.js", "src/graded-ui.js", "src/cards.js", "src/sales.js", "src/login.js", "src/hub.js", "src/vintage.js", "src/settings.js", "src/profile.js",
  // Mercado do jogo: a tela de Sets carrega (sets.html) e ele não estava aqui —
  // offline a tela pedia um arquivo que o cache não tinha.
  "src/mercado.js",
  // "Sobre" dos jogos vintage (2026-11-12): a tela de Sets carrega; offline,
  // a tela sem ele perderia o bloco da história.
  "src/sobre-jogo.js",
  "src/deck-rules.js", "src/decks.js", "src/pastas.js", "src/lore.js", "src/export-liga.js", "src/export-ui.js", "src/troca.js",
  // Artistas e Treinadores (2026-10-17): o desenho das duas telas.
  "src/entidades.js",
  // Pokédex (2026-10-17): o desenho da grade.
  "src/dex.js",
  // Denunciar e bloquear (2026-12-23): perfil, decks, binders e Configurações.
  "src/denuncia.js",
  // Links compartilhados, nas Configurações (2026-12-23).
  "src/meus-links.js",
  // O que a moderação tirou do ar (2026-12-23): Configurações.
  "src/aviso-moderacao.js",
  // Controle dos pais (2026-12-25): a tela nas Configurações e a peça que some
  // com os jogos. Offline ele tem de continuar valendo.
  "src/responsavel.js", "src/escondidos.js",
  // Perfil do celular (2026-10-26): a tela de ajustes (account.html).
  "src/perfil.js",
  // Ferramentas do HUB que são página própria (2026-10-01).
  "src/condicao.js", "src/sleeves.js",
  // Centering Tool v2 (centering.html): a página, o núcleo (geometria e
  // medida) e as tabelas das graduadoras. Offline desde a instalação de
  // propósito: ele é usado em loja e evento de cartas, com sinal ruim
  // (docs/PLANO-CENTERING-V2.md §9.3).
  "src/centering.js", "src/centering-core.js", "src/centering-graders.js",
  // Módulos que saíram do shared.js (2026-09-14): dois sob demanda e um por página.
  "src/backup-import.js", "src/card-rescue.js", "src/facets.js",
  // Envio dos erros de JS (2026-10-03): sob demanda, no primeiro erro da página.
  "src/erros.js",
  // Gráficos da tela da carta (o de preço em 2026-11-12; graduadas e Preço da
  // Comunidade em 2026-12-27): sob demanda, na primeira carta com série.
  // Offline a tela da carta segue desenhando os gráficos.
  "src/grafico-preco.js",
  "src/lojas.js",
  // Ordenar (2026-09-30): o menu e os critérios de toda grade de cartas.
  "src/ordenar.js",
  // Cápsula (2026-11-23): a ficha de toda grade de cartas (etiquetas, "Nome
  // (código)", bandeira · set · jogo). Sem ela no shell, offline a grade não
  // desenha: o variantTile do shared.js depende dela.
  "src/capsula.js",
  // Nomes em inglês dos sets vintage/japoneses (2026-10-08, saíram do shared.js):
  // carregado pelas telas de Sets, set e Coleção.
  "src/nomes-sets.js",
  // Fichário (2026-09-16): motor das páginas de bolsos, carregado pelo set e pela Coleção.
  // Resumo (2026-09-16): gráficos de raridade/tipo, carregados pelo set e pela Coleção.
  "src/binder-view.js", "src/insights.js",
  // As telas com as cartas da pessoa (Coleção, Painel, Explorar, Portfólio,
  // Desejos, Badges, Fichários) desenham da cópia guardada (2026-11-27).
  "src/colecao-guardada.js",
  // Busca (2026-12-09): recentes, mais vistas e sets novos debaixo do campo.
  "src/busca.js",
  // Vitrine (2026-09-27): o espaço das páginas de catálogo. Offline ele mostra
  // a vitrine da casa (a config vem do cache de dado); sem ele no shell a
  // página funcionaria igual, só sem o espaço.
  "src/ads.js",
  // Blog (2026-09-30): a lista e o que ela carrega. A casca do post
  // (blog-post.html) fica de fora: cada post é uma navegação própria, guardada
  // pela chave dela, e a casca crua não mostraria nada offline. O editor
  // (blog-editor) também: só quem escreve usa, não é pra todo visitante baixar.
  "src/blog-render.js", "src/blog.js"
];

// Tetos por cache (FIFO): imagens ~17KB cada; chunks de set são o catálogo.
//
// MAX_DATA precisa caber um CATÁLOGO INTEIRO, senão o FIFO come o começo da
// carga antes de ela terminar e o stale-while-revalidate nunca entrega a 2ª
// visita instantânea — que é a razão de ele existir. Os maiores hoje: Magic
// 648 chunks (1.296 com os pricing-chunks irmãos), YGO 1.182, Pokémon 906 em
// todas as línguas. Somam-se a isso os ~400 logos/símbolos de set, que moram no
// mesmo cache. 3.000 dá folga pro maior jogo + o que já estiver guardado; os
// chunks são pequenos comprimidos (dezenas de KB), então o pior caso fica na
// casa das dezenas de MB de Cache Storage.
// 1.500 imagens era um teto que a colecao media ja estourava: o FIFO e PURO
// (a entrada mais ANTIGA sai, mesmo sendo a carta que voce abre toda semana),
// entao quem tem 2.000 cartas nunca tinha a colecao inteira offline — e a tese
// local-first do site ("sua colecao funciona no busao") ficava pela metade.
// 4.000 cobre uma colecao grande com folga.
const MAX_IMAGES = 4000;
const MAX_DATA = 3000;

// O app (Capacitor, mobile/) carrega mais um arquivo em toda página. Só ele o
// usa, então só o precache dele o leva; o "SleevuApp" vem da casca
// (appendUserAgent, mobile/capacitor.config.json).
const NO_APP = /\bSleevuApp\//.test(self.navigator.userAgent);
if (NO_APP) SHELL_ASSETS.push("src/app-casca.js");

// Quantos arquivos do precache descem AO MESMO TEMPO no install. Eram todos
// de uma vez (~150, ~0,9 MB em brotli num install do zero): o install de um
// deploy novo disputava banda com os scripts da página aberta, que o
// navegador baixa com prioridade baixa. 6 é o que o navegador abre por host
// em HTTP/1.1 — a fila anda sem afogar a página.
const INSTALL_PARALELO = 6;
const ehPagina = (asset) => asset === "./" || /\.html$/.test(asset);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // Resultado por arquivo + a conta dos buracos lá embaixo: HTML/fonte/ícone
    // ausente não derruba a instalação; arquivo com hash ausente derruba.
    //
    // cache:reload fura o cache HTTP do navegador. Isso era OBRIGATÓRIO enquanto
    // os arquivos não tinham versão na URL: sem furar, a instalação podia gravar
    // uma cópia velha do deploy anterior. O custo é que TODO deploy re-baixava o
    // shell inteiro do zero, porque o SHELL_CACHE muda e o install roda de novo.
    // Com hash no nome (scripts/hash-assets.mjs, só em produção) a URL É a versão:
    // não existe cópia velha pra furar, e o install passa a reaproveitar o cache
    // do navegador — num deploy que mexe em 3 arquivos, só esses 3 saem da rede.
    // A flag é virada pelo mesmo passo que põe o hash; em dev, sem hash, o
    // reload continua sendo o comportamento certo.
    const req = (asset) => (HASHED_ASSETS ? new Request(asset) : new Request(asset, { cache: "reload" }));
    // NÃO usar cache.add: em produção o Pages redireciona hub.html -> /hub e o
    // add guardaria a resposta com a marca de redirect — que envenena o cache
    // (ver semRedirect). Busca, limpa a marca e grava sob o nome pedido.
    const baixa = async (asset) => {
      const res = await fetch(req(asset));
      if (!res || !res.ok) throw new Error(`${asset}: ${res ? res.status : "sem resposta"}`);
      await cache.put(asset, semRedirect(res));
    };
    // Fila com INSTALL_PARALELO pedidos no ar, as PÁGINAS por último: elas são
    // as que mais mudam (o carimbo do build muda todas a cada deploy) e as que
    // menos fazem falta — sem a cópia, a navegação só vai à rede.
    const ordem = SHELL_ASSETS.map((asset, i) => i).sort((a, b) => ehPagina(SHELL_ASSETS[a]) - ehPagina(SHELL_ASSETS[b]));
    const resultados = [];
    let proximo = 0;
    const fila = async () => {
      while (proximo < ordem.length) {
        const i = ordem[proximo++];
        const asset = SHELL_ASSETS[i];
        try { await baixa(asset).catch(() => baixa(asset)); resultados[i] = { status: "fulfilled" }; }
        catch (e) { resultados[i] = { status: "rejected", reason: e }; }
      }
    };
    await Promise.all(Array.from({ length: INSTALL_PARALELO }, fila));
    // Arquivo COM HASH que ficou de fora (rede oscilou, cota) é um shell com
    // buraco, e isso não pode assumir o comando: no próximo deploy o Pages
    // deixa de servir esta leva, e a página que sair deste cache pede um
    // arquivo que não está aqui nem lá — sem o boot.js ela não roda nada e
    // fica parada em "Carregando" (2026-09-29). A instalação falha, o SW atual
    // (completo) segue no comando e o navegador tenta de novo na próxima
    // checagem. HTML, fonte e ícone continuam opcionais: sem a cópia da
    // página, a navegação só vai à rede, que é o comportamento de sempre.
    const buracos = SHELL_ASSETS.filter((asset, i) => HASHED_URL_RE.test(asset) && resultados[i].status === "rejected");
    if (buracos.length) throw new Error(`precache incompleto: ${buracos.join(", ")}`);
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // Navigation preload: o navegador dispara a requisição da navegação EM
    // PARALELO com o boot do service worker, em vez de a página esperar o SW
    // acordar (50-300ms num Android médio, mais se o processo estava frio) pra
    // só então o fetch sair. Aqui é ganho puro, sem requisição extra: o
    // navigationFast já busca a rede em toda navegação — o preload só antecipa
    // essa mesma busca. Ignorado por quem não suporta.
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.enable(); } catch (e) { /* segue sem */ }
    }
    // Limpa TUDO que não é desta leva: o shell das versões anteriores (nome
    // com outro build id), caches renomeados e qualquer vestígio de SW antigo.
    // As páginas velhas ainda abertas recarregam sozinhas logo em seguida (o
    // shared.js compara o build no controllerchange), então nada precisa
    // sobreviver daqui.
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => !CACHES.includes(key)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

// A página pergunta "qual é o seu build?" quando um SW novo assume o comando
// (controllerchange no shared.js) e compara com o <meta name="sleevu-build">
// dela: se for outro, recarrega — é a única forma de a versão nova entrar
// sem deixar uma página velha rodando sem os arquivos dela. Responde pela
// porta do MessageChannel quando vier uma; senão, direto ao cliente.
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "sleevu:build") return;
  const resposta = { type: "sleevu:build", build: BUILD_ID, cache: SHELL_CACHE };
  if (event.ports && event.ports[0]) event.ports[0].postMessage(resposta);
  else if (event.source && event.source.postMessage) event.source.postMessage(resposta);
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  let url;
  try {
    url = new URL(event.request.url);
  } catch (error) {
    return;
  }

  // Os arquivos do scanner têm cache próprio (SCAN_CACHE), e parte dos pedidos é de um
  // TRECHO do arquivo (Range): o cache de imagens guardaria uma segunda cópia deles e
  // responderia o trecho com o arquivo inteiro.
  if ((url.hostname === "img.sleevu.app" && url.pathname.startsWith("/scan/")) || url.pathname.startsWith("/assets/vendor/onnxruntime-web-") || url.pathname.startsWith("/assets/scan/")) return;
  if (IMAGE_HOSTS.has(url.hostname)) {
    event.respondWith(cacheFirst(url, event));
    return;
  }
  if (url.origin === self.location.origin) {
    // A borda (/api/) e a Cloudflare (/cdn-cgi/) ficam com o navegador
    // (2026-10-08). A busca caía no networkFirst: o cache:"no-cache" anulava
    // os 5 min de cache HTTP da resposta, e cada busca ficava guardada no
    // shell até o próximo deploy, sem poda — três buscas no Explorar deixaram
    // 3,9 MB lá ("dragon" sozinha, 3,47 MB). Offline quem chama já tem o
    // caminho sem a borda (os chunks dos sets, que o SW guarda).
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/cdn-cgi/")) return;
    // Imagem espelhada aqui mesmo: mesmo tratamento das imagens de fora
    // (cache-first no IMAGE_CACHE), fora da fila do catálogo. Ver LOCAL_IMAGE_RE.
    if (LOCAL_IMAGE_RE.test(url.pathname) && event.request.mode !== "navigate") {
      event.respondWith(cacheFirst(url, event));
      return;
    }
    // Uma repetição bem-sucedida também precisa funcionar na próxima
    // abertura offline. Somente a marca exata de recuperação é descartada.
    if (url.search === "?sleevu_retry=1" && event.request.mode !== "navigate" &&
        (/^\/data\/.*\.(?:js|json)$/.test(url.pathname) || /^\/styles[\w.-]*\.css$/.test(url.pathname))) {
      event.respondWith(recuperaArquivo(event, url));
      return;
    }
    // Catálogo (data/): stale-while-revalidate. Ver a função pra o porquê.
    if (url.pathname.includes("/data/") && event.request.mode !== "navigate") {
      event.respondWith(staleWhileRevalidate(event));
      return;
    }
    // NAVEGAÇÃO: cache primeiro dentro de uma sessão ativa, rede primeiro na
    // primeira navegação depois de um tempo parado. Ver navigationFast — o
    // porquê de cada lado está lá.
    if (event.request.mode === "navigate") {
      event.respondWith(navegacao(event, url));
      return;
    }
    // Assets IMUTÁVEIS POR URL: o hash no nome (produção) e o rename-por-versão
    // das fontes tornam revalidação desperdício — o conteúdo de uma URL nunca
    // muda. cache-first zera os round-trips que o networkFirst (cache:no-cache)
    // fazia em toda carga, um por arquivo do shell. Em dev não há hash, o
    // padrão não casa e tudo segue no networkFirst (revalidar é o certo lá).
    // /assets/ (logos de jogo e de loja, ícones, wordmark): mesma natureza das
    // fontes — imutável por URL, trocado por RENAME. Só em produção
    // (HASHED_ASSETS), onde o _headers já os marca immutable; em dev revalidar
    // segue certo, senão editar uma arte local não apareceria. Sem isto o hub
    // — a porta de entrada — pagava ~20 requisições condicionais por abertura.
    if (HASHED_URL_RE.test(url.pathname) || url.pathname.includes("/assets/fonts/")
      || (HASHED_ASSETS && url.pathname.includes("/assets/"))) {
      event.respondWith(assetCacheFirst(event.request, event));
      return;
    }
    event.respondWith(networkFirst(event.request, url, event));
    return;
  }
  // Outras origens (ex.: JSON da PokéAPI): deixa o navegador tratar.
});

// NÃO usar circuit breaker nem AbortSignal.timeout artificial aqui: numa página
// pesada com o cache VAZIO (ex.: logo após um bump de versão do cache), o
// navegador enfileira as imagens (6 conexões/host) e o timeout, que conta o tempo
// NA FILA, abortava as do fim sem nem começar — o breaker então contava como
// falha e, ao estourar o limite, bloqueava o host inteiro, quebrando a grade em
// massa. Sem timeout, cada imagem espera a vez e carrega; o navegador tem seu
// próprio timeout de conexão pro caso raro de CDN realmente fora, e o <img> tem
// onerror/fallback na página.

// Imagens: serve do cache; em miss busca (cors → resposta não-opaca, cacheável
// sem o padding de cota), e em falha de rede deixa o <img> cair no onerror.
// Respostas OPACAS (no-cors) escondem o status: um 404/500 do CDN entra no
// cache parecendo imagem e, em cache-first, seria servido quebrado PARA SEMPRE.
// Solução: entradas opacas ganham um TTL (timestamp num cache paralelo) e são
// re-buscadas depois de 7 dias; as cors (status visível, só entra ok) ficam
// imutáveis como sempre.
const OPAQUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
async function opaqueFresh(href) {
  try {
    const meta = await (await caches.open(OPAQUE_TS_CACHE)).match(href);
    if (!meta) return false;
    return (Date.now() - Number(await meta.text())) < OPAQUE_TTL_MS;
  } catch (e) { return true; } // sem metadado legível: não força refetch
}
async function markOpaque(href) {
  try { await (await caches.open(OPAQUE_TS_CACHE)).put(href, new Response(String(Date.now()))); } catch (e) { /* ignora */ }
}

// Em tempo de uso, Cache Storage indisponível equivale a uma falta de cache.
// A instalação continua exigindo o shell completo.
async function abreCache(nome) {
  try { return await caches.open(nome); } catch { return null; }
}
async function buscaCache(cache, chave, opcoes) {
  try { return await cache?.match(chave, opcoes); } catch { return undefined; }
}
function guarda(event, cache, chave, resposta, depois) {
  if (!cache) return;
  try {
    const copia = resposta.clone();
    const gravacao = cache.put(chave, event?.request?.mode === "navigate" ? semRedirect(copia) : copia).then(depois).catch(() => {});
    event?.waitUntil(gravacao);
  } catch { /* uma falha local não invalida a resposta da rede */ }
}

async function cacheFirst(url, event) {
  const cache = await abreCache(IMAGE_CACHE);
  const cached = await buscaCache(cache, url.href);
  // Host de URL mutável (TCGplayer): mesma regra de validade das opacas. Sem o
  // carimbo (entrada antiga, de antes desta regra) trata como vencida — é uma
  // requisição a mais UMA vez, e é justamente a que conserta a arte errada.
  const revalidar = imagemMutavel(url) && !(await opaqueFresh(url.href));
  if (cached && !revalidar && (cached.type !== "opaque" || await opaqueFresh(url.href))) return cached;
  // 1) cors PRIMEIRO: se o host responde (mesmo com erro), o status é VISÍVEL.
  //    - ok         -> cacheia (imutável por URL) e retorna;
  //    - erro (404/5xx) -> devolve pro <img> (onerror/fallback) e NÃO cacheia,
  //      pra não cravar um 404 transitório no cache por dias. NÃO cai pro no-cors
  //      (que esconderia o status).
  try {
    // Revalidação de imagem mutável fura o cache HTTP (no-cache = pedido
    // condicional, 304 se nada mudou): sem isso o navegador devolvia a própria
    // cópia velha — a do espelho veio com immutable de um ano até 2026-10-08.
    const res = await fetch(url.href, { mode: "cors", credentials: "omit", cache: revalidar ? "no-cache" : "default" });
    if (res && res.ok) {
      // Só renova a validade se a nova imagem realmente foi gravada.
      guarda(event, cache, url.href, res, imagemMutavel(url) ? () => markOpaque(url.href) : undefined);
      maybeTrimImages();
      return res;
    }
    // Erro visível: não polui o cache. Com cópia guardada (a revalidação do
    // host mutável, ou a opaca vencida), a cópia vale mais que o erro.
    if (res) return cached || res;
  } catch (e) { /* cors rejeitado -> host sem CORS, tenta no-cors abaixo */ }
  // 2) no-cors: só pros hosts que REJEITAM cors (ex.: cards.lorcast.io do Lorcana).
  //    A resposta opaca esconde o status, então ganha TTL (opaqueFresh) pra se
  //    auto-curar se for um erro escondido.
  try {
    const res = await fetch(url.href, { mode: "no-cors", credentials: "omit" });
    if (res && res.type === "opaque") {
      guarda(event, cache, url.href, res, () => markOpaque(url.href));
      maybeTrimImages();
      return res;
    }
  } catch (e) { /* falhou de vez */ }
  return cached || Response.error();
}

// App shell e dados: rede primeiro (sempre fresco quando online), cache como
// rede de segurança offline.
// Catálogo (data/): responde do CACHE na hora e revalida em segundo plano.
//
// Por que não network-first como o resto: a Coleção/Portfólio/Dashboard pedem
// dezenas de arquivos de catálogo por abertura, e network-first paga o
// round-trip de TODOS eles mesmo quando nada mudou (o 304 é barato em bytes,
// não em latência — no celular são ~40-150ms cada, em fila de 6 por host).
// Como o catálogo só muda no build (semanal pros preços), servir a cópia local
// e atualizar atrás é a troca certa: a 2ª visita abre instantânea e o dado
// fica, no pior caso, UMA visita atrasado.
//
// A revalidação roda mesmo quando o cache respondeu (waitUntil segura o SW
// vivo até ela terminar); falha de rede é silenciosa — já respondemos.
// src/<nome>.<8 hex>.js|css(.map) — o formato que o hash-assets.mjs produz.
const HASHED_URL_RE = /\.[0-9a-f]{8}\.(?:js|css)(?:\.map)?$/;

// Ignore a entrada que falhou, inclusive se veio do cache. Gravar na
// chave original evita ter um segundo manifesto envelhecendo em paralelo.
async function recuperaArquivo(event, url) {
  const dados = url.pathname.startsWith("/data/");
  const tipo = dados ? (/\.json$/.test(url.pathname) ? /json/i : /javascript/i) : /text\/css/i;
  try {
    const res = await fetch(event.request, { cache: "reload" });
    if (res.ok && !res.redirected && tipo.test(res.headers.get("content-type") || "")) {
      const nome = dados ? DATA_CACHE : SHELL_CACHE;
      guarda(event, await abreCache(nome), url.origin + url.pathname, res);
      if (dados) maybeTrim(DATA_CACHE, MAX_DATA);
    }
    return res;
  } catch (e) { return Response.error(); }
}

async function assetCacheFirst(request, event) {
  const cached = await buscaCache(globalThis.caches, request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      guarda(event, await abreCache(SHELL_CACHE), request, response);
    }
    return response;
  } catch (e) { return Response.error(); } // offline sem cópia: erro de rede, sem rejeição solta
}

// Chave de cache de uma navegação: UMA por página, seja como for que ela é
// pedida. "/portfolio", "/portfolio?tab=x" e "/portfolio.html" são a mesma
// entrada — a que o precache do install grava ("portfolio.html", resolvida
// contra a origem). Antes a navegação gravava em "/portfolio" (URL limpa do
// Pages) e o precache em "/portfolio.html": duas entradas, e na leitura a da
// navegação vinha primeiro — o deploy novo precacheava a página certa e a
// navegação seguinte entregava a VELHA, que pedia arquivos com hash já
// apagados. Era o Portfólio "antigo e quebrado antes do novo".
// "/" é a raiz (o install guarda "./"); /users/<handle> é reescrito pelo
// Pages pra collection.html, então LÊ a mesma entrada (uma por perfil
// visitado não faria sentido). Só lê: a resposta do perfil não é gravada
// nela (ver ehPerfilPublico).
// /games/<jogo> é a tela de Sets servida no endereço do jogo
// (functions/games/) e tem entrada própria, como qualquer página: a borda põe
// nela o título e o índice DAQUELE jogo, e uma entrada só pra todos entregaria,
// na troca de jogo dentro da sessão, a cópia do anterior (a aba do Star Wars
// com o título do One Piece, visto no preview em 2026-09-30).
function chaveDeNavegacao(url) {
  const u = new URL(url);
  u.search = "";
  u.hash = "";
  if (u.pathname.endsWith("/")) return u.href; // raiz do site (ou do escopo, em dev sob subpasta)
  if (u.pathname.startsWith("/users/")) u.pathname = "/collection.html";
  else if (!/\.html$/.test(u.pathname)) u.pathname += ".html";
  return u.href;
}

// Perfil público (/users/<handle>[/…]). A borda (functions/users/) devolve a
// collection.html com o título, o canonical e o Open Graph DAQUELA pessoa, e
// sem o data-i18n do <title>. Gravada na entrada da collection.html, a
// "Minha Coleção" aberta em seguida (cache na hora, dentro da sessão) vinha
// com o nome do outro na aba e no histórico até a carga seguinte: nada no
// cliente repõe o título fora do modo perfil. Mesma família do /games/<jogo>
// com o título do jogo anterior (2026-09-30). O perfil segue abrindo na hora
// pela cópia genérica, que o install e a própria /collection mantêm.
function ehPerfilPublico(url) {
  return new URL(url).pathname.startsWith("/users/");
}

// Cópia de reserva de uma navegação sem entrada própria (ou null). A tela de
// um jogo ainda não visitado (/games/<jogo>) usa a do sets.html, e a de um set
// ou de uma carta (/games/<jogo>/<set>[/<carta>], desde 2026-10-01) usa a do
// detail.html: as duas o install guarda, com o título genérico, e o jogo, o
// set e a carta saem do endereço (game.js e detail.js). É o que mantém essas
// telas abrindo offline, como o /sets?game=x e o /detail?type=set&… sempre
// abriram, e na hora dentro da sessão (a rede atualiza a entrada por trás).
function reservaDaNavegacao(url) {
  const p = new URL(url).pathname;
  if (/^\/games\/[a-z0-9-]+$/.test(p)) return new URL("sets.html", self.location).href;
  if (/^\/games\/[a-z0-9-]+\/[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(p)) return new URL("detail.html", self.location).href;
  return null;
}

// Endereços antigos das ferramentas (301 no _redirects desde 2026-10-01):
// offline o 301 não chega, e o install da v269 já não guarda condicao.html nem
// ferramentas.html — um atalho salvo (web clip do iOS) pro Guia de condição
// caía na tela de "sem conexão" com o condition.html no cache. SÓ a reserva
// final do offline usa isto: online (e na sessão ativa) o redirect segue, a
// barra troca pro endereço novo e o menu acende a página certa (o shared.js
// tira o nome da página do location.pathname).
function enderecoNovo(url) {
  const m = /^\/(condicao|ferramentas)(?:\.html)?$/.exec(new URL(url).pathname);
  return m ? new URL({ condicao: "condition.html", ferramentas: "tools.html" }[m[1]], self.location).href : null;
}

// Quanto tempo uma confirmação da rede vale. Dentro desta janela a navegação
// é cache-first (a página aparece na hora, a rede atualiza por trás — o
// ganho do 4G que o network-first de antes não dava: toda troca de tela
// esperava a rede, sem timeout, com o site inteiro no aparelho). Passado
// isso, a próxima navegação vai à rede PRIMEIRO: é quase sempre a primeira
// abertura do dia, e o site publica todo dia às 06:20 — é aí que uma versão
// nova pode existir, e a página precisa ser a nova de cara, sem passar por
// uma velha antes. A busca da rede já sai em paralelo (navigation preload),
// então esperar por ela custa só o que ela demora; o teto abaixo é a
// garantia pro 4G morto: passou, a cópia local entra e a rede atualiza atrás.
const CONFIRMACAO_VALE_MS = 10 * 60 * 1000;
const REDE_PRIMEIRO_TETO_MS = 2500;
async function confirmadoHaPouco() {
  try {
    const meta = await (await caches.open(META_CACHE)).match("shell-confirmado");
    if (!meta) return false;
    return (Date.now() - Number(await meta.text())) < CONFIRMACAO_VALE_MS;
  } catch (e) { return false; }
}
async function marcaConfirmacao() {
  try { await (await caches.open(META_CACHE)).put("shell-confirmado", new Response(String(Date.now()))); } catch (e) { /* ignora */ }
}

// Resposta com a marca `redirected` NÃO PODE responder uma navegação: o
// navegador a troca por erro de rede (regra de segurança contra redirect
// escondido), e o usuário vê a tela de "site fora do ar". Em produção o Pages
// redireciona hub.html -> /hub, então qualquer resposta que seguiu esse
// redirect carrega a marca — o precache guardava exatamente isso, e a PRIMEIRA
// navegação depois de cada deploy dava erro até um F5 regravar a cópia limpa.
// Regravar o corpo numa Response nova derruba a marca; o resto é idêntico.
function semRedirect(res) {
  if (!res || !res.redirected) return res;
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

// Build de uma resposta HTML: o <meta name="sleevu-build"> que o hash-assets
// carimba em toda página no deploy. null = não dá pra saber (não é HTML, corpo
// ilegível); "" = página sem carimbo (dev).
async function buildDoHtml(response) {
  try {
    if (!/html/i.test(response.headers.get("content-type") || "")) return null;
    const texto = await response.clone().text();
    const m = texto.match(/<meta name="sleevu-build" content="([^"]*)">/);
    return m ? m[1] : "";
  } catch (e) { return null; }
}

// HTML de OUTRA leva chegou da rede: saiu deploy e este SW ainda é o antigo.
// Não guarda essa página aqui (ela pede arquivos que este cache não tem e o SW
// novo vai precacheá-la no cache dele). A atualização do SW quem pede é a
// PÁGINA, depois da carga e de um respiro (o register no shared.js compara o
// build dela com o deste SW). Até 2026-10-08 o pedido saía daqui, no meio da
// navegação: o install do SW novo baixava o shell inteiro junto com os
// scripts da página que acabava de chegar — com 5 a 6 deploys por dia, era a
// primeira abertura depois de cada um, no aparelho de quem mais usa o app.

// A resposta acabou de vir do SERVIDOR? A cópia que o cache HTTP do navegador
// devolve guarda o Date de quando foi baixada; a do servidor traz o de agora.
// Navegação de histórico (force-cache) nunca conta como "agora", e relógio do
// aparelho fora por mais de 2 min também não — aí confere sempre, como antes.
function veioDoServidorAgora(request, response) {
  if (request.cache === "force-cache" || request.cache === "only-if-cached") return false;
  const data = Date.parse((response.headers && response.headers.get("date")) || "");
  return Math.abs(Date.now() - data) < 2 * 60 * 1000;
}

// A página que a REDE entrega pra esta navegação, e o build dela.
//
// A "rede" daqui nem sempre é a rede. O navigation preload e o fetch(request)
// passam pelo cache HTTP do navegador, e numa navegação de HISTÓRICO (voltar,
// avançar, o PWA restaurado depois de o sistema matá-lo em segundo plano) o
// pedido sai com cache "force-cache": o navegador entrega a cópia que guardou
// daquela URL SEM revalidar, com no-cache ou não — o WebKit guarda toda página
// principal justamente pra isso. Essa cópia é da leva em que a pessoa abriu a
// tela (ontem, três deploys atrás), e os arquivos com hash que ela pede já não
// existem: o SW novo apagou o cache da leva dela e o Pages só serve a atual
// (um ou outro ainda escapa pelo cache da CDN, por sorte). Sem o boot.js a
// página não roda NADA — nem o i18n, nem o menu, nem a barra de baixo, nem o
// aviso de versão nova — e fica parada em "Carregando" pra sempre. É o set que
// "não abria" no PWA do iPhone em 2026-09-29; o mesmo HTML vale pra qualquer
// página, e o detail é o mais exposto porque cada set tem a SUA cópia guardada.
//
// Por isso HTML de outro build não é entregue sem conferir: pede de novo direto
// ao servidor (cache "reload" fura o cache HTTP e ainda troca a cópia velha
// guardada). Se a conferida for desta leva, era só a cópia velha; se ainda for
// outra, é deploy novo de verdade — e os arquivos dela existem no servidor.
// redirect "manual" porque a resposta vai direto pra navegação, que recusa
// resposta redirecionada (ver semRedirect); o redirect opaco o navegador segue.
// Sem rede pra conferir, a navegação cai na cópia deste cache (a da leva certa).
// A conferência só acontece quando a resposta PODE ter saído do cache HTTP
// (veioDoServidorAgora): a que acabou de vir do servidor já é a leva atual, e
// pedir de novo baixava o mesmo HTML duas vezes na primeira abertura depois
// de cada deploy.
async function paginaDaRede(event) {
  const request = event.request;
  // preloadResponse: a resposta que o navegador já começou a buscar enquanto o
  // SW acordava (ver navigationPreload no activate). Quando não houver (browser
  // sem suporte, ou preload desligado), busca normalmente.
  let response = (await event.preloadResponse) || await fetch(request);
  let build = response && response.ok ? await buildDoHtml(response) : null;
  if (HASHED_ASSETS && build !== null && build !== BUILD_ID && !veioDoServidorAgora(request, response)) {
    response = await fetch(request.url, { cache: "reload", redirect: "manual" });
    build = response && response.ok ? await buildDoHtml(response) : null;
  }
  return { response, build };
}

// A pessoa pediu ESTA tela de novo: recarregou, ou tocou num link pra ela
// mesma — o "Tentar de novo" da saída de emergência é um href="" (ver
// .falha-boot no styles.css). Aí a cópia da sessão não serve de resposta
// imediata: se foi a tela entregue que veio quebrada, entregá-la de novo
// prende a pessoa no mesmo lugar. Vai à rede primeiro, como na volta depois
// de parado. (Medido no Chromium: recarregar chega com cache "no-cache"; link
// pra própria URL, com o referrer igual à URL.)
function pediuDeNovo(request) {
  if (request.cache === "reload" || request.cache === "no-cache" || request.cache === "no-store") return true;
  try { return !!request.referrer && new URL(request.referrer).href === new URL(request.url).href; } catch (e) { return false; }
}

// A 1.0.0 do app (mobile/) abre em /hub, e a entrada dele é o /home. Até 2027-01-01
// quem levava era só o theme.js: o /hub entrava e, no <head>, trocava de página. No
// Android 15+ a casca pergunta à página que acabou de aparecer se ela vai atrás das
// barras; com duas páginas seguidas, a pergunta do /hub às vezes caía num /home
// ainda vazio, a resposta era "não" e a tela pulava 49 px. Trocar aqui, antes de
// existir página, deixa uma só. Isto é pra quem está com a 1.0.0 da loja: a casca
// seguinte abre direto em /home. Sem este SW (a 1ª abertura de todas), quem troca é
// a functions/hub.js.
// "Abrindo" = sem tela do site de pé e sem ter vindo de uma: o Jogos da barra de
// baixo também é o /hub, e esse abre normal.
async function abrindoOApp(event, url) {
  if (!NO_APP || !/^\/hub(?:\.html)?$/.test(url.pathname)) return false;
  if ((event.request.referrer || "").startsWith(self.location.origin + "/")) return false;
  try {
    return !(await self.clients.matchAll({ type: "window", includeUncontrolled: true })).length;
  } catch (e) { return false; } // sem resposta: o theme.js leva, como antes
}
async function navegacao(event, url) {
  if (!(await abrindoOApp(event, url))) return navigationFast(event);
  // O pedido do /hub já saiu (navigation preload) e não serve pra nada: só não pode
  // ficar solto.
  event.waitUntil(Promise.resolve(event.preloadResponse).catch(() => {}));
  return Response.redirect(new URL("/home", self.location.origin).href, 302);
}

// Navegações. Dois modos, decididos por confirmadoHaPouco():
//   - sessão ativa: cache -> resposta imediata; rede -> atualiza o cache por
//     trás (e renova a confirmação);
//   - primeira navegação depois de parado (ou dev, sem hash nos assets, ou a
//     mesma tela pedida de novo — ver pediuDeNovo): rede primeiro, com teto;
//     estourou ou falhou, vai a cópia local.
// A chave ignora a query (detail.html?type=X é a MESMA página) e unifica os
// formatos (ver chaveDeNavegacao). Em dev (HASHED_ASSETS=false) é sempre rede
// primeiro: sem hash no nome, revalidar é o certo — senão editar uma página
// local mostraria a anterior.
async function navigationFast(event) {
  const request = event.request;
  const cache = await abreCache(SHELL_CACHE);
  const chave = chaveDeNavegacao(request.url);
  const reserva = reservaDaNavegacao(request.url);
  const cached = (await buscaCache(cache, chave)) || (reserva ? await buscaCache(cache, reserva) : undefined);
  const rede = paginaDaRede(event)
    .then(({ response, build }) => {
      // Página de outra leva não entra neste cache (ver veioDoServidorAgora).
      if (response && response.ok && (build === null || build === BUILD_ID)) {
        if (!ehPerfilPublico(request.url)) guarda(event, cache, chave, response);
        event.waitUntil(marcaConfirmacao());
      }
      return response;
    }).catch(() => null);
  const fresco = HASHED_ASSETS && cached && !pediuDeNovo(request) && await confirmadoHaPouco();
  if (fresco) {
    event.waitUntil(rede);
    // semRedirect também na SAÍDA: sara na hora um cache antigo já envenenado,
    // sem esperar o bump de versão descartá-lo.
    return semRedirect(cached);
  }
  // Rede primeiro. Com cópia local, espera no máximo o teto; sem ela, espera
  // o que for preciso (não há nada melhor pra mostrar).
  let resposta = null;
  if (cached) {
    resposta = await Promise.race([rede, new Promise((resolve) => setTimeout(() => resolve(null), REDE_PRIMEIRO_TETO_MS))]);
    if (!resposta) event.waitUntil(rede); // a rede termina por trás e grava pra próxima
  } else {
    resposta = await rede;
  }
  // Erro do SERVIDOR (5xx) com cópia guardada: a cópia vale mais que a página
  // de erro. 404 não entra aqui — página que deixou de existir é resposta.
  if (resposta && !(cached && resposta.status >= 500)) return resposta;
  const novo = enderecoNovo(request.url);
  return semRedirect(cached) || (novo && semRedirect(await buscaCache(cache, novo))) || semRedirect(await buscaCache(globalThis.caches, request, { ignoreSearch: true })) || Response.error();
}

// Arquivos-ÍNDICE do catálogo: o manifest, os mapas de /games (game-pages), as
// fatias de índice e os nomes do Ctrl+K. São poucos e pequenos, e dizem QUAIS
// sets existem.
const INDICE_DO_CATALOGO = /\/(manifest\.generated\.js|indexes-[^/]+\.json|cmdk-names[^/]*\.json)$|\/game-pages\//;

async function staleWhileRevalidate(event) {
  const request = event.request;
  const cache = await abreCache(DATA_CACHE);
  const cached = await buscaCache(cache, request);
  // Sem cache:"no-cache" nos CHUNKS: agora que o _headers dá /data/* um
  // Cache-Control real (max-age=3600, swr=86400), forçar revalidação anulava
  // esse cache HTTP e cada chunk pagava uma requisição condicional em toda
  // revisita. Deixar o padrão permite o navegador servir do próprio cache
  // enquanto fresco.
  // Os arquivos-índice revalidam com no-cache (2026-10-08): pelo cache HTTP a
  // revalidação daqui recebia a cópia velha do próprio navegador, então o
  // índice ficava DOIS deploys atrás — no dia de lançamento a lista de Sets não
  // mostrava o set novo e a tela dele abria vazia. A condicional devolve 304
  // quando nada mudou, e é por trás: a página não espera.
  const indice = INDICE_DO_CATALOGO.test(new URL(request.url).pathname);
  const rede = fetch(request, indice ? { cache: "no-cache" } : undefined).then((response) => {
    if (response && response.ok) {
      guarda(event, cache, request, response);
      maybeTrim(DATA_CACHE, MAX_DATA);
    }
    return response;
  }).catch(() => null);
  if (cached) {
    event.waitUntil(rede);
    return cached;
  }
  return (await rede) || Response.error();
}

async function networkFirst(request, url, event) {
  const cacheName = url.pathname.includes("/data/") ? DATA_CACHE : SHELL_CACHE;
  // Recursos do app (CSS/JS/dados) têm cache HTTP de 4h e URL sem versão; ao
  // navegar, o navegador serviria a cópia velha. cache:"no-cache" força revalidar
  // (ETag → 304 barato, ou 200 fresco no deploy). HTML (navigate) já vem dinâmico.
  const init = request.mode === "navigate" ? undefined : { cache: "no-cache" };
  try {
    const response = await fetch(request, init);
    if (response && response.ok) {
      guarda(event, await abreCache(cacheName), request, response);
      maybeTrim(cacheName, cacheName === DATA_CACHE ? MAX_DATA : Infinity);
      return response;
    }
    // 404/5xx com cópia guardada deste arquivo: entrega a cópia (um deploy que
    // saiu pela metade ou o servidor soluçando não apagam o que já funcionava).
    const guardada = response && response.status >= 400 && request.mode !== "navigate" ? await buscaCache(globalThis.caches, request) : null;
    return guardada || response;
  } catch (error) {
    // Offline: navegações ignoram a query (detail.html?type=... → detail.html).
    const cached = await buscaCache(globalThis.caches, request, { ignoreSearch: request.mode === "navigate" });
    return (request.mode === "navigate" ? semRedirect(cached) : cached) || Response.error();
  }
}

// Web push (quedas da wishlist, enviado pelo robô semanal): mostra a notificação
// e, no toque, abre a wishlist (foca uma aba existente do site se houver).
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* payload não-JSON */ }
  // Bolinha no ÍCONE do app instalado, além da notificação. A notificação some
  // da bandeja quando a pessoa limpa; a bolinha fica até o app ser aberto — que
  // é o ponto de um aviso de queda de preço: ele vale enquanto a queda vale.
  // API progressiva: onde não existe (iOS fora do PWA instalado), o `?.` cobre.
  event.waitUntil(Promise.all([
    self.registration.showNotification(data.title || "Sleevu", {
      body: data.body || "",
      icon: "apple-touch-icon.png",
      badge: "apple-touch-icon.png",
      data: { url: data.url || "wishlist.html" }
    }),
    Promise.resolve().then(() => self.navigator && self.navigator.setAppBadge && self.navigator.setAppBadge(1)).catch(() => {})
  ]));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Clamp de origem: data.url vem do payload do push. A assinatura VAPID já barra
  // remetente forjado, mas um destino cross-origin aqui não teria motivo — cai na
  // wishlist. openWindow abriria qualquer origem; navigate recusa, mas melhor não depender disso.
  let alvo = new URL((event.notification.data && event.notification.data.url) || "wishlist.html", self.location.href);
  if (alvo.origin !== self.location.origin) alvo = new URL("wishlist.html", self.location.href);
  const url = alvo.href;
  event.waitUntil((async () => {
    const wins = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) { if (w.url.startsWith(self.location.origin)) { w.navigate(url); return w.focus(); } }
    return clients.openWindow(url);
  })());
});

// A poda enumera o cache INTEIRO (cache.keys() materializa até MAX_DATA
// Requests). Chamada a cada put, uma grade de 60 tiles com cache frio = 60
// varreduras completas na thread do SW, que é a mesma que responde todo fetch.
// O contador amortiza: enumera só a cada ~50 gravações. Entre podas o cache
// pode passar do teto por até ~50 entradas — irrelevante nos tetos atuais.
//
// O caminho das IMAGENS chamava trim() direto e era o pior caso justamente: a
// grade fria é exatamente a hora em que o SW mais precisa responder rápido.
// Um contador por caminho (2026-10-13): dividido, as gravações de dado
// zeravam o das imagens, e a poda delas podia não chegar nunca.
let putsDesdePoda = 0;
let putsDesdePodaImg = 0;
// Teto EFETIVO das imagens. O FIFO conta entradas, nao bytes — e depois do
// srcset (P4) uma entrada pode ser a variante de 600px (~48 KB) em vez da de
// 245px (~14 KB), entao o mesmo 4.000 significa ~55 MB num desktop 1x e ~190 MB
// num celular 3x. Em vez de escolher um numero que serve mal aos dois, pergunta
// ao navegador quanto da cota ja foi: sob pressao o teto cai, e as imagens (que
// se re-baixam) cedem lugar antes do catalogo e da colecao, que nao se re-fazem.
// Sem storage.estimate (Safari antigo) segue o teto fixo, como antes.
async function tetoDeImagens() {
  try {
    if (!self.navigator || !navigator.storage || !navigator.storage.estimate) return MAX_IMAGES;
    const { usage, quota } = await navigator.storage.estimate();
    if (!usage || !quota) return MAX_IMAGES;
    const uso = usage / quota;
    if (uso > 0.9) return Math.round(MAX_IMAGES / 4);
    if (uso > 0.8) return Math.round(MAX_IMAGES / 2);
  } catch (e) { /* sem estimativa: teto fixo */ }
  return MAX_IMAGES;
}

function maybeTrimImages() {
  if (++putsDesdePodaImg < 50) return;
  putsDesdePodaImg = 0;
  tetoDeImagens().then((teto) => trim(IMAGE_CACHE, teto)).catch(() => {});
}

function maybeTrim(cacheName, maxEntries) {
  if (!Number.isFinite(maxEntries)) return;
  if (++putsDesdePoda < 50) return;
  putsDesdePoda = 0;
  trim(cacheName, maxEntries);
}

async function trim(cacheName, maxEntries) {
  if (!Number.isFinite(maxEntries)) return;
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  const excess = keys.length - maxEntries;
  // O carimbo de validade das imagens mutáveis (markOpaque) mora em cache
  // próprio e sai junto com a imagem: antes ele ficava pra sempre, crescendo
  // sem teto e contando no uso que o tetoDeImagens mede.
  const carimbos = cacheName === IMAGE_CACHE && excess > 0 ? await caches.open(OPAQUE_TS_CACHE) : null;
  // keys() vem na ordem de inserção: remover os primeiros é um FIFO simples.
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
    if (carimbos) await carimbos.delete(keys[i].url);
  }
}

# SEO e indexação

Como o Sleevu entra nos buscadores (Google, Bing e os que ele alimenta, as
buscas de IA) e como conferir se entrou. Uma parte mora no código; a outra é
configuração fora do repositório (Search Console, Bing Webmaster Tools,
Cloudflare), que só o Fernando consegue mexer.

**Plano de SEO/GEO de 2026-12 (em andamento).** A execução do *SEO & GEO
Master Plan* (auditoria, status por tarefa, decisões, QA e a política de
indexação em vigor) mora em [docs/seo/](seo/IMPLEMENTATION.md). Uma sessão
que for continuar esse trabalho começa pelo `docs/seo/IMPLEMENTATION.md`.

**Inglês como idioma principal (2026-12-03, em andamento).** O inglês vai ser
o único idioma indexado nas URLs da raiz, e pt/es viram idiomas de interface
(o blog segue com pt-BR indexado). O plano em passos é o ADR-6 do
`docs/seo/IMPLEMENTATION.md`; o modelo de idiomas (quem decide, o que se
traduz, o que o robô lê, como entra um idioma novo) é o
[docs/IDIOMAS.md](IDIOMAS.md). Desde o passo 3 (2026-12-04), todo o `/games`
(jogo, set, carta, a lista de jogos, artista e deck) sai em inglês na raiz, e
desde o passo 4 (no mesmo dia) também as páginas fixas (home, hub, FAQ…). O
que está escrito abaixo sobre pt-BR como idioma das URLs é histórico; hoje só
o blog é indexado em pt-BR.

## Ponto de partida (2026-09-30)

Medido ao vivo no dia em que este registro nasceu:

- **Google**: umas 6 páginas das 7.809 do sitemap. Eram a home e o /terms no
  `sleevu.app`, e /novidades, /sets, /artists e /graded no `www.sleevu.app`.
  Os títulos estavam em inglês ("Sleevu - For Collectors!"), porque o Googlebot
  renderiza com o navegador em en-US. "sleevu" no Google Brasil não trazia o
  site na primeira página. No Google dos EUA vinha "você quis dizer: sleeve" e
  três páginas do site.
- **Bing** (e por tabela DuckDuckGo, Yahoo, Ecosia e a busca do ChatGPT e do
  Copilot): nenhuma página. **Brave**: nenhuma.
- `www.sleevu.app` respondia 200 com o site inteiro, e o Google indexou páginas
  nele. `tcg-collector.pages.dev` também respondia 200, mas sem páginas
  indexadas, porque o canonical segura.
- `sleevu.com.br` fora do ar: a raiz sem registro DNS, o www com erro 1016.
- A Cloudflare devolvia 403 pros robôs de **treino** de IA (GPTBot, ClaudeBot,
  CCBot, Amazonbot, Bytespider, cohere-ai). Os de **busca** de IA passavam
  (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, PerplexityBot).

## O que o código faz

| Onde | O quê |
|---|---|
| `scripts/prerender-catalog.mjs` | páginas estáticas da lista de jogos, de artista e de deck, com o texto já no HTML, em inglês desde 2026-12-04 (`IDIOMA_ESTATICA`); os mapas que a borda lê (`data/game-pages/`). A variante em inglês de cada set (`<set>-en`) só sai pra jogo fora de `JOGOS_RAIZ_EN`, e hoje não há nenhum |
| `functions/games/[[path]].js` | as telas do app nos endereços /games: a de cada jogo (por cima do `sets.html`) e a de cada set e cada carta (por cima do `detail.html`), com título, descrição, JSON-LD e o texto que o robô sem JS lê |
| `functions/_lib/pagina-set.js`, `pagina-carta.js`, `decora-app.js` | os textos e o JSON-LD do set e da carta, e o que a borda põe no HTML da tela (inclusive a rota que o `detail.js` lê) |
| `functions/_lib/jogos.js` | o registro dos jogos: endereço oficial, apelidos e linhas (a cópia do `src/game.js` tem que bater). `JOGOS_RAIZ_EN`: os jogos cuja raiz é servida em inglês (o piloto do ADR-6 em 2026-12-03; todos desde 2026-12-04, [docs/IDIOMAS.md](IDIOMAS.md)) |
| `scripts/html-en.mjs` | o texto marcado (`data-i18n`…) das páginas da raiz escrito em inglês no próprio HTML, tirado do i18n (passo 4, 2026-12-04). Mexeu num texto em inglês: rode o gerador (o `tests/html-en.test.mjs` reprova se o HTML ficar pra trás). O blog e as ferramentas do dono ficam em pt |
| `functions/_lib/casca-en.js` + `casca-en-textos.js` | nos jogos de `JOGOS_RAIZ_EN`, a borda reaplica o inglês do `sets.html` e do `detail.html` (que já nascem em inglês desde o passo 4: é a rede). A tabela, que também dá o texto dos índices escritos pela borda, sai do `src/i18n.js` por `node scripts/gen-casca-en.mjs` (o `tests/casca-en.test.mjs` reprova se ela ficar pra trás) |
| `scripts/lib/sitemap.mjs` | o `sitemap.xml` é um índice, com um arquivo por tipo de página (tabela abaixo) |
| `scripts/seo-estatico.mjs` | o que o robô sem JS lê: o texto das páginas institucionais, o JSON-LD da `/vintage` e o `/llms.txt` (jogos, posts do blog e páginas de referência) |
| `src/theme.js` | robô vê o idioma que o HTML declara; página com `data-idioma-fixo` (as pré-renderizadas) nunca tem o `lang` trocado |
| `index.html` | JSON-LD `WebSite` (em inglês desde o passo 4) + `Organization`: nome do site, logo, perfis oficiais (`sameAs`). Sem hreflang: a home é uma só, em inglês |
| `functions/en.js` | `/en` e `/en/` levam 301 pra `/` (desde o passo 4). De 2026-11-28 até ali, `/en/` era a home em inglês, montada na borda por cima do `index.html` (o `functions/_lib/home-en.js` e a tabela gerada saíram com ela) |
| `scripts/indexnow.mjs` + `deploy.yml` | a cada deploy da main, avisa Bing, Yandex, Seznam, Naver e Yep do que entrou e saiu do sitemap |
| `robots.txt` | o que fica fora: ferramentas internas e parâmetros de filtro; pros robôs de treino, também as telas pessoais, a conta, as imagens e os dados. As telas pessoais saem do índice pelo noindex delas (2026-12-04, docs/seo/INDEXATION_POLICY.md) |

| Sitemap | Conteúdo |
|---|---|
| `sitemap-pages.xml` | páginas fixas (home, hub, /games, FAQ…), só a URL de cada uma (até o passo 4 a home ia em par com a `/en/`, com hreflang); o `/blog` só com post publicado |
| `sitemap-games.xml` | a tela de cada jogo (`/games/<jogo>`) |
| `sitemap-sets.xml` | páginas de set (em inglês desde 2026-12-04) |
| `sitemap-sets-en.xml` | a variante `-en` dos jogos fora de `JOGOS_RAIZ_EN`. Desde 2026-12-04 não há nenhum: a lista sai vazia e o arquivo sai do índice (a `-en` é 301) |
| `sitemap-cards-<jogo>.xml` | todas as cartas do jogo; acima de 45 mil, `-2`, `-3`… (o limite do protocolo é 50 mil por arquivo) |
| `sitemap-artists.xml` | artistas |
| `sitemap-decks.xml` | decks da comunidade |
| `sitemap-blog.xml` | posts do blog, com `lastmod` |

**AdSense "Low value content" (2026-10-10).** O `/blog` sem post leva
`noindex` (a Function) e sai do sitemap; volta sozinho no primeiro post. Na
página da carta, o parágrafo "Sobre esta carta" aparece também dentro do
popup (antes só no pé da tela, atrás da grade do set).

**Revisão de 2026-10-13** (code review de SEO e AdSense):

- *Preço na página da carta na moeda certa.* Carta só com cotação do
  Cardmarket aparecia como "US$" (o euro × 1,1) no texto e como USD no
  JSON-LD. Agora é € com o valor real (`precoDeReferencia`), no formato daqui
  ("US$ 1.234,50"); o JSON-LD leva `priceCurrency` EUR.
- *"Sobre esta carta" em en e es.* A borda escreve o parágrafo nos três
  idiomas: o pt no corpo (é o que o robô lê) e en/es em `<template>`, que o
  popup usa conforme o idioma da tela. Antes quem abria a carta em inglês via
  só a tela de ação. O nome da carta vai num `<h2>` no resumo do bloco (o `h1`
  da tela é o do set).
- *Links internos pras páginas órfãs.* As ~900 de artista e as de deck só
  eram achadas pelo sitemap (o app abre o artista em `/detail?type=artist`,
  noindex, e o deck em `/decks?s=`). Agora `/artists` e `/decks` têm um índice
  recolhido no pé (`functions/_lib/indices.js`, mapas
  `data/game-pages/artistas.json` e `decks.json` do prerender), e as
  miniaturas da página de artista e os nomes da lista do deck linkam a página
  da carta.
- *Logo SVG não vira og:image* (os ~1.000 do Magic): prévia de link não
  desenha SVG; fica o `og-image.png`.
- *Título do set em pt*: "Base Set — lista de cartas de Pokémon TCG" (era
  "cartas do set Pokémon TCG", que lia como se o set se chamasse assim).
  Home e Hub com título que diz o que o site é.
- *Erro na decoração da tela* (jogo, set ou carta) responde 503 com
  `Retry-After`, não mais 200 com a casca crua (noindex e canonical `/sets`).
- *HEAD* em `/blog/<post>`, no feed, em `/set/<slug>` e `/card/<slug>` (antes
  404); a 404 das Functions leva a CSP e os outros cabeçalhos do `_headers`;
  a casca é pedida sem `Range`.
- *`/blog` sem post* mostra o que já dá pra ler no site (guia de condição,
  Centering Tool, lançamentos, FAQ) no lugar do "volte em breve".

Ficou de fora, pra decidir: o texto das páginas institucionais (Sobre, FAQ,
Privacidade) ainda nasce vazio no HTML e é escrito pelo i18n no navegador
(o Google renderiza, mas robô sem JS e buscas de IA veem pouco; resolvido
depois pelo `scripts/seo-estatico.mjs`); o `h1` da tela de cada jogo é "Sets"
com o nome do jogo só no CSS (resolvido em 2026-11-16, ver "SEO do vintage");
e as telas `/users/<@>/…` abaixo do perfil caem na casca da Coleção
(canonical `/collection`).

Tirar do índice as cartas sem imagem ou sem preço foi medido e **descartado**:
numa amostra de produção, ficariam ~88% das cartas (corta pouco da escala) e
sairiam inteiras as linhas vintage sem cotação (Carddass, Naruto, Harry
Potter, LOTR, Miracle Battle), que são o diferencial do site. Fora delas, o
que saía tinha imagem e só não tinha preço. Decisão do Fernando: o catálogo
inteiro segue indexado.

**IndexNow.** A chave fica publicada em `sleevu.app/<chave>.txt`, o que o
protocolo exige; não é segredo. Na primeira vez (chave ainda fora do ar) vai o
sitemap inteiro. Depois, só a diferença. O log do passo "IndexNow — separa as
URLs novas" diz quantas URLs foram e por quê. O passo "IndexNow — avisa os
buscadores" mostra o HTTP e a resposta de cada lote: 200 ou 202 é aceito.
Teto de 20 mil URLs por deploy (`TETO_POR_DEPLOY` em
`scripts/lib/indexnow.mjs`): jogos, sets e endereços antigos vão primeiro,
cartas completam até o teto e o resto fica pro sitemap. Sem o teto, a mudança
pra `/games` (~290 mil cartas de uma vez) viraria dezenas de lotes num deploy
só.

Chave nova só é conferida quando chega o primeiro envio. Até o IndexNow
terminar, a resposta é 403 com `SiteVerificationNotCompleted`, e o passo de
envio espera e tenta de novo por até 10 minutos. Na estreia (30/09/2026) o
passo ainda desistia na hora. As 7.834 URLs foram reenviadas à mão às 19:23
UTC, uns 5 minutos depois do deploy, e aceitas (HTTP 200). Ao trocar a chave,
confira esse passo no log do primeiro deploy.

## Endereços (2026-09-30, telas do app desde 2026-10-01)

Sempre em inglês (o site é pra todo mundo, não só pro Brasil), no molde do
TCGplayer: jogo, set e carta aninhados, cada nível uma página. E cada
endereço é a TELA DO APP, a mesma que a pessoa usa navegando: não existe uma
"página do Google" separada do app (até 2026-10-01 o set e a carta tinham
página estática própria e o app seguia em `/detail?…`).

| Endereço | O que é | Quem monta |
|---|---|---|
| `/games` | todos os jogos, modernos e vintage | estática (`prerender-catalog`) |
| `/games/<jogo>` | a tela de Sets do app, com título, descrição e índice de sets próprios | borda, por cima do `sets.html` |
| `/games/<jogo>/<set>` | a tela do set do app, com título, JSON-LD (CollectionPage) e o índice das cartas | borda, por cima do `detail.html`, dos mesmos chunks do app |
| `/games/<jogo>/<set>/<carta>` | a CARTA como página (desde 2026-10-13; antes, a tela do set com o popup por cima), com o `h1` da carta, o título, o JSON-LD (`CreativeWork` + a trilha; desde 2026-12-04 sem `Product`/`Offer` mesmo com preço: o preço é referência de mercado, não oferta do Sleevu) e o texto da carta | borda, idem |
| `/games/<jogo>/<set>-en` | era a variante em inglês do set (hreflang). Desde 2026-12-04, em todo jogo, 301 pra raiz, que já é em inglês (o piloto foi em 2026-12-03) | borda (301) |
| `/games/<jogo>/_id/<id>` | link de compartilhar do app | 301 pra carta |

- **A rota** vai no HTML num `<meta name="sleevu-rota">` (nome do set, jogo e
  carta; o content é o caminho). O `detail.js` lê daí no lugar da query de
  `/detail?type=set&…`. Numa cópia sem ele (a reserva do service worker,
  offline), acha o set no mapa do jogo e a carta pelo nome no endereço.
- **Dentro do app**, `/detail?type=set&…` continua funcionando (a grade de Sets,
  a busca e os links antigos usam), e a barra passa sozinha pro endereço do
  set assim que a tela carrega. Clicar numa carta no DESKTOP leva à página
  dela (na tela do set, sem recarregar: o voltar devolve a grade no lugar; nas
  outras telas, pelo link `/_id/` do compartilhar). No CELULAR a tela da carta
  abre por cima da grade, em tela cheia, e troca a barra pro endereço dela;
  fechar volta pro do set. Quem chega no endereço da carta (Google, link
  compartilhado, nova aba, `?card=` antigo) vê a mesma tela como página, com
  "Mais de <set>" embaixo (links de carta de verdade). A tela "dentro da coleção"
  (`&scope=collection`) e as de Pokémon, artista e treinador seguem em
  `/detail?…`.

- `<jogo>` é o nome inteiro do jogo (`star-wars-unlimited`, não `swu`). Linha
  vintage tem endereço próprio (`/games/one-piece-carddass`). Apelido, a chave
  interna do jogo, maiúscula, barra no fim e `.html` levam 301 pro oficial.
  O `?line=` que sobra na tela do jogo (`/games/naruto?line=nrt-dc`) leva
  direto pro endereço da linha, sem o `?line=` (2026-12-04): antes ia pro jogo
  principal com ele junto, e a tela o apagava.
- `<carta>` é nome + número impresso (+ total, quando o número é só dígitos) +
  idioma quando não é inglês (`charizard-4-102`, `charizard-4-102-jp`). Empate
  ganha `-2`, `-3` na ordem do id. A regra é uma só
  (`functions/_lib/slug-carta.js`) pro build e pra borda.
- **Endereços antigos seguem valendo**, como 301: `/set/<slug>` pelo
  `data/game-pages/legado-sets.json` e `/card/<slug>` pelas fatias
  `data/game-pages/legado-cartas/<1ª letra>.json` (vão direto pra tela do
  set/da carta), e
  `/sets?game=<jogo>[&line=…]` pelo `functions/sets.js`. O `/sets` sem jogo
  continua respondendo 200 (é o que o service worker guarda no install e o
  que o PWA instalado abre), com `noindex`.
- **Endereço de set ou carta que mudou também leva 301** (2026-10-08). O nome
  da carta no endereço leva o total do set, e o total muda quando o set
  cresce: cada build completo trocava o endereço das ~2.600 cartas do Secret
  Lair Drop, e os sets em pré-venda (Lorcana) mudavam a cada leva revelada.
  Quando a carta pedida não existe no set, a borda procura a mesma carta com
  outro total, ou o mesmo número com outro nome (`cartaParecida`); quando o
  set não existe, procura um set cujo nome termine no pedido (`setRenomeado`:
  o TCGCSV pôs "ST-11" na frente dos Starter Decks do One Piece). Conferido
  contra os snapshots do catálogo de 29/09 a 04/10: as 10.253 cartas que
  mudaram de endereço dentro do mesmo set acham a carta certa, nenhuma errada.
  O que não acha segue 404.
- **Carta que mudou de SET também leva 301** (2026-11-02). Mesmo id, outra
  página: o TCGplayer tira produto de um grupo e põe noutro depois do
  lançamento (a OP18-055 nasceu no EB-05), e a PR #224 trocou 39 cartas do
  Data Carddass entre o 第1弾 e o 第2弾. Procurar nos outros sets na hora leria
  um chunk por set a cada 404 de robô; em vez disso, o endereço antigo fica no
  `data/cartas-movidas.json` (endereço antigo → id), que o
  `scripts/registra-cartas-movidas.mjs` grava comparando o catálogo novo com o
  HEAD: no deploy, logo depois do lint, indo junto no commit do snapshot; à
  mão, na PR que move carta de set. O prerender resolve cada id no endereço
  de hoje e grava no mapa do jogo (campo `m`), que a borda já lê: o 301 não
  custa leitura a mais. Endereço antigo que voltou a ser de outra carta sai
  do mapa (a carta de hoje vence).
- **Set que mudou de nome NA FONTE também leva 301** (2026-11-10). O endereço
  do set sai do nome, e o nome muda no sync diário sem passar por PR: em
  08/11 três sets japoneses do Pokémon trocaram de nome ("Rapid Strike
  Master" virou "連撃マスター") e os 322 endereços deles (set, `-en` e cartas)
  ficaram em 404. O de-para à mão (`scripts/data/sets-renomeados.json`) só
  cobre a renomeação feita em PR, e o registro das cartas movidas pulava o
  set que deixou de existir. Agora o mesmo passo do deploy
  (`scripts/registra-cartas-movidas.mjs`) grava o endereço antigo em
  `data/sets-renomeados-auto.json` (endereço antigo → até 3 ids de carta), e
  o prerender leva pro set de hoje onde está a maioria desses ids (campo `r`
  do mapa do jogo, o mesmo da tabela à mão). Guarda id de carta, e não o
  `setId`, porque no Pokémon o mesmo `setId` serve a mais de uma edição (o
  S5R japonês e o chinês são páginas diferentes). Set que se dividiu vai com
  a maioria, e a carta que foi pra outro lugar entra no registro das cartas;
  sem maioria, não há de-para de set e cada carta entra com o endereço dela.
  O que continua sem solução: o endereço que **outro set tomou**. O desempate
  de dois sets com o mesmo slug é por ordem (`-2`, `-3`; 66 sets e 7.036
  cartas em 10/11), e quando a ordem muda a página antiga passa a mostrar o
  outro set. As cartas ganham 301 (são "carta movida"), a página do set não.
- **Offline e PWA**: o service worker guarda cada `/games/<jogo>` na entrada
  dela (com o título e o índice daquele jogo) e usa a do `sets.html`, que o
  install guarda, de reserva: a tela de um jogo nunca visitado abre offline.
  Uma entrada só pra todos os jogos entregava, na troca de jogo, a cópia do
  anterior (título errado na aba).
  O mesmo vale pra cada set e cada carta, com a reserva do `detail.html`.
  O `sets.html` e o `detail.html` têm `<base href="/">`: cada um responde no
  endereço antigo e nos de `/games/…`, e os links relativos têm que valer nos
  dois.
- **Nome da carta no endereço calculado em dois lugares**: a borda
  (`functions/_lib/slug-carta.js`) e o `detail.js` (cópia, script clássico).
  O `tests/slug-carta-cliente.test.mjs` roda os dois nas mesmas cartas; se
  divergirem, o endereço que o app mostra dá 404.
- A tela do set e a da carta não são arquivos do deploy (seriam ~290 mil
  cartas; o Pages aceita 20 mil): a borda lê o mapa do jogo, o chunk do set e
  o preço, e guarda o HTML decorado no cache da borda por 24 h, com o build na
  chave, antes da vitrine (o nonce da CSP é por resposta).

## Fora do repositório

Em ordem de impacto:

1. **Google Search Console.** A propriedade de domínio já está verificada (TXT
   `google-site-verification` no DNS).
   - *Sitemaps*: enviar `https://sleevu.app/sitemap.xml`. Se já estava enviado,
     reenviar uma vez pra ele ler o índice novo.
   - *Páginas*: filtrar por sitemap mostra, por tipo, o que não entra e o
     motivo. "Detectada, mas não indexada" é falta de autoridade ou de
     rastreio. "Rastreada, mas não indexada" é o Google achando a página fraca
     ou duplicada.
   - *Inspeção de URL* → "Solicitar indexação" pra home, /games, /hub,
     /explore, /blog, a tela dos jogos principais (`/games/pokemon`…) e os sets
     mais procurados. A cota é de uns 10 por dia.
   - Depois do deploy, inspecionar a home e usar "Testar URL publicada" →
     HTML renderizado. O título tem que sair em português.
2. **Bing Webmaster Tools** (bing.com/webmasters): "Importar do Google Search
   Console" traz o site verificado e o sitemap. É o que põe o Sleevu no Bing,
   DuckDuckGo, Yahoo, Ecosia e na busca do ChatGPT e do Copilot. O IndexNow já
   avisa sozinho, mas o painel mostra o que foi aceito e os erros.
3. **Cloudflare, zona sleevu.app** (FEITO em 22/12/2026): Rules → Redirect
   Rules, 301 mantendo a query. Enquanto o www respondia 200, a pouca autoridade
   do site ficava dividida entre dois endereços. **Não troque pelo modelo
   "Redirect from WWW to Root"**: ele leva tudo, e o `/ponte` do www tem que continuar respondendo. É por ele que a
   coleção de quem usava o www sem conta chega ao sleevu.app
   (`functions/ponte.js` e `src/junta-www.js`, 2026-12-22).
   - Quando: `(http.host eq "www.sleevu.app" and http.request.uri.path ne "/ponte")`
   - Destino (dinâmico): `concat("https://sleevu.app", http.request.uri.path)`
4. **Cloudflare, zona sleevu.com.br**: FEITO em 22/12/2026. A raiz
   ganhou um registro proxied (`AAAA` apontando pra `100::`, o endereço de
   mentira que a Cloudflare documenta pra domínio sem servidor), o `www` seguiu
   como CNAME da raiz, e uma Redirect Rule leva os dois pra `https://sleevu.app`
   com o caminho e a query, 301. Apagar o registro da raiz derruba os dois.
5. **Cloudflare, robôs de IA**: o Fernando decidiu em 16/11/2026 **liberar o
   treino** (ver "Política de robôs e de uso", abaixo). No painel, em Security
   → Settings, filtro *Bot traffic* → **AI Crawler and Agent access policies**:
   *Search*, *Agent* e *Training* em **Allow (do not block)**, e salvar. Com as
   três em Allow, a Cloudflare para de responder 403 pro GPTBot e pro ClaudeBot
   e deixa de pôr a lista dela na frente do nosso `robots.txt` (o "robots.txt
   gerenciado", que hoje sai nos dois endereços, sleevu.app e img.sleevu.app,
   e manda `ai-train=no`). Conferir em AI Crawl Control → Crawlers que nenhum
   robô ficou bloqueado à mão. Pra ver se pegou: `curl -A GPTBot
   https://sleevu.app/games/pokemon` volta 200, e o `robots.txt` servido é o
   do repositório.
6. **Opcional, `tcg-collector.pages.dev`**: Bulk Redirect (nível de conta) pro
   sleevu.app. Não tem página indexada, então é só higiene. O `sync-ppt.mjs`,
   o `sync-price-history.mjs` e o `indexnow.mjs` leem o site pelo pages.dev no
   build. Com o redirect eles seguem funcionando (o fetch segue o 301), mas
   passam a depender do sleevu.app responder ao runner do GitHub, o que o Bot
   Fight Mode ligado impediria.

## Política de robôs e de uso (2026-11-16)

Decisão do Fernando: o Sleevu quer ser a referência que busca e IA citam pra
carta vintage, e uma opção pros modernos. Então o **texto** do site fica aberto
pra busca, pra resposta de IA e pra treino de modelo. Mas tudo no site é ou
trabalho do Sleevu ou dado e imagem de terceiros (de parte das imagens o Sleevu
não tem direito completo), e ninguém pode pegar o catálogo pra montar outra
coisa. Cada peça diz isso no próprio formato:

| Onde | O quê |
|---|---|
| `robots.txt` (sleevu.app) | grupo `*`: `Content-Signal: search=yes, ai-input=yes, ai-train=yes`. Grupo dos robôs de treino (GPTBot, ClaudeBot, CCBot, Google-Extended…): leem as páginas, mas não `/data/` (o catálogo cru e as imagens de lá), `/assets/cards/` (scans) nem `/api/`. Robô que acha o próprio nome num grupo ignora o `*`, por isso as regras se repetem (o `tests/robots.test.mjs` confere) |
| `robots.txt` do img.sleevu.app | `search=yes, ai-input=no, ai-train=no` pra todos, e `Disallow: /` pros robôs de treino. É um objeto do bucket, gravado pelo job do espelho (`scripts/lib/robots-espelho.mjs`, no começo de toda rodada do `mirror-r2.mjs`) |
| Termos, "Uso do catálogo, dos textos e das imagens" (`terms#uso-do-catalogo`) | o que é do Sleevu e o que é de terceiros; pode navegar, linkar, citar com link, indexar e treinar no texto; não pode raspar, extrair em volume, usar os arquivos de dados como API, montar outro banco/API/site/serviço nem republicar as imagens |
| `llms.txt`, "Using this content" | a mesma regra, em inglês, pra quem lê o site por IA |

**O que isso garante e o que não garante.** `robots.txt` e Termos dizem a
regra; quem respeita, respeita (Google, Bing, OpenAI, Anthropic, Common Crawl
e os outros grandes respeitam). Raspador mal-intencionado ignora os dois, e
nada no site público impede tecnicamente a cópia sem também barrar os
buscadores. O que os Termos dão é a base pra pedir a retirada (aviso ao
hospedeiro, DMCA) e pra bloquear quem abusa. Pra dificultar: uma regra de
*rate limiting* da Cloudflare em `/data/*` e `/api/*` (os robôs bons não pedem
centenas de arquivos de dados por minuto) e o AI Crawl Control mostra quem
desrespeita o `robots.txt` (aba Directives). O `/data/*` continua com
`Access-Control-Allow-Origin: *` porque o app precisa; CORS não segura
raspador de servidor de qualquer jeito.

## Como conferir

- O `site:` do Google é amostra, não contagem. A conta certa é o relatório de
  Páginas do Search Console, por sitemap.
- Bing: Webmaster Tools → URLs enviadas por IndexNow, e o Site Explorer.
- O robô vê o texto do HTML: em inglês em todo o site desde 2026-12-04 (passos
  3 e 4 do ADR-6), menos o blog, em pt-BR. O que o Google renderizou aparece
  na Inspeção de URL → HTML renderizado.

## Relatório de Páginas (2026-10-08)

Uma semana depois das cartas entrarem no sitemap (337.556 URLs), o Search
Console mostrava isto em "Por que as páginas não foram indexadas". A leitura
de cada linha veio de medição ao vivo (amostra de 1.606 URLs do sitemap: todas
200; os sitemaps de julho versionados no git; os snapshots do catálogo; o log
do IndexNow), porque o painel só dá exemplos:

| Motivo | Páginas | O que é |
|---|---|---|
| Detectada, mas não indexada | 304.451 | o Google achou pelo sitemap e ainda não rastreou: domínio novo, pouca autoridade (ver abaixo). Não é erro de código |
| Excluída pela tag "noindex" | 1.875 | as cascas do app em `/detail?…`, de propósito. O app linka pra elas (cada carta tem ~13 links de "Impressões" pra `/detail?type=set&…&card=<id>`; a grade de Sets linka cada set por `/detail?…`), e o robô gasta rastreio nelas. Viraram 301 em 12/10 (ver abaixo) |
| Não encontrado (404) | 615 | era bug: `/card/` e `/set/` antigos sem 301 (906 das 1.269 cartas e 68 dos 1.236 sets do sitemap de julho) e cartas de `/games` que mudaram de endereço a cada build. Corrigido em 2026-10-08 (ver "Endereços") |
| Rastreada, mas não indexada | 596 | o Google leu e achou fraca ou repetida. Carta chinesa ou japonesa sem nome em inglês sai com endereço só de número (`091-098-zh-2`) e texto quase igual ao da edição inglesa |
| Página com redirecionamento | 81 | www, http, apelidos e endereços antigos: esperado |
| Página alternativa com tag canônica adequada | 25 | `/detail?type=set&…` com canonical pro set e variações com query: esperado |
| Bloqueada pelo robots.txt | 6 | telas pessoais e conta (`/login`, `/collection`…): esperado |
| Indexada, mas bloqueada pelo robots.txt | 3 | telas que o robots barra mas que têm link em toda página (o menu): o Google indexa o endereço sem ler. Pra sair do índice, a página tem que ser liberada no robots e levar `noindex` |
| Erro soft 404 | 1 | sem exemplo; abrir a linha no painel |
| Cópia, Google escolheu canônica diferente | 3 | sem exemplo |

O build completo trocava ~2.600 endereços de carta por vez (o "N nova(s) e N
removida(s)" do passo do IndexNow). Depois do 301 eles param de virar 404, mas
o Secret Lair segue mudando de endereço a cada build: o Google vê as cartas
dele como redirecionamento até o total parar de crescer.

## Relatório de Páginas (2026-10-12)

| Motivo | 08/10 | 12/10 | Leitura |
|---|---|---|---|
| Indexadas | — | 46,4 mil | de ~6 páginas em 30/09 |
| Detectada, mas não indexada | 304.451 | 295.982 | a fila andando (~8,5 mil rastreadas em 4 dias) |
| Excluída pela tag "noindex" | 1.875 | 5.427 | os links do app pra `/detail?type=set&…` (abaixo). Corrigido |
| Não encontrado (404) | 615 | 971 | atraso: o 301 dos endereços que mudaram entrou em 09/10, e o 404 fica listado até o Google voltar na URL |
| Rastreada, mas não indexada | 596 | 1.586 | página achada fraca ou repetida (ver 08/10) |
| Página com redirecionamento | 81 | 529 | os 301 de 09/10 funcionando: esperado |
| Erro no servidor (5xx) | — | 1 | sem exemplo; abrir a linha no painel |

O servidor não é o freio do rastreio: numa amostra de 110 URLs de todos os
sitemaps, todas deram 200, `index, follow` e canonical pra si mesma, com
TTFB de 182 ms na mediana e 334 ms no p90 (user agent do Googlebot).

**O noindex que cresceu.** O Googlebot renderiza o JS, e a tela de uma carta
renderizada tinha 46 links pra `/detail?type=set&…` (45 Impressões no popup e
o nome do set) contra 9 pra endereços `/games/…`. Cada carta rastreada
apresentava ao Google dezenas de cascas `noindex` novas, uma por impressão: a
fila de URLs inúteis podia ficar do tamanho do catálogo, gastando o rastreio
que falta pras ~296 mil cartas. E esses links, que podiam contar como links
internos pras páginas das outras cartas, morriam na casca.

Desde 2026-10-12 o `functions/detail.js` responde **301** ao link de set puro
(só `type=set`, `name`, `setId`, `game`, `card`, `region`) pro endereço
`/games/<jogo>/<set>[/<carta>]`. O set sai do mapa do jogo pelo nome (todos os
mapas da marca) e, sem nome, pelo chunk do `setId` (na pasta da `region`,
quando vem); a carta, da mesma conta de nome da borda (`slugsDasCartas`).
Quando o `setId` serve a mais de uma edição (japonesa e chinesa), quem
desempata é a carta do link. O que não resolve com certeza fica na casca de
sempre: `scope=collection`, link com filtro ou `utm`, set sem carta com duas
edições, carta que não está no set. Quem navega no app quase não vê: dentro da
sessão o service worker responde `/detail?…` com a cópia guardada.

Conferido com os links reais de 11 telas de produção (cartas de Pokémon EN,
JP e chinesa, Magic, One Piece, Lorcana, Naruto Data Carddass e as grades de
Sets): 227 dos 233 viram 301 pro set e pra carta certos; os 6 que ficam na
casca são o S8a sem carta (edição japonesa e chinesa) e cartas do Data
Carddass cujo `setId` (`nrt-dc-dn`) não é o nome do chunk.

Ficam em `/detail?…` (noindex de propósito, sem endereço próprio): as telas de
Pokémon, artista e treinador. A página estática `/artist/<slug>` linka a tela
do artista no app (uma URL por jogo).

Desde 2026-11-10 os links do app pra essas três telas levam `rel="nofollow"`
(`tests/telas-sem-endereco.test.mjs` trava). A linha do noindex não caiu com o
301 de 12/10 porque sobraram elas: em 10/11 eram 5.707, e só a `/pokedex`
expõe ~400 links desses por jogo. Não foi pelo `robots.txt` porque o
Twitterbot o respeita, e a tela do Pikachu ou de um artista compartilhada no X
perderia a prévia. Os artistas seguem achados pelas páginas `/artist/<slug>`
(índice de `/artists` e `sitemap-artists.xml`). Dar endereço próprio à
Pokédex e aos treinadores é outra decisão: são páginas novas, com texto
próprio, e não só a casca com outro endereço.

No painel, depois do deploy: "Validar correção" nas linhas do 404 e do
noindex faz o Google voltar nessas URLs. Na do noindex a validação vai
"falhar" pras telas de Pokémon e artista, que seguem noindex de propósito.

## Relatório de Páginas (2026-11-10)

Um mês depois. Medido ao vivo, como em outubro: amostra de 2.438 URLs do
sitemap (347.638 no total), 37 telas renderizadas como o Googlebot celular
com os 1.525 links delas que não estão no sitemap, e o sitemap de 13/10
refeito do git (o catálogo de Magic e Yu-Gi-Oh! não é versionado inteiro, só
os chunks: neles a conferência foi pelo nome dos sets).

| Motivo | 12/10 | 10/11 | Leitura |
|---|---|---|---|
| Detectada, mas não indexada | 295.982 | 269.940 | a fila andando, uns 900 por dia. O servidor não é o freio: as 2.438 da amostra deram 200, sem `noindex`, canonical pra si mesmas, TTFB de 264 ms na mediana e 385 ms no p90 |
| Rastreada, mas não indexada | 1.586 | 9.626 | página de carta com pouco texto próprio (abaixo) |
| Excluída pela tag "noindex" | 5.427 | 5.707 | as telas sem endereço próprio: `/detail?type=pokemon`, `type=artist` e `type=trainer`. Só `/pokedex` expõe 416 links desses, `/trainers` 179, `/artists` 176 por jogo, e cada carta linka o artista dela |
| Página com redirecionamento | 529 | 4.936 | a renomeação de 02/11 (214 sets e 12.315 cartas de endereço novo), os links do app pra `/detail?type=set&…` (301 desde 12/10: 652 em 37 telas) e o total de set que cresce |
| Não encontrado (404) | 971 | 895 | resíduo de antes de 09/10, mais **322 novos**: os sets renomeados na fonte (abaixo). Corrigido |
| Página alternativa com tag canônica adequada | — | 296 | `?game=`, `?serie=`, `/decks?s=` e o `www`, que segue respondendo 200 (item 3 de "Fora do repositório") |
| Cópia, canônica diferente | — | 113 | cartas com o mesmo nome, número e idioma no mesmo set (`-2`, `-3`): 2.737 endereços, 1.189 no Pokémon. `jolteon-tg04` e `jolteon-tg04-2` têm o mesmo título e nenhuma palavra diferente |
| Bloqueada pelo robots.txt | 6 | 12 | telas pessoais e conta: esperado |

**Cópia, canônica diferente (2026-11-11).** O `jolteon-tg04-2` era das
Trainer Galleries em dobro, que a #256 aposentou. Medido de novo com o
catálogo de produção de todos os jogos, o que repetia o título não era só o
`-2`. **3.112 cartas dividiam o título com outra da mesma página de set:**
- a impressão em português na página do set inglês, com endereço próprio
  (`-pt`) e o mesmo título;
- a chinesa simplificada e a tradicional, que dividem a página do set e o
  endereço (`-zh`, `-zh-2`);
- a Common e a Ultra Rare do Yu-Gi-Oh!;
- a mesma Operação do Gundam War nas seis cores (cada cor é uma carta).

Agora o que separa a carta vai ao lado do número, no título, no h1, na
descrição e no JSON-LD: "Charizard ex 006/165 (português)", "(chinês
tradicional)", "(Ultra Rare)", "(verde)". A inglesa, a edição padrão, não
ganha rótulo, e o endereço não muda (`functions/_lib/desempate-carta.js`).
Sobram **92**, conferidas uma a uma:
- **66 são as promos chinesas S-PC e SM-PC em normal e em reverse holo**:
  a lista da Bulbapedia anota "[non-holofoil]" e "[reverse holofoil]", e o
  sync jogava a anotação fora. Com o acabamento no catálogo, o rótulo as
  separa ("(Reverse Holo)").
- **16 são a mesma carta guardada duas vezes** no catálogo: 7 da The List do
  Magic (o mesmo card do Scryfall) e um H36 do One Piece Carddass. Os ids
  foram juntados no `data/card-id-merges.json` (PR #273), que migra a coleção
  de quem marcou a cópia. A varredura por set, nome, número e imagem achou
  mais 33 pares do mesmo tipo, juntados na mesma PR: 6 do Secret Lair e 8 do
  Star Trek (a busca paginada do Scryfall repete a carta entre páginas, e o
  sync não cria mais a cópia) e 19 promos MEP do Pokémon (`mep-89` ao lado
  de `mep-089`, a aposta de id da fonte de preço e a oficial da TCGdex). O
  endereço velho da cópia leva, pelo `cartaParecida`, à carta que ficou.
- **10 são cartas diferentes que o catálogo não separa**: os dois No.215 do
  Dragon Ball Carddass, o prisma e o prisma duplo do Gundam Carddass, e o
  "Channeler 4" e o "Channeler 5" do WoW, guardados sem número. Sem um fato
  que as separe, ficam sem rótulo.

**O 404 novo.** Dos 14.479 endereços (fora Magic e Yu-Gi-Oh!) que estavam no
sitemap de 13/10 e saíram, uma amostra de 4.000 deu 97,85% de 301 (13% em
dois saltos: o set renomeado e depois a carta) e 2,15% de 404, todos em três
sets japoneses do Pokémon que o sync de 08/11 renomeou. Varrendo os snapshots
de 01/10 a 05/11 com a régua de hoje (que refaz os slugs de cada um sem
divergência), são quatro sets sem página e sem de-para: esses três e o
"Extra Booster: One Piece Heroine's Edition Vol. 2", que perdeu o apóstrofo
em outubro. O registro automático e o porquê estão em "Endereços"; os quatro
entraram nele, e a Function de `/games` rodada sobre os 371 endereços antigos
(set, `-en` e cartas) leva todos pra página certa. Rodado contra o snapshot
de 05/11, o script do deploy registra sozinho os três do Pokémon. Em Magic e
Yu-Gi-Oh! nenhum set sumiu sem de-para no período.

**Rastreada, mas não indexada.** É leitura do perfil das páginas, não dos
exemplos do painel. A página de carta tem uns 1.800 caracteres de texto, e na
mediana só 25% dele é próprio da carta (pedaços de 6 palavras que aparecem em
no máximo 2 das 1.922 cartas da amostra): o resto é a frase-molde, a ficha e
rótulos da interface. Pesam mais as 49 mil cartas japonesas e chinesas com o
texto em português, 4.888 delas com endereço só de número.

**O texto da carta desde 2026-11-11** (`functions/_lib/pagina-carta.js`,
`tests/pagina-carta-texto.test.mjs`). A página da japonesa ou da chinesa não
dizia em lugar nenhum que a carta é japonesa ou chinesa (só a ficha, em
"Idioma"), e a ficha saía com "Tipo: Pokemon", "Estágio: Basic" e "Série:
剣と盾" no meio do português. Agora o parágrafo, nas três línguas, diz:

- a edição (japonesa, em chinês simplificado ou tradicional, em português),
  também na descrição;
- o nome em inglês junto do japonês ou chinês ("ゼルネアス (Xerneas)");
- no Pokémon, o que a carta é no jogo (estágio, tipo e nº da Pokédex; o tipo
  do treinador; energia básica ou especial) e, quando o número passa do
  total do set, que ela é secreta;
- o mercado dela, no lugar da frase-molde do preço: o valor, a posição no set
  entre as cartas da mesma edição (a impressão em português herda o preço da
  inglesa e contaria duas vezes), o preço por acabamento e as vendas PSA. Sai
  do chunk de preço que a borda já lia.

A ficha passou pro português e perdeu a nota-molde do preço. Numa amostra
fixa de 2.050 cartas do Pokémon com os preços de produção, a parte própria
do parágrafo, pela mesma régua de 6 palavras, foi de 18% pra 23% nas
japonesas e de 17% pra 27% nas inglesas. Nas chinesas ficou em 21%: só 22%
delas têm preço, e o resto do texto novo (edição, tipo, Pokédex) se repete
de carta pra carta.

O endereço só de número (as cartas de treinador e energia com o nome só em
japonês ou chinês) continua: o próprio catálogo dá o nome em inglês de só
822 delas (pelos pares japonês→inglês da Bulbapedia e das cartas que têm os
dois), e o resto, quase todo em chinês, precisa de outra fonte. Dar nome
muda o endereço (o `cartaParecida` leva o antigo pro novo com 301).

Ficou pra PRs à parte: os links do app direto pro endereço `/games/…`, o
destino das telas de Pokémon, artista e treinador, e as cartas duplicadas.

## SEO do vintage (2026-11-16)

Pedido do Fernando: o Sleevu como referência de busca pra carta vintage, e uma
opção pros modernos. O robô (e a busca das IAs, que quase nunca roda JS) lia
as páginas vintage com quatro buracos:

- **A data do set sumia.** O vintage guarda só o mês (`1997-09`: Carddass,
  Gundam War, Harry Potter, One Piece Carddass) ou só o ano (`1999`: Gundam
  Carddass), e a régua de data só aceitava a data completa. 265 sets, quase
  todos vintage, saíam sem "lançado em" na descrição do set, no texto da carta
  e na ficha. Agora `partesDaData`/`dataNaLingua` (`functions/_lib/pagina-carta.js`)
  aceitam os três formatos, com a preposição de cada língua ("on November 8,
  2024", "in September 1997"; "el 8 de noviembre", "en septiembre de 1997").
- **O título não dizia de quando nem de qual jogo.** O set vintage leva o ano
  no título ("本弾 特別弾 (1997) — lista de cartas de Dragon Ball Carddass"),
  na borda e na variante `-en` (`nomeDoSetNoTitulo`); o h1 segue com o nome
  puro. A carta vintage leva o jogo no título ("Goku 1/81 · 本弾 特別弾 ·
  Dragon Ball Carddass"): o set sozinho ("本弾 特別弾", "Part 3") não diz de
  onde a carta é. Sem caber tudo, fica o set; sem caber o set, o jogo. Os
  modernos não mudam.
- **O nome japonês impresso não aparecia.** ~10 mil cartas vintage guardam o
  nome romanizado em `name` e o da carta em `nameJp`, que só o app mostrava.
  Agora vai no texto, na descrição e no JSON-LD ("Goku (孫悟空)").
- **Carta sem preço não tinha JSON-LD**, só a trilha (o Product sem oferta é
  erro no Search Console). Agora sai um `CreativeWork` com os outros nomes, o
  número, a edição, a data, o ilustrador, o set (`Collection`) e o jogo
  (`Game`). Vale pro vintage inteiro e pro moderno sem cotação.
- **O h1 da tela de cada jogo era "Sets"**: o nome do jogo era um `::before`
  do CSS. Agora é texto (`.h1-jogo`, que a borda preenche), irmão do título
  traduzível (`.h1-titulo`); as vistas de série e de linha trocam só o título.
  No celular o h1 dessas telas continua escondido, como já era.

`tests/seo-vintage.test.mjs` trava tudo isso com a carta de verdade do 本弾
特別弾.

## Conferência de 2026-11-19

Pedido do Fernando, depois de uma semana com dez jogos novos, o Marvel Hero
Rush, o primeiro post do blog e o Blog no topo do menu. Medido ao vivo, com o
user agent do Googlebot (o Search Console só o Fernando vê):

- **Sitemap**: índice com 63 arquivos e **452.499 URLs** (eram 347.638 em
  10/11). Numa amostra de 369 (seis de cada arquivo), todas 200, sem
  `noindex`, canonical pra si mesmas, um `h1`, TTFB de 248 ms na mediana e
  424 ms no p90. Os 52 jogos estão no `sitemap-games.xml`, no `/games` e no
  `llms.txt`; o Marvel Hero Rush entrou com 14 sets e 667 cartas.
- **`robots.txt`**: o que está no ar é o do repositório, nos dois endereços.
  GPTBot, ClaudeBot, CCBot, Bytespider e Amazonbot recebem 200 (o item 5 de
  "Fora do repositório" foi feito).
- **Pendente fora do repositório nessa data**: `www.sleevu.app` respondia 200
  com o site inteiro (item 3) e o `sleevu.com.br` estava fora do ar, a raiz sem
  DNS e o www com erro 530 (item 4); os dois foram resolvidos em 22/12/2026. O
  deploy também avisa que não tem
  `CF_ZONE_ID` nem `CF_PURGE_TOKEN` e pula a purga dos índices do catálogo.
- **Blog**: o post sai com `BlogPosting`, trilha, `og:image` e entra no
  `sitemap-blog.xml` e no feed. O `/llms.txt` não tinha uma linha do blog;
  agora lista os posts (na versão em inglês quando existe; o prerender grava
  título e resumo em `data/game-pages/blog.json`) e ganhou `/games`, `/decks`
  e `/lancamentos` nas páginas.

**Links no HTML servido.** O menu e o rodapé são montados pelo `shared.js`,
então no HTML que o servidor entrega nenhuma página linka `/blog`, `/games`,
`/tools`, `/decks`, `/artists`, `/about`, `/faq` ou os Termos: quem não roda
JS só os acha pelo sitemap. O catálogo não depende disso (a home linka o
`/hub` e a `/vintage`, que linkam os 52 jogos, e cada jogo os sets dele). O
Googlebot renderiza e vê o menu; Bing e os robôs das IAs, em geral, não. Dá
pra resolver preenchendo o `<nav class="page-nav">` vazio no deploy com o menu
de quem não entrou (o `shared.js` troca por cima), mas mexe no cabeçalho de
toda página e ficou pra decidir.

**Do post pro catálogo.** O post sobre o Carddass não tem um link pras
páginas dos jogos de que fala (`/games/dragon-ball-carddass`,
`/games/gundam-carddass`, `/vintage`…), e nenhuma página do catálogo linka o
post. É edição de texto no editor do blog, não código.

## Relatório de Páginas (2026-12-08)

Print do Fernando em 10/12 (os exemplos foram rastreados em 07 e 08/12),
quatro dias depois de o site inteiro passar a sair em inglês (ADR-6, passos 3
e 4). Medido ao vivo em 10/12: o sitemap tem 66 arquivos e 454.143 URLs, e
uma amostra de 264 (quatro de cada arquivo, user agent do Googlebot) deu 200
em todas, sem `noindex` e com canonical pra si mesma.

| Motivo | 10/11 | 08/12 | Leitura |
|---|---|---|---|
| Detectada, mas não indexada | 269.940 | 334.014 | a fila; o sitemap foi de 347 mil pra 454 mil URLs no período. Não é erro de código |
| Rastreada, mas não indexada | 9.626 | 98.260 | página de carta lida e não aceita (abaixo) |
| Página com redirecionamento | 4.936 | 14.428 | as ~4,2 mil `-en` que viraram 301 em 04/12, os `/set/<slug>-en` de julho, set renomeado na fonte (o "Romance Dawn" do One Piece virou `op01-romance-dawn` em 03/12) e o total no endereço da carta (Secret Lair). Os 11 exemplos do print levam a uma página 200 num 301 só. Esperado |
| Excluída pela tag "noindex" | 5.707 | 5.867 | as telas de Pokémon, artista e treinador em `/detail?…` e, desde 04/12, as telas pessoais (saíram do robots e ganharam noindex). Esperado |
| Não encontrado (404) | 895 | 973 | sem exemplo no print |
| Página alternativa com tag canônica adequada | 296 | 553 | o `www` (segue 200, sem a Redirect Rule do item 3 de "Fora do repositório"), `?game=` e afins. Esperado |
| Cópia, o Google escolheu outra canônica | 113 | 826 | subiu, sem exemplo no print |
| Bloqueada pelo robots.txt | 12 | 14 | filtros e `/admin`. Esperado |
| Erro soft 404 | 0 | 2 | **bug, corrigido** (abaixo) |
| Erro no servidor (5xx) | — | 0 | |

**Soft 404: o verso de carta sem imagem.** O exemplo que ainda responde 200,
`/games/pokemon/si-100/tauros-336-414-zh`, sai da borda com o texto todo
(título, h1, "About this card"), mas depois do JS tinha **62 vezes "Image Not
Found"**: o verso cinza da carta sem foto, repetido na carta, nas Impressões e
no "Mais do set", todas chinesas sem imagem. Era a única frase de "não
encontrado" numa página de carta, e a linha do soft 404 voltou no painel
logo depois de o site virar inglês (em pt o aviso era "Imagem não
Encontrada"). Desde 2026-12-10 o aviso mora só no `aria-label` do verso e o
CSS o desenha (`.card-back::before`, `content: attr(aria-label)`), então não
entra no texto da página; e a frase virou "No image" / "Sem imagem" / "Sin
imagen". Travado em `tests/verso-sem-imagem.test.mjs`. O outro exemplo
(`/games/one-piece-card-game/romance-dawn/caribou-op01-007`) não deu pra
reproduzir: hoje é 301 pro set renomeado, e a página de destino não tem
verso nenhum. No painel, depois do deploy: "Validar a correção" na linha do
soft 404.

**Rastreada, mas não indexada.** Dez vezes mais em um mês. Os exemplos do
print (Plains do Shards of Alara, Creature Swap do Yu-Gi-Oh!, cartas chinesas
do Pokémon, Secret Lair, Digimon) respondem 200, `index, follow` e canonical
próprio: é a régua de qualidade do Google pra página de carta, a mesma
leitura de 10/11, e o veto a tirar carta do índice segue valendo. O verso
pesava aqui também: carta chinesa ou japonesa sem foto mostrava de 60 a 80
avisos "Image Not Found", mais texto que o próprio parágrafo da carta. O
print não traz o número de **indexadas**, e sem ele não dá pra saber se a
linha cresce com página nova lida pela primeira vez ou com página que saiu
do índice (eram 46,4 mil indexadas em 12/10).

Pra fechar a leitura, falta abrir no painel as linhas do 404 e da cópia com
outra canônica e anotar os exemplos.

## O que o código não resolve

- **Links de fora.** É o que tira um domínio novo do "Detectada, mas não
  indexada": o link no perfil do Instagram, parceiros (lojas, MYP, Liga)
  linkando pro sleevu.app, posts em comunidades e o blog sendo citado.
- **"sleevu" virando "sleeve".** Some quando o Google associa o nome à marca:
  menções com o nome escrito sempre igual (Sleevu, sleevu.app), perfis
  oficiais com o link, e gente buscando o nome e clicando no site. Perfil
  oficial novo (TikTok, YouTube…) entra no `sameAs` do JSON-LD da home.

**Tela da carta como página (2026-10-13).** O endereço da carta deixou de ser
"a tela do set com o popup por cima" (o que o revisor do AdSense e quem vinha
da busca viam): a tela da carta entra no lugar do conteúdo do set
(`body.carta-pagina`), o `h1` servido pela borda passa a ser o da carta e o
"Sobre esta carta" fica aberto dentro dela. É o padrão do mercado (TCGplayer,
Scryfall, Cardmarket, PriceCharting, Collectr na web: página por carta); o
clique dentro do app, no celular, abre por cima da grade em tela cheia; no
desktop, desde 2026-10-14, leva à página (a folha por cima ficou estranha).

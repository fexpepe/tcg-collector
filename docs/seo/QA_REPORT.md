# QA do plano de SEO/GEO

Cada rodada entra no topo, com data, o que foi rodado, o resultado e o que
**não** foi rodado. Gate que não rodou por falta de acesso fica BLOQUEADO,
nunca PASS (seção 10 do plano).

## 2026-12-04 · ADR-6, passo 4: as páginas fixas em inglês

Muda o idioma do HTML (o que o robô lê) de todas as páginas da raiz menos o
blog: home, hub, explorar, FAQ, ajuda, sobre, coleção, 404… (42 arquivos,
`scripts/html-en.mjs`). A `/en/` vira 301 pra `/` e a home perde o hreflang.
O blog e as ferramentas do dono seguem em português. Empilhado no passo 3
(#420). Ver "As páginas fixas em inglês (passo 4)" no
[docs/IDIOMAS.md](../IDIOMAS.md).

### Checks do CI, rodados localmente na branch

| Comando | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **2449/2449 pass**, 0 fail (árvore limpa) |
| `node scripts/check.mjs` | "tudo certo" (a conferência 3c agora compara a página com o i18n do idioma dela: inglês na raiz, português no blog) |
| `node scripts/check-mobile.mjs` | "guardas no lugar" |
| `node scripts/html-en.mjs --check` | "páginas da raiz em dia com o inglês do i18n" (também depois do `seo-estatico --write`, que enche os blocos no deploy) |
| `node scripts/gen-casca-en.mjs --check` | em dia |
| `split-indexes --check`, `check-logos` | não se aplicam |

São 6 testes a menos que no passo 3: o `tests/home-en.test.mjs` travava a
máquina da `/en/` (21 testes) e foi reescrito pro que fica (8); entram o
`tests/html-en.test.mjs` (6) e um caso no `tests/indices.test.mjs` (o índice
sem tabela cai no português). Ajustados pro HTML em inglês: `admin-v3`,
`sobre-jogo`, `casca-en`, `indices`, `sale-folders`, `seo-estatico`,
`textos-da-borda` e `admin-charts` (número com vírgula de milhar).

### No navegador (ensaio local da borda, `/en` pela Function de verdade)

`/`, `/faq`, `/hub`, `/explore`, `/cards`, `/sets`, `/settings`, `/about`,
`/help` e `/collection`, com leitores en, pt e es (Chrome de mesa) e o
Googlebot (navegador em pt-BR), a 1280 e a 390 px:

- en e robô: `lang="en"`, título, h1 e menu em inglês. O Googlebot fica no
  inglês do HTML mesmo com o navegador em português;
- pt e es: `lang` do leitor, título e texto traduzidos (a home em pt mostra
  "R$ 12.480,00" no celular de exemplo), sem `data-i18n-espera` sobrando;
- nenhuma página mais larga que a tela a 390 px;
- `/en/?utm_source=x` → **301** pra `/?utm_source=x`; `/404.html` com
  `lang="en"`;
- um erro de console, só em `/collection` sem sessão ("Transition was
  aborted…", o Chromium cancelando a view transition do redirecionamento pro
  `/login`): é intermitente e aparece igual na `main` (`840eecb`), então não
  é deste passo;
- o "Pokémon Cartas" do h1 de `/cards` em português é o h1 de sempre (jogo +
  "Cartas"), não mudou aqui.

### Depois do deploy (PRs #417 a #425 na `main` em 2026-12-04, com autorização do Fernando)

O #420 e este entraram juntos com o #417 (503 da leitura), o #418 (telas
pessoais com noindex), o #419 (carta sem oferta) e os P2 #422 a #425. Na
`main` final, `node --test` deu 2460/2460, e `check.mjs`, `check-mobile`,
`html-en --check` e `gen-casca-en --check` passaram. O CI e o deploy do
`69911510` (#424; o #425 é só doc) passaram; build no ar `15ba0ddf`.

Por `fetch` com user-agent do Googlebot, contra `https://sleevu.app`, todos ✓:

| O quê | Resultado |
|---|---|
| Home | `lang="en"`, título em inglês, sem hreflang |
| `/en/?utm_source=x`, `/en` | 301 → `/?utm_source=x`, `/` |
| `/faq` | `lang="en"`, "Frequently asked questions", respostas no HTML |
| `/blog` | `lang="pt-BR"` |
| `/collection`, `/wishlist`, `/account` | `noindex` e `lang="en"`; o grupo `*` do `robots.txt` não barra mais `/collection` |
| `/games/naruto?line=nrt-dc` | 301 → `/games/naruto-data-carddass`, num salto |
| `/games/pokemon` | `lang="en"`, "Pokémon TCG — sets and cards", `BreadcrumbList` Games › Pokémon TCG |
| Sets `-en` (Pokémon, Lorcana, One Piece) | 301 pra raiz, com a query |
| `/games/pokemon/base-set` | `lang="en"`, `<title>` com `data-titulo-pt`/`-es` |
| Carta do Charizard do Base Set | `CreativeWork` + `BreadcrumbList`, sem `Product`/`Offer` |
| `/games`, `/hub`, `/artist/5ban-graphics` | `lang="en"` |
| `llms.txt` | "The site is in English" |
| `sitemap.xml`, `sitemap-pages.xml` | sem `sitemap-sets-en`, sem `/en/` nem hreflang |

O `scripts/healthcheck.mjs` deu "Tudo saudável".

No Chromium, 1280 px, leitores en, pt e es e o Googlebot (navegador em
pt-BR), em `/`, `/faq`, `/hub`, `/explore`, `/games/disney-lorcana` e
`/games/pokemon/base-set`: cada leitor no próprio idioma (`lang`, título e
h1), o robô em inglês, sem `data-i18n-espera` sobrando. Dois erros de
console, os dois de fora destes PRs:

- nas páginas estáticas, a CSP do site barra o script inline que a
  Cloudflare injeta pra detectar robô (`window.__CF$cv$params`). Nenhum HTML
  do repositório tem script inline; é ajuste do painel (ou da CSP), com o
  dono;
- no `/explore`, a cotação de moeda da `economia.awesomeapi.com.br` sem CORS.

### Não rodado

- GSC e métricas: **BLOQUEADO** (sem acesso). O que olhar está no
  IMPLEMENTATION.md, "Próximo passo recomendado".
- Termos e Privacidade: o texto em inglês é o do i18n, que já existia; qual
  versão vale juridicamente é decisão do dono (anotado no IMPLEMENTATION.md).

## 2026-12-04 · ADR-6, passo 3: todo o `/games` em inglês na raiz

Muda o idioma do HTML (o que o robô lê) de todas as telas de jogo, set e
carta, da `/games`, das páginas de artista e de deck; toda `-en` vira 301 pra
raiz; o `sitemap-sets-en.xml` sai do índice. Feito de uma vez, sem esperar a
janela de GSC do piloto, a pedido do Fernando. Ver o ADR-6 no
[IMPLEMENTATION.md](IMPLEMENTATION.md) e "A raiz em inglês" no
[docs/IDIOMAS.md](../IDIOMAS.md).

### Checks do CI, rodados localmente na branch

| Comando | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **2455/2455 pass**, 0 fail (árvore limpa, sem a saída do prerender local) |
| `node scripts/check.mjs` | "tudo certo" |
| `node scripts/check-mobile.mjs` | "guardas no lugar" |
| `node scripts/gen-casca-en.mjs --check`, `gen-home-en.mjs --check` | em dia |
| `split-indexes --check`, `check-logos` | não se aplicam |

Testes ajustados (nenhum novo arquivo):

- `tests/raiz-en.test.mjs`: o registro é todo o `JOGOS_URL`; `<set>-en` leva
  301 em todo jogo (pela `onRequestGet` de verdade), inclusive o set que mudou
  de jogo, num 301 só; o set renomeado com `-en` sem o `-en`; o prerender com
  `IDIOMA_ESTATICA = "en"` e o `<html lang>` derivado nas três páginas.
- `tests/games-rota.test.mjs` e `tests/endereco-set-pelo-codigo.test.mjs`: o
  `/set/<slug>-en` antigo e o endereço antigo com `-en` vão direto pra raiz.
- `tests/detail-og.test.mjs`: a prévia do link de set em inglês, sem "the
  Base Set set".

### Medidas no prerender (catálogo do repositório, sem Magic e Yu-Gi-Oh!)

- Páginas `-en` escritas: 2.967 → **0**; nenhuma pasta em `games/`. O índice
  do sitemap vai de 62 a 61 arquivos. Em produção o `sitemap-sets-en.xml`
  tinha 4.241 URLs depois do piloto: é o que vira 301 e sai do deploy.
- `/games`, 884 artistas e 14 decks com `<html lang="en">`, título,
  descrição, og e JSON-LD em inglês (conferido no HTML gerado).
- 48 dos 3.047 sets têm o nome terminando em "Set" e perdem o "set" repetido
  na descrição em inglês.

### No navegador (ensaio local da borda, Function de verdade)

Lorcana e Pokémon (tela do jogo), o set 151 e uma carta dele, `/games`, um
artista e um deck. Leitores en, pt e es (Chrome de mesa) a 1280 e 390 px, e
o Googlebot a 1280:

- en e robô: `lang="en"`, título e texto em inglês, nada de português fora
  dos atributos `data-titulo-*` e dos `<template>`;
- pt e es: `lang` do leitor, título e interface traduzidos (as palavras que o
  filtro marcou no es, "Ordenar" e "cartas marcadas", são do bloco `es` do
  i18n), sem `data-i18n-espera` sobrando;
- nenhum erro de console. `301` conferido em `azurite-sea-en` (com a query),
  `sv03-5-151-en` e `dragon-ball-carddass/dbc-sb01-1-en` → raiz do jogo novo.
- Limite do ensaio: o `data/cards.js` do repositório é um esboço, então a
  grade da 151 sai vazia no cliente (a borda escreve o índice certo); o set
  do Lorcana renderiza com as cartas, a 390 px em pt.

### Não rodado

- Produção: só depois do merge e do deploy (roteiro no IMPLEMENTATION.md,
  "Próximo passo recomendado").
- GSC e métricas: **BLOQUEADO** (sem acesso).

## 2026-12-03 · ADR-6, passo 2: piloto em inglês na raiz (NDC e GCD) + "Lista completa" (PR #415)

Muda URL, idioma do HTML e sitemap, só nos dois jogos do piloto
(`JOGOS_RAIZ_EN`). A descrição do set (SEO-041) muda no catálogo inteiro. Ver
[docs/IDIOMAS.md](../IDIOMAS.md), "O piloto", e o ADR-6 no
[IMPLEMENTATION.md](IMPLEMENTATION.md).

### Checks do CI, rodados localmente na branch

| Comando | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **2455/2455 pass**, 0 fail (já rebaseada sobre o #414; árvore limpa, sem a saída do prerender local) |
| `node scripts/check.mjs` | "tudo certo" (os 73 avisos são chaves órfãs do i18n, já existiam) |
| `node scripts/check-mobile.mjs` | "guardas no lugar" |
| `node scripts/gen-casca-en.mjs --check` | "casca-en-textos.js em dia" |
| `node scripts/gen-home-en.mjs --check` | "home-en-textos.js em dia" |
| `split-indexes --check`, `check-logos` | não se aplicam |

Testes novos:

- `tests/raiz-en.test.mjs` (13). Cobrem:
  - o registro (só jogo que existe; o resto segue pt);
  - a tela do jogo, do set e da carta em inglês, com pt e es nos atributos e
    nos `<template>`;
  - o set sem hreflang;
  - `listaCompleta` e as descrições nos dois idiomas;
  - o desempate em inglês (zh-hk é o chinês tradicional);
  - pela `onRequestGet` de verdade: o 301 do `-en` (com a query, sem ler
    casca nem chunk), o set renomeado sem o `-en` (prefixo e de-para), o jogo
    fora do piloto ainda servindo a `-en` estática, e o **503 com
    Retry-After** quando a decoração falha;
  - o `/set/<slug>-en` antigo;
  - o prerender (sem a `-en`, fora do sitemap, total impresso no mapa da
    prévia), a regra do CSS e o popup da carta.
- `tests/casca-en.test.mjs` (6): a tabela gerada em dia, as chaves das
  cascas, as trocas com um elemento de mentira e todo botão com `aria-label`
  traduzível e `title` com o `data-i18n-title` também (o "Grade"/"Lista" do
  botão de vista ficava em português pra todo mundo; corrigido em seis
  cascas).
- Ajustados: `games-rota` (descrição "catalogadas"), `detail-og` (o 6.º campo
  do mapa e a prévia que só diz "lista completa" com o total impresso),
  `idioma-cedo` (HTML em inglês: quem lê em pt espera o pacote).

### Medidas no prerender (antes × depois, catálogo do repositório)

- Páginas `-en`: 3.047 → **2.967**. Saem as 80 do piloto (42 da NDC, 38 do
  GCD); o `sitemap-sets-en.xml` vai de 3.047 a 2.967 URLs.
- Descrição das `-en` que ficam: **809 mudaram**. 664 sets incompletos ("The
  N catalogued cards…"), 124 sem total impresso, 21 de uma carta só. Nos 124
  sem total impresso, a linha abaixo do título também perde o "N official
  cards", que era o número do catálogo apresentado como oficial. Comparando
  todo o HTML das 2.967 páginas, nenhuma outra diferença.
- No catálogo de antes, 668 dos 3.047 sets tinham menos cartas que o total
  impresso; 4 deles são do piloto (NDC: Narutimate Cross Ch. 4, 53/54; GCD:
  dois com 20/21 e um com 41/42).

### Na borda (ensaio local)

A Function `functions/games/[[path]].js` de verdade, num servidor Node com o
`html-rewriter-wasm` no lugar do HTMLRewriter da Cloudflare. Os chunks de set
saíram do `data/<jogo>/cards.js`.

| Pedido | Resultado |
|---|---|
| `/games/naruto-data-carddass`, `/games/gundam-carddass` | 200, `lang="en"`, título, descrição, "Sobre", JSON-LD, índice e texto da casca em inglês; `data-titulo-pt`/`-es` no `<title>` |
| Set e carta da NDC | 200, `lang="en"`, sem hreflang no set; ficha, "About this card" e trilha "Games" em inglês; pt e es só dentro de `<template>` |
| `<set>-en` da NDC e do GCD, com `?utm_source=x` | **301** pra raiz, com a query |
| Controle: `pokemon-carddass/<set>-en` | 200, a página estática de sempre |
| Controle: `/games/pokemon-carddass` | igual à de antes, em pt |

### No navegador (Chromium do Playwright, user-agent de Chrome de mesa)

Locale en-US, pt-BR e es-ES, e Googlebot. Tela do jogo, do set e da carta da
NDC, a do GCD e o controle (`pokemon-carddass`), a 1280 e a 390 px.

| Cenário | Resultado |
|---|---|
| en | Tudo em inglês, `lang=en`, "Sobre" en visível |
| pt | `lang=pt-BR`, título do `data-titulo-pt`, "Sobre" redesenhado em pt e visível, interface em pt |
| es | `lang=es`, título em espanhol, "Sobre" e interface em espanhol |
| Googlebot | Piloto em inglês (`lang=en`); controle em pt, como antes |
| Popup da carta | O texto de abertura no idioma de quem lê (en, pt, es) |

Nenhum erro de JS em nenhum cenário. As capturas a 1280 e 390 px saíram
iguais às de antes, só com o texto trocado.

### Passo 1 em produção (PR #413, build `e1fa850a`)

Conferido em 2026-12-03 no Chromium, contra `https://sleevu.app`:

| Cenário | `/games` | `/novidades` |
|---|---|---|
| es | `lang=es`, "Juegos", "56 juegos de cartas coleccionables…" | `lang=es`, "Novedades" |
| en | `lang=en`, "Games", "77,143 cards" | `lang=en`, "What's new" |
| Googlebot | `lang=pt-BR`, "Jogos", nada traduzido | `lang=pt-BR`, "Novidades" |

### Depois do deploy (PR #415, squash `aad8e8d` na `main` em 2026-12-03, com autorização do Fernando)

CI e "Build e deploy (Cloudflare Pages)" da `main` verdes; build no ar
`e950d694`.

Com `curl` (user-agent de Chrome de mesa e de Googlebot):

| Pedido | Resultado |
|---|---|
| `naruto-data-carddass/narutimate-card-battle-promotional-cards-en?utm_source=x` | **301** → raiz do set, com a query |
| `gundam-carddass/gcd-gd01-1-en` | **301** → `gundam-carddass/gcd-gd01-1` |
| `/set/narutimate-card-battle-promotional-cards-en` (antigo) | **301** direto pra raiz, um salto só |
| Controle: `pokemon-carddass/pcd-p1-1-en` | 200, a estática de sempre |
| Tela do jogo da NDC e do GCD (robô) | `lang="en"`, título em inglês com `data-titulo-pt`/`-es`, descrição do "Sobre" em inglês, "All sets of", "Search:", "View the list"; nenhum texto pt; sem hreflang |
| Set da NDC (robô) | `lang="en"`, "Complete list of all 36 cards…" (o set está completo: 36/36), "All cards of"; sem hreflang |
| Carta da NDC (robô) | `lang="en"`, "About this card", "Card details"; pt só dentro de `<template>` |
| Controle: `/games/pokemon-carddass` (robô) | `lang="pt-BR"`, em português, como antes |
| `sitemap-sets-en.xml` | 4.241 URLs (o catálogo do deploy tem mais jogos que o do repositório); **0** da NDC, **0** do GCD; as 4 do Pokémon Carddass seguem |

No Chromium, contra `https://sleevu.app` (en-US, pt-BR, es-ES e Googlebot,
1280 px; jogo, set e carta da NDC, GCD e controle): o mesmo resultado do
ensaio local. Quem lê em pt ou es vê título, "Sobre" e interface no próprio
idioma, e o robô lê o piloto em inglês e o controle em pt. Nenhum erro de JS.

Achado de passagem, **anterior a esta PR**: dentro da mesma sessão, um jogo
ainda não visitado abre pela cópia genérica do `sets.html` que o service
worker guarda (`reservaDaNavegacao`, `sw.js`, desde 2026-09-30), e a aba fica
"Sets - Sleevu" até a próxima visita. Reproduz sem passar pelo piloto e não
afeta o robô (sem service worker). Fica como melhoria à parte: o cliente
montar o título pelo jogo do endereço.

**Não rodado:** o Search Console, que o Fernando acompanha por 1 a 2 semanas
antes do passo 3.

## 2026-12-03 · ADR-6, passo 1: tradução completa no cliente (PR #413)

Sem mudança de URL, canonical, hreflang, sitemap ou robots. O que muda é o que
**gente** lê em en/es nas páginas estáticas e nas Novidades, e a ordem de
fallback (idioma → en → pt). Ver [docs/IDIOMAS.md](../IDIOMAS.md).

### Checks do CI, rodados localmente na branch

| Comando | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **2426/2426 pass**, 0 fail. Rodado com a árvore limpa: com o que o prerender local gera na raiz (`sitemap-*.xml`, `games.html`…), o `headers-link` reprova por arquivo que só existe no deploy. |
| `node scripts/check.mjs` | "tudo certo" |
| `node scripts/check-mobile.mjs` | "guardas no lugar" |
| `node scripts/split-i18n.mjs` (simulação) | Mesmos bytes de antes nos 39 arquivos: o preenchimento com o inglês é no-op hoje. |
| `split-indexes --check`, `check-logos` | não se aplicam |

Testes novos:

- `tests/estatica-textos.test.mjs` (15). Cobrem:
  - paridade das chaves;
  - igualdade com o i18n do app;
  - fallback;
  - plural e número;
  - o escape das marcas;
  - a tradução de texto, aria e alt;
  - o theme.js com gente, escolha salva, robô e página sem `data-traduzivel`;
  - a regra do CSS;
  - o prerender.
- `tests/changelog-idiomas.test.mjs` (4). Cobrem:
  - as três línguas em toda nota;
  - o fallback do news.js;
  - o `t()` de verdade, tirado do shared.js;
  - o split-i18n.
- Ajustados:
  - `theme-idioma` aceita o `data-traduzivel`;
  - `idioma-cedo` aceita a regra do CSS com o `[data-tx]`;
  - `i18n-falha`: o antigo "controle" esperava o TypeError do `t()` sem
    tabela, que deixou de existir. Agora o teste trava que a tela sobe.

### O robô lê o mesmo de antes

O prerender rodou duas vezes, antes e depois, com o catálogo do repositório.
Na saída, foram comparados o texto visível, `alt`, `aria-label`, `content`,
`href`, `src`, `<title>` e JSON-LD, em 884 páginas de artista, 14 de deck e a
`/games`:

- **898 idênticas;**
- 1 diferença: na `/games`, o jogo com um set e uma carta passou de
  "1 sets · 1 cartas" a "1 set · 1 carta".

Peso do HTML (marcas `data-tx*` e a tag do script):

| Página | Antes | Depois |
|---|---|---|
| Artista, total | 38,2 MB (gzip 4,56 MB) | 38,9 MB (gzip 4,68 MB) |
| Deck, total | 166 KB | 175 KB |
| `/games` | 31,4 KB | 36,6 KB |

O `src/estatica-textos.js` desce em `defer`: 13,7 KB no repositório, ~2,3 KB
minificado e com gzip.

### No navegador (Chromium do Playwright, user-agent de Chrome de mesa)

As páginas saíram do prerender local e foram servidas com `http-server`. Os
cenários:

- `locale` pt-BR, en-US e es-ES;
- en-US com a escolha "pt" salva;
- Googlebot.

Cada um passou pela `/games`, por `/artist/0313` (313 cartas, com o "E mais")
e por um deck de Commander com duas zonas.

| Cenário | Resultado |
|---|---|
| pt | Tudo em pt, `lang=pt-BR`, nada em espera |
| en | Título, menu, `aria-label`, h1, contagens ("77,143 cards"), "And 193 more cards — see them all on Sleevu.", `alt` "…, art by 0313", "Commander · 1", CTA: tudo em inglês, `lang=en` |
| es | Idem em espanhol ("Y 193 cartas más", "Portada del deck…", "Dónde aparece 0313"), `lang=es` |
| en com "pt" salvo | pt (a escolha vence o navegador) |
| Googlebot | pt, `lang=pt-BR`: nada traduzido nem escondido |

Em todos os cenários: nenhum erro de JS, nenhum texto preso invisível e
nenhuma rolagem lateral, a 1280 e a 390 px.

O layout do deck a 390 px é o mesmo em pt e es. O CTA quebra em 4 linhas nas
duas línguas, como antes.

**Não rodado:** produção. O deploy depende do merge.

## 2026-12-03 · F0 + F1 (PR "SEO/GEO F0+F1")

### Checks do CI, rodados localmente na branch

| Comando | Resultado |
|---|---|
| `node --test tests/*.test.mjs` | **2407/2407 pass**, 0 fail. Inclui o novo `tests/html-inicial.test.mjs` (5 testes) e os ajustados `games-url`, `home-en` e `seo-vintage`. |
| `node scripts/check.mjs` | "tudo certo". Os 73 avisos são os mesmos que já existiam antes da mudança. |
| `node scripts/check-mobile.mjs` | "guardas no lugar" |
| `node scripts/bundle-boot.mjs --check` | 46 páginas no formato esperado |
| Orçamento de peso (`split-css --write` + esbuild + `check-size.mjs`, como o CI) | `shared.js` 84,1 / 84,8 KB gz, igual a antes da mudança (o i18n perdeu chaves mortas e o shared.js perdeu os `titleKey`). `styles.min.css` 35,8 / 40,0 KB gz. |
| `split-indexes --check`, `check-logos` | não se aplicam (nem `data/indexes*` nem logo foram mexidos) |

### No navegador (Chromium do Playwright)

As páginas locais foram servidas com `npx http-server`. Para as páginas de
linha, o HTML de produção foi carregado com o `shared.js`, o `app.js` e o
`detail.js` da branch.

| Cenário | Antes | Depois |
|---|---|---|
| JS desligado (`javaScriptEnabled: false`), `sets.html`, `detail.html`, `vintage.html` | Cartão "Esta tela não terminou de carregar" visível sobre a página | Cartão escondido (`@media (scripting: none)`); contadores "—"; avisos de vazio sem texto |
| Só o `theme.js` roda (bloqueio de `src/(game\|shared).js`): o caso real de falha do boot | Cartão com texto do HTML | Cartão visível com o texto do CSS, em pt, en (`lang=en`) e es a 390 px. O texto é igual ao i18n. |
| Normal, busca de marca sem resultado no `/vintage` | "Nenhuma marca com esse nome." | Igual. O texto vem do `applyTranslations`. |
| `/games/naruto-data-carddass`, h1 / trilha com JS | "Data Carddass (arcade) Vintage · Data Carddass — arcade (2005–2010)" / "Jogos › Naruto Card Game › Vintage · Data Carddass…" | "Naruto Data Carddass Sets" / "Jogos › Naruto Data Carddass" |
| Set da NDC, trilha | "Jogos › Naruto Card Game › Vintage · Data Carddass… › set" | "Jogos › Naruto Data Carddass › set", igual ao `BreadcrumbList` |
| `one-piece-carddass-hyper-battle`, `naruto-ccg`, `one-piece-card-game-2002` | h1 trocado pelo título antigo da linha | h1 = "<nome no registro> Sets" (o que a borda serve) |
| `/games/gundam-carddass`, `/games/naruto-card-game` | — | Inalterados |

Visual conferido em desktop (1280 px) e a 390 px. As capturas ficaram no
scratchpad da sessão e não foram versionadas.

### Gates do plano (seção 10)

| Teste | Status | Como / o que falta |
|---|---|---|
| T01 HTTP | PARCIAL | Amostra: 200 nas URLs públicas, 404 de verdade no inválido, redirects em um salto e sem loop (`URL_INVENTORY.csv`). O **503** existe no código (`provisoria` em `functions/games/[[path]].js`), mas **não tem teste nem foi simulado**: pendente. |
| T02 HTML bruto | PASS (amostra) | h1, title, canonical e links de set/carta no HTML sem JS. **Depois do deploy:** conferir que o texto do cartão e dos avisos sumiu do HTML (comando abaixo). |
| T03 Hidratação | PASS (pilotos + linhas) | Contagem do JS = contagem da borda (50 cartas, 42/38 sets); h1/trilha sem troca nas linhas. |
| T04 Privacidade | PARCIAL | Anônimo: `/collection` é casca, sem dado; `/api/collection` 404. Conta de teste autenticada: **BLOQUEADO**. |
| T05 Robots | PASS | `tests/robots.test.mjs`. Política de treino não mexida. |
| T06 Canonical | PASS (amostra) | Próprio e absoluto; query de rastreio fora; pages.dev/www com canonical no apex (www→apex 301: BLOQUEADO). |
| T07 Sitemap | PASS | `tests/sitemap.test.mjs`; limites e contagens na AUDIT, seção 7. |
| T08 Paginação | NÃO SE APLICA | Não há paginação de servidor (set inteiro numa página). |
| T09 Funcional | PASS (local) | A suíte inteira passa; filtros e busca do vintage conferidos no navegador. Login/coleção com conta: BLOQUEADO (sem conta de teste). |
| T10 i18n | PASS (sets) | hreflang recíproco pt/en nos sets da amostra. |
| T11 JSON-LD | PASS (sintaxe) | Todos parseiam; `tests/json-ld.test.mjs` cobre o escape. Paridade semântica `Product`/`Offer`: decisão pendente. |
| T12 Imagens | PARCIAL | Alt e dimensões na carta: ok. Set pt sem `<img>` no HTML. |
| T13 Performance | BLOQUEADO (campo) | TTFB de laboratório via proxy, na AUDIT. |
| T14 Conteúdo | **FALHA conhecida** | "Lista completa das N cartas" em sets incompletos (4 nos pilotos). P1, fora desta PR. |
| T15 Segurança | PASS | `jsonLdSeguro` testado; canonical por origem fixa; nada privado no HTML. |

### Depois do deploy (PR #412, squash na `main` em 2026-12-03, com autorização do Fernando)

O deploy foi conferido em produção com o comando abaixo e com o navegador
(user-agent de Chrome de mesa):

- **0** ocorrências dos textos de estado falso nas 4 URLs;
- NDC e GCD com o h1 e a trilha do registro também depois do JS;
- com o JS desligado, o cartão de falha fica escondido e os contadores
  mostram "—".

T02 passou a PASS também em produção.


```bash
for u in /games/naruto-data-carddass /games/gundam-carddass \
  /games/naruto-data-carddass/narutimate-mission-ch-1-blue-sky-a-new-departure /vintage; do
  curl -s "https://sleevu.app$u" | grep -c -e 'não terminou de carregar' -e 'Nenhum set' \
    -e 'Nenhuma carta' -e 'Nenhuma marca' -e 'id="totalCount">0<'
done   # esperado: 0 em todas
```

### Rollback

A mudança não toca URL, dado, sitemap, redirect, robots nem banco. Para
voltar, basta reverter os commits da PR. Não há nada a restaurar fora do
código.

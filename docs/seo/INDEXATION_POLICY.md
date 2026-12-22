# Política de indexação em vigor (2026-12-03)

Isto descreve **o que o código faz hoje**, não uma política nova. O plano
(SEO-020) pede uma função única de elegibilidade (`getIndexability`). Ela
ainda não existe: as regras abaixo estão espalhadas pelos arquivos citados em
cada linha. Quem for criar esse módulo deve partir desta tabela e manter os
testes que já a travam.

## Quem entra, quem sai

| Tipo | URL | Indexa? | Sitemap | Onde a regra mora |
|---|---|---|---|---|
| Home | `/` | sim, em inglês, sem hreflang (ADR-6 passo 4, 2026-12-04) | `sitemap-pages.xml` | `STATIC_URLS` no `prerender-catalog.mjs` |
| Home em inglês (antiga) | `/en/`, `/en` | não: **301** pra `/` (a home já é em inglês) | não | `functions/en.js` |
| Páginas públicas | `/hub`, `/vintage`, `/explore`, `/search`, `/cards`, `/games`, `/tools`, `/about`… | sim, em inglês (o HTML nasce assim desde o passo 4; pt e es são tradução de interface no mesmo endereço) | `sitemap-pages.xml` | `STATIC_URLS` no `prerender-catalog.mjs`; o texto, `scripts/html-en.mjs` |
| Blog | `/blog`, `/blog/<slug>` | `/blog` só com post publicado; com zero posts leva noindex | `sitemap-blog.xml` | `prerender-catalog.mjs`, Function do blog |
| Jogo | `/games/<jogo>` | sim, se o jogo tem ao menos um set com página | `sitemap-games.xml` | `buildSitemaps` (filtro `jogos`), `functions/games/[[path]].js` |
| Linha que virou jogo | `/games/naruto-data-carddass` etc. | sim (é jogo próprio no `JOGOS_URL`) | `sitemap-games.xml` | `functions/_lib/jogos.js` |
| Set | `/games/<jogo>/<set>` | sim, todo set com ao menos uma carta não aposentada | `sitemap-sets.xml` | `prerender-catalog.mjs` (`setPages`) |
| Set em inglês (antigo) | `/games/<jogo>/<set>-en` | não: **301** pra raiz, que é a página em inglês (todo jogo desde 2026-12-04, ADR-6 passo 3) | não (o `sitemap-sets-en.xml` sai do índice, vazio) | `telaDoSetDecorada` em `functions/games/[[path]].js`, `JOGOS_RAIZ_EN` em `functions/_lib/jogos.js` |
| Carta | `/games/<jogo>/<set>/<carta>` | sim, toda carta não aposentada de um set com página | `sitemap-cards-<jogo>[-N].xml`, até 45.000 por arquivo e sem `lastmod` | `buildSitemaps`, `functions/_lib/slug-carta.js` |
| Artista | `/artist/<slug>` | os 900 primeiros (`ARTIST_PAGES`) | `sitemap-artists.xml` | `prerender-catalog.mjs` |
| Deck da comunidade | `/deck/<slug>` | os públicos | `sitemap-decks.xml` | `prerender-catalog.mjs` |
| Tela de Sets sem jogo | `/sets` | **noindex** | não | `functions/sets.js` |
| Filtros e busca | `?q=`, `?set=`, `?rarity=`, `?sort=`, `?pmin=`, `?pmax=` | não (**Disallow**) | não | `robots.txt` |
| Query de rastreio ou sem efeito | `?utm_*`, `?page=` | canonical sem a query | não | borda (canonical fixo por entidade) |
| Filtro do vintage | `/vintage?marca=` | canonical `/vintage` | não | `vintage.html` / `src/vintage.js` |
| Telas pessoais e conta | `/collection`, `/account`, `/dashboard`, `/wishlist`, `/login`… | **noindex** na página, rastreio liberado pro buscador (2026-12-04; ver "Decisões") | não | o `<meta name="robots">` de cada `*.html`; `robots.txt` só as barra pros robôs de treino; o perfil público (`/users/<nome>`) tira o noindex da shell |
| Admin | `/admin` | **noindex** + Disallow | não | `admin.html` |
| Inexistente | jogo, set ou carta que não existe | **404** de verdade, com noindex | não | `functions/games/[[path]].js` |
| Falha da borda | erro ao decorar, ou ao ler o mapa do jogo, o Sobre ou o chunk de cartas (2026-12-04) | **503** + `Retry-After`, sem cache | — | `provisoria` e `jsonDoSiteOuFalha` (`functions/games/[[path]].js`, `functions/_lib/borda.js`) |
| Endereço antigo | apelido de jogo, set renomeado, carta movida, linha que virou jogo, `.html` | **301/308** para o destino, em um salto | só o destino | `_redirects`, `data/cartas-movidas.json`, `data/sets-renomeados*.json`, `LINHAS_VIRARAM_JOGO`, `cartaParecida` |
| Host alternativo | `www.sleevu.app`, `sleevu.com.br`, `www.sleevu.com.br` | 301 para `https://sleevu.app` (desde 22/12/2026; só `www.sleevu.app/ponte` responde 200, com `noindex`) | não | `docs/SEO.md` › "Fora do repositório" |
| Host técnico | `tcg-collector.pages.dev` | 200 com canonical para `https://sleevu.app` | não | `docs/SEO.md` › "Fora do repositório" |

## Regras que valem para todo tipo

- Canonical absoluto, montado a partir da origem fixa `https://sleevu.app`,
  nunca do `Host` da requisição. O pages.dev devolve canonical do apex.
- O sitemap anuncia só o destino final: nunca apelido, redirect, noindex ou
  URL bloqueada no robots. `tests/sitemap.test.mjs` e `tests/robots.test.mjs`
  conferem isso.
- Os robôs de treino de IA têm grupo próprio no robots, que repete todas as
  regras do `*` e fecha imagens e dados. A política foi decidida pelo dono em
  16/11/2026 e não deve ser mudada sem pedido.
- A ausência de imagem não tira a carta do índice. As 139 cartas sem imagem
  da NDC estão no sitemap, o que bate com o plano ("não é veto automático").

## Decisões do dono (as tomadas e as pendentes)

1. **Telas pessoais: noindex, com o rastreio liberado** *(decidido em
   2026-12-04, pela recomendação do Claude, com o aval do Fernando)*. Antes
   respondiam 200 com só o Disallow, e o robô nunca lia um noindex: URL
   barrada pode entrar no índice só pelo link ("indexada, mas bloqueada"), e
   o menu de toda página aponta pra elas. Agora:
   - todas as 13 têm `<meta name="robots" content="noindex">`;
   - o `robots.txt` não as barra mais no grupo `*` (seguem barradas pros
     robôs de treino, que não indexam);
   - o perfil público e a pasta de vendas publicada, que usam a shell da
     `/collection`, tiram o noindex na borda;
   - o Disallow **não volta** depois: são endereços fixos e poucos, e o
     noindex resolve sozinho. No GSC elas passam de "Bloqueada pelo
     robots.txt" a "Excluída pela tag noindex" (esperado).

   Travado em `tests/robots.test.mjs`.
2. **Carta com preço: sem `Product` + `Offer`, `CreativeWork` como as
   outras** *(decidido em 2026-12-04, pela recomendação do Claude, com o aval
   do Fernando)*. A carta com preço saía como `Product` com uma
   `AggregateOffer` "InStock" de uma oferta só. O Sleevu não vende carta: o
   preço é referência de mercado (vendas e anúncios de outras lojas), e o
   Google pede que oferta marcada seja oferta de verdade na página. Sem
   oferta, o `Product` vira item inválido (precisa de `offers`, `review` ou
   `aggregateRating`), então não há `Product` honesto aqui.
   - Toda carta sai com o `CreativeWork` que o vintage já usava (outros
     nomes, os outros formatos do número, edição, data, ilustrador, set e
     jogo) e a trilha.
   - O preço segue no texto da página e na descrição.
   - Custo: o preço deixa de poder aparecer como resultado rico no Google.
     Risco evitado: ação manual por dado estruturado enganoso e a promessa
     de "em estoque" pra quem clica.

   Travado em `tests/pagina-carta.test.mjs` e `tests/seo-vintage.test.mjs`.
3. **www → apex (301).** É uma regra no painel da Cloudflare.

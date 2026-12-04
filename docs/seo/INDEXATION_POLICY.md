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
| Telas pessoais e conta | `/collection`, `/account`, `/dashboard`, `/wishlist`, `/login`… | **Disallow**, sem noindex (ver "Decisões pendentes") | não | `robots.txt`, `STATIC_URLS` (estão fora) |
| Admin | `/admin` | **noindex** + Disallow | não | `admin.html` |
| Inexistente | jogo, set ou carta que não existe | **404** de verdade, com noindex | não | `functions/games/[[path]].js` |
| Falha da borda | erro ao decorar | **503** + `Retry-After` | — | `provisoria` em `functions/games/[[path]].js` |
| Endereço antigo | apelido de jogo, set renomeado, carta movida, linha que virou jogo, `.html` | **301/308** para o destino, em um salto | só o destino | `_redirects`, `data/cartas-movidas.json`, `data/sets-renomeados*.json`, `LINHAS_VIRARAM_JOGO`, `cartaParecida` |
| Host alternativo | `www.sleevu.app`, `tcg-collector.pages.dev` | 200 com canonical para `https://sleevu.app` (o 301 do www está pendente, com o dono) | não | `docs/SEO.md` › "Fora do repositório" |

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

## Decisões pendentes (dono)

1. **Telas pessoais: Disallow ou noindex.** Hoje respondem 200 com canonical
   próprio e só o Disallow, então o robô nunca lê um noindex. Se alguma já
   estiver no índice como "indexada, mas bloqueada", o caminho do plano é:
   - pôr `noindex` (meta ou `X-Robots-Tag`);
   - liberar o rastreio até ela sair do índice;
   - depois voltar o Disallow.

   Sem dado do GSC, não dá para saber se isso acontece. Não foi mexido.
2. **Carta com preço como `Product` + `Offer`.** O preço é referência de
   mercado, não oferta do Sleevu. O plano desaconselha declarar `Offer` sem
   venda real. Mudar afeta o rich result atual: é decisão do dono, com dado
   do GSC.
3. **www → apex (301).** É uma regra no painel da Cloudflare.

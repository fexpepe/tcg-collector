# Auditoria F0 de SEO/GEO (2026-12-03)

Primeira fase do *SEO & GEO Master Plan* (v1.0, 03/12/2026). O plano foi
escrito por ferramentas autônomas, **sem acesso ao repositório**. Por isso
cada item abaixo foi conferido no código e em produção antes de ganhar status.
O que já existia está em [docs/SEO.md](../SEO.md), que continua sendo o
registro principal de SEO do site. Esta pasta (`docs/seo/`) acompanha a
execução do plano.

- O que foi feito e o que falta: [IMPLEMENTATION.md](IMPLEMENTATION.md)
- Testes e evidências de antes e depois: [QA_REPORT.md](QA_REPORT.md)
- Regras de indexação em vigor: [INDEXATION_POLICY.md](INDEXATION_POLICY.md)
- Amostra de URLs medida: [URL_INVENTORY.csv](URL_INVENTORY.csv)
- Consultas e páginas-alvo: [KEYWORD_MAP.csv](KEYWORD_MAP.csv)

Legenda de status: **OK** já está certo · **PARCIAL** · **ERRADO** · **FALTA**
· **BLOQUEADO** depende do dono (acesso ou decisão) · **NÃO SE APLICA**.

## 1. Método e limites

- **Produção**, 03/12/2026, a partir do contêiner da sessão (o tráfego passa
  por um proxy, então os tempos não representam o usuário). Foram usados
  `curl` com o UA do Googlebot smartphone e o Chromium do Playwright, com JS
  ligado e desligado, em desktop e em 390 px.
- **Amostra sequencial e pequena, sem crawl.** São 25 URLs tiradas dos sitemaps
  dos pilotos (16 cartas, 6 sets pt e 3 sets -en) e mais 18 testes de jogo,
  host, query, área privada e 404. Tudo está no
  [URL_INVENTORY.csv](URL_INVENTORY.csv), com o `entity_id` real: o id da
  carta é calculado com o mesmo `slugsDasCartas` da borda sobre
  `data/<jogo>/cards.js`, e o do set é o slug do endereço.
- **Código**: as Functions da borda (`functions/games/[[path]].js`,
  `functions/_lib/*`), o prerender (`scripts/prerender-catalog.mjs`), o
  `seo-estatico`, `robots.txt`, `_redirects`, `src/*.js`, `styles.css` e os
  testes de SEO que já existiam (`sitemap`, `robots`, `indexnow`, `json-ld`,
  `seo-estatico`, `seo-vintage`, `games-rota`, `pagina-carta`).
- **Não medido (BLOQUEADO):**
  - Search Console e Bing Webmaster: sem acesso nesta sessão.
  - CrUX/RUM (LCP, INP e CLS de campo).
  - Logs da Cloudflare (crawler real, WAF, 5xx).
  - Sessão autenticada com conta de teste: não há conta de teste disponível.
    A sessão anônima foi testada.

## 2. A stack real, frente ao que o plano supõe

O plano pede que nada seja presumido. É isto que existe:

| Plano supõe / pergunta | Real |
|---|---|
| Framework (Next/React/Vite?) | **Nenhum.** HTML estático + JS global + `styles.css` único. Não há build de app: o deploy só faz hash dos assets, divide o CSS e o i18n e roda o prerender. |
| SSR/SSG? | **Os dois, sem framework.** Os sets -en, as páginas estáticas e os índices são pré-renderizados no deploy. Jogo, set pt e carta são decorados **na borda** (Cloudflare Pages Functions + `HTMLRewriter`): `/games/<jogo>` usa a casca `sets.html`, `/games/<jogo>/<set>[/<carta>]` usa a `detail.html`. Título, meta, canonical, hreflang, JSON-LD, h1, texto "Sobre" e a lista de links saem no HTML. |
| Banco | O catálogo é arquivo: `data/<jogo>/cards.js` em chunks, gerados pelos scripts de sync. O Supabase guarda só os dados do usuário (coleção, conta) e é lido no cliente, com sessão. |
| Rota de imagem | `assets/cards/...` (próprio) e o espelho `img.sleevu.app`, ou `wsrv.nl` em parte do vintage. |
| i18n | pt-BR é o padrão no endereço canônico. Os sets têm a variante `-en`, pré-renderizada com hreflang recíproco, e a home tem `/en/`. A interface também fala espanhol (`src/i18n.js`), mas sem URL própria. |

**Decisão de renderização (F0):** manter a borda e o prerender. Eles já
entregam o conteúdo principal no HTML. Nenhuma migração de framework se
justifica por SEO (e o plano também a desaconselha).

## 3. OBS-01 a OBS-04: o que era e a causa raiz

| ID | URL | HTML cru (produção, antes) | DOM com JS (produção) | JS desligado (Chromium real) |
|---|---|---|---|---|
| OBS-01 | `/games/naruto-data-carddass` | 42 links de set + "Esta tela não terminou de carregar" + "Nenhum set encontrado" | Grade cheia (47 cartões) e índice com 42 sets. **Sem** aviso. | **O cartão de falha aparecia** sobre a página. |
| OBS-02 | `/games/gundam-carddass` | 38 links de set + os mesmos dois textos | Grade cheia (46 cartões), 38 sets. Sem aviso. | Cartão de falha visível. |
| OBS-03 | `/games/naruto-data-carddass/narutimate-mission-ch-1-blue-sky-a-new-departure` | 50 links de carta + `totalCount` = **0** e "0 cartas nessa página" + "Nenhuma carta encontrada" | `totalCount` = 50, grade com as 50. | Cartão de falha + contadores 0. |
| OBS-04 | `/vintage` | Links dos jogos + "Nenhuma marca com esse nome." + "Nenhum jogo vintage…" | Lista certa, sem aviso. | Cartão de falha visível. |

A diferença entre os 47/46 cartões da grade e os 42/38 links do índice não
foi investigada nesta sessão.

**Causa raiz.** Os dados nunca estiveram errados: a borda serve os sets e as
cartas certos, e o JS mostra a mesma contagem. O que se contradizia era
**texto de outros estados morando no HTML**:

1. **O cartão da saída de emergência** (`.falha-boot`, `hidden`).
   - O CSS só o acende quando o JS não rodou (`html:not([data-game])`) ou não
     terminou em 15 s (`html:not([data-app])`).
   - O texto dele estava escrito no HTML de 45 páginas.
2. **Os avisos de "nenhum resultado"** (`#emptyState`, `#vtVazio`,
   `#vtMarcaVazio`, `#exploreEmpty`), também `hidden` e com o texto no HTML.
3. **Os contadores do set**, que nasciam `0` / `0%` até o `detail.js`
   escrever.

Um extrator de texto (a ferramenta que produziu o plano, leitores de página
das buscas de IA, robôs sem JS) ignora `hidden` e CSS. Lido assim, o HTML
dizia as duas coisas ao mesmo tempo. O Googlebot, que renderiza, via a página
certa.

Havia ainda **um defeito de verdade, visível para gente**. Com o JavaScript
desligado, o `boot.js` não roda, o `html` fica sem `data-game` e a regra (1)
acendia o cartão "não terminou de carregar" sobre uma página que estava
inteira no HTML.

**Correção (F1, nesta PR), sem esconder texto por CSS, como o plano pede:**

- O texto do cartão saiu do HTML e vem do CSS (`:empty::before`). As três
  línguas são iguais ao `src/i18n.js`, e o teste trava isso. O cartão aparece
  igual quando o JS falha, mas extrator de texto não lê `content` de CSS.
- Com `@media (scripting: none)`, o cartão não acende se o JS está desligado.
  Isso foi conferido no Chromium.
- Os avisos de vazio nascem vazios. O `applyTranslations` (`src/shared.js`) os
  preenche no navegador pelo `data-i18n`, como já fazia em todas as línguas.
  Conferido: a busca de marca sem resultado mostra "Nenhuma marca com esse
  nome.".
- Os contadores do set nascem "—". O `detail.js` sempre os escreve quando a
  grade sai.

## 4. OBS-05, OBS-06 e hipóteses

| ID | Resultado |
|---|---|
| OBS-05 | **OK.** O "Sobre" dos jogos vintage (história, datas, fabricante, fontes, timeline) existe e vai no HTML com JSON-LD `Game`. Os dois pilotos têm. Reaproveitar, não duplicar. |
| OBS-06 | **OK, com ressalva.** A interface (pt/en/es) é separada do idioma da edição física: o slug da carta leva `-jp` e o JSON-LD leva `inLanguage`. A interface não filtra cartas por idioma. Ressalva: no GCD, 977 das 1.477 cartas só têm nome em japonês, sem `nameEn`, e o endereço fica só com número (`/games/gundam-carddass/gcd-gd10/395-44-jp`). É dado, não código (ver 7). |
| HIP-01 | **Confirmada em parte.** O `www.sleevu.app` respondia **200** (com canonical para o apex). **Resolvida em 22/12/2026**: regra 301 na Cloudflare, menos o `/ponte` (docs/SEO.md, "Fora do repositório"). `tcg-collector.pages.dev` também responde 200 com canonical certo. Os apelidos de slug já respondem 301 em um salto. |
| HIP-02 | **Falsa.** `robots.txt` e `sitemap.xml` respondem 200. O índice tem 67 shards. |
| HIP-03 | **BLOQUEADO.** Sem GSC, Bing ou dados de backlinks. O docs/SEO.md tem as medições manuais anteriores (relatórios de páginas de out. e nov.). |

## 5. Matriz por tarefa do plano

| Tarefa | Status | Evidência / o que falta |
|---|---|---|
| **SEO-001** Inventário | PARCIAL | Este documento e o `URL_INVENTORY.csv`. Faltam GSC/Bing, CWV de campo e a sessão autenticada: **BLOQUEADO**. |
| **SEO-010** Catálogo público resiliente | PARCIAL → **OK** no que cabe ao HTML inicial (esta PR) | Já existia: catálogo sem depender de login; borda com HTML útil; **503 + Retry-After** quando a decoração falha (`provisoria`); **404 de verdade** para jogo, set e carta inexistentes (medido). Esta PR tirou os estados falsos do HTML (seção 3). Sobra: o menu e o rodapé só existem com JS (já anotado no SEO.md); breadcrumb visível só com JS (o JSON-LD tem). |
| **SEO-011** Canonical/redirects/HTTP | PARCIAL | **OK:** canonical absoluto, próprio e independente do `Host` (o pages.dev devolve canonical do apex); http→https 301; barra final 301; maiúsculas 301; `.html` e `/vintage/` 308; apelido de jogo 301; `?utm_*` e `?page` com canonical sem query; mapas de endereço antigo já existem (ver IMPLEMENTATION, ADR-4). **Falta:** www→apex 301 (**BLOQUEADO, dono**); `/games/naruto?line=nrt-dc` cai em `/games/naruto-card-game-2002?line=nrt-dc`, e a linha se perde (P2: resolver num salto). |
| **SEO-012** Robots e privado | PARCIAL | **OK:** robots 200 com `Sitemap:` absoluto; Content-Signal; grupo dos robôs de treino repetindo todas as regras do `*` (travado no `robots.test.mjs`); OAI-SearchBot entra no `*` (liberado); política do GPTBot decidida em 16/11 (não foi mexida); `/admin` com noindex; `/api/collection` 404; nada privado no sitemap. **Decisão do dono:** `/collection`, `/account` etc. respondem 200 com canonical próprio e **sem noindex**, só com `Disallow`. O HTML é casca, sem dado do usuário. Com Disallow o robô não lê um noindex. O risco é aparecer "indexada, mas bloqueada" só com título. |
| **SEO-020** Política central | FALTA | Não existe `getIndexability()`. As regras estão espalhadas: o prerender decide o sitemap, a borda decide 404/noindex e o canonical é montado em cada `pagina-*.js`. A política em vigor está escrita no [INDEXATION_POLICY.md](INDEXATION_POLICY.md). Extrair um módulo único é P1. |
| **SEO-021** Sitemaps | OK | Índice + 67 shards por tipo/jogo/língua. O maior é `sitemap-sets.xml`, com 4.319 URLs (abaixo de 50 mil). As cartas dos pilotos estão em shards próprios (NDC 1.550, GCD 1.477). Sem `lastmod` nos shards de carta (o plano manda omitir quando não se sabe). IndexNow por diferença a cada deploy. Validação no `sitemap.test.mjs`. |
| **SEO-022** Paginação e facetas | OK | Não há paginação de servidor: o set sai inteiro (50 links). `?page` é ignorado com canonical na base. Os filtros (`?q=`, `?set=`, `?rarity=`, `?sort=`, `?pmin=`, `?pmax=`) estão em Disallow. `/vintage?marca=` tem canonical `/vintage`. |
| **SEO-023** Links e breadcrumbs | PARCIAL → corrigido nas linhas | Jogo → set → carta em HTML: os links de set no HTML batem 1:1 com o sitemap (NDC 42, GCD 38, Naruto 2002 22, HxH 10, Pokémon 734); o set traz todas as cartas; a carta traz 7 links de volta. **Corrigido nesta PR:** nas páginas de linha (`naruto-data-carddass`, `one-piece-carddass-hyper-battle`, `naruto-ccg`, `one-piece-card-game-2002`), o JS trocava o h1 e a trilha para o jogo-mãe ("Jogos › Naruto Card Game › Vintage · Data Carddass…"), o que contradizia o h1 da borda e o `BreadcrumbList`. **Falta:** `BreadcrumbList` na página de jogo (P2); relatório de órfãs. |
| **SEO-030** Metadados | PARCIAL | Centralizado por entidade (`metaDoJogo`, `pagina-set.js`, `pagina-carta.js`), com títulos únicos ("Naruto Data Carddass — história, sets e cartas \| Sleevu"; set vintage com o ano; carta com número e jogo) e OG completo. **Errado:** a descrição do set afirma "**Lista completa** das N cartas" sem conferir: em 4 sets dos pilotos o catálogo está abaixo do total impresso (seção 7). P1, ver IMPLEMENTATION. |
| **SEO-031** i18n | PARCIAL | Set: pt-BR + `-en` com hreflang recíproco e `x-default`. Home: `/` + `/en/`. Robô e página de idioma fixo não traduzem (o `theme.js` usa o `lang` do HTML). Jogo e carta: só pt (sem alternates, o que é correto: não há tradução real). Japonês: sem URL `ja` (não criar sem tradução real). |
| **SEO-032** JSON-LD | PARCIAL | Home `WebSite`+`Organization`; `/vintage` `CollectionPage`; jogo vintage `Game`; set `CollectionPage`(+`ItemList`)+`BreadcrumbList`; carta `CreativeWork`+`BreadcrumbList`; escape seguro (`jsonLdSeguro`, testado). **A revisar (P1):** a carta com preço vira `Product`+`Offer`, e o plano pede cautela com isso. O preço é da comunidade e do mercado, não uma oferta do Sleevu. Decisão do dono. Página de jogo sem `BreadcrumbList`. |
| **SEO-040** Landing de jogo | PARCIAL | O "Sobre" com fabricante, período e fontes já existe nos vintage. Os blocos 4–8 do plano (checklist por série com status, glossário de raridade etc.) são editoriais: P1/P2, com revisão humana. |
| **SEO-041** Set e carta | PARCIAL | Dados de carta (código, raridade, idioma, set, jogo, imagem com alt descritivo e dimensões) estão OK. **Falta** separar "catalogadas" de "total impresso" no texto do set (P1). |
| **SEO-042** Franquia/guias | FALTA | Não há hub de franquia. `/vintage?marca=` é filtro, sem URL indexável. Avaliar só com dado suficiente (P2). |
| **SEO-043** Proveniência | PARCIAL | As fontes do "Sobre" existem por jogo, mas não por afirmação. Modelo de fonte por campo: P2. |
| **SEO-050** Imagens | PARCIAL | Carta: `<img>` com alt descritivo ("Naruto Uzumaki NM-001/50 — Narutimate Mission — Ch. 1: …"), `width`/`height` e lazy. O set pt tem **0 `<img>` no HTML cru** (as variantes `-en` têm de 37 a 51). Na NDC, 139 das 1.550 cartas estão sem imagem. |
| **SEO-051** Performance/a11y | BLOQUEADO (campo) | TTFB de 78 a 351 ms (via proxy, de laboratório). Orçamento de peso já existe no CI (`check-size.mjs`). CWV de campo sem acesso. |
| **SEO-060** GEO | PARCIAL → melhor | `llms.txt` existe e cita os dois pilotos. OAI-SearchBot liberado. Esta PR tirou do HTML o texto contraditório que um leitor de IA extrairia. |
| **SEO-061** GSC/Bing/monitoramento | BLOQUEADO | Passos já descritos em docs/SEO.md › "Fora do repositório". IndexNow já roda. |
| **SEO-062** Keyword map | PARCIAL | [KEYWORD_MAP.csv](KEYWORD_MAP.csv) com as consultas do plano ligadas a URLs reais. Métricas **BLOQUEADAS** (sem GSC). |
| **SEO-063** Autoridade externa | NÃO SE APLICA (código) | Trabalho editorial do dono. Ver docs/SEO.md › "O que o código não resolve". |

## 6. Achados fora do plano

1. **Linhas vintage com h1 e trilha trocados pelo JS.** Corrigido nesta PR
   (SEO-023).
2. **Cartão de falha visível com o JS desligado.** Corrigido nesta PR (seção 3).
3. **Duas `<h1>` na página da carta depois do JS** (o h1 da borda continua e a
   tela da carta põe o seu). P2, sem impacto no HTML cru (lá há uma só).
4. **Erro de CORS em toda página**: o `economia.awesomeapi.com.br` (cotação)
   recusa a origem. Só suja o console; P2.
5. **CSP recusa o script inline que a Cloudflare injeta** (desafio de bot) nas
   páginas estáticas, como `/vintage`. Está fora do repositório e é dono/painel.
6. **Cache da borda.** As páginas de jogo, set e carta saem com
   `cache-control: private, no-cache` para o navegador. A borda guarda a
   resposta no cache dela (`guardaNaBorda`). Não é defeito, mas o plano pede
   que o cache por rota e língua fique documentado (OPERATIONS, pendente).

## 7. Baseline e dados dos pilotos

**HTTP (amostra):** as 25 URLs de sitemap responderam 200, com canonical
próprio, uma `<h1>` no HTML e JSON-LD válido. Tamanho do HTML: de 26 a 65 KB
(pt), e 122 KB em `/games/pokemon`.

**Sitemaps:** índice com 67 shards; `sitemap-sets.xml` com 4.319 URLs (42 da
NDC, 38 do GCD); `sitemap-sets-en.xml` com 80 URLs dos pilotos;
`sitemap-games.xml` com 56 URLs.

**Catálogo dos pilotos** (de `data/naruto` e `data/gcd`, cartas não
aposentadas):

| | Naruto Data Carddass | Gundam Carddass |
|---|---|---|
| Cartas / sets | 1.550 / 42 | 1.477 / 38 |
| Sets abaixo do total impresso | 1: *Narutimate Cross — Ch. 4: 100 Million Cards Commemorative* (53/54) | 3: 戦国伝 第3弾「天下統一編」 (20/21), 新戦国伝 第1弾「地上最強編」 (20/21), 機動武闘伝Gガンダム (41/42) |
| Nome japonês (`nameJp`) | 1.547 | 417 |
| Endereço só com número | 0 | 977 (nome só em japonês, sem `nameEn`) |
| Sem imagem | 139 | 0 |

Essas lacunas são de **dado**. O plano proíbe inventá-las. Completá-las exige
fonte (checklist, scan), pelo fluxo do [docs/CATALOGO.md](../CATALOGO.md).

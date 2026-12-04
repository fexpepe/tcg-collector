# Execução do plano de SEO/GEO: status, decisões e como continuar

Este é o arquivo de **continuidade**: qualquer sessão que pegar o plano daqui
em diante começa por ele. O diagnóstico está no [AUDIT.md](AUDIT.md), os
testes no [QA_REPORT.md](QA_REPORT.md) e as regras de indexação em vigor no
[INDEXATION_POLICY.md](INDEXATION_POLICY.md).

O plano em si (*SLEEVU_SEO_GEO_MASTER_PLAN.md*, v1.0, 03/12/2026) foi enviado
na conversa e **não está versionado**. Os IDs abaixo (SEO-0xx, OBS-xx, Txx)
são os dele.

## Status por tarefa

| Tarefa | Status | PR / próximo passo |
|---|---|---|
| F0 · SEO-001 inventário | **feito** (com partes BLOQUEADAS) | AUDIT + URL_INVENTORY na PR #412. GSC, Bing, CWV e conta de teste dependem do dono. |
| F1 · SEO-010 estados falsos no HTML (OBS-01 a 04) | **feito, no ar** | PR #412 (conferida em produção, ver QA_REPORT). Ver "Arquivos mexidos". |
| F1 · SEO-023 h1 e trilha das linhas vintage | **feito, no ar** | PR #412. |
| Inglês como idioma principal (ADR-6), passo 1: tradução completa no cliente | **feito** | PR #413. Ver [docs/IDIOMAS.md](../IDIOMAS.md). |
| ADR-6, passo 2: piloto NDC + GCD em inglês na raiz, 301 dos `-en`, "Lista completa" | **feito, no ar** | PR #415 (squash `aad8e8d`), conferido em produção em 2026-12-03 (QA_REPORT). Ver "Passo 2, o que foi feito" no ADR-6. Agora: **1 a 2 semanas de GSC** antes do passo 3 (ver "Próximo passo recomendado"). |
| ADR-6, passo 3: o resto do `/games` | pendente | Em lotes, depois do piloto. |
| ADR-6, passo 4: páginas fixas, `/en/` → `/`, robots, `llms.txt`, sitemap, docs/SEO.md | pendente | Os 47 HTML em inglês, com o `check.mjs` comparando com o en. A versão legal de Termos/Privacidade é **decisão do dono** nesse passo. |
| F1 · SEO-010 teste do 503 | **em parte** | A falha da decoração já tem teste: 503 com `Retry-After` (`tests/raiz-en.test.mjs`). Falta a falha de leitura do **chunk**: o `jsonDoSite` devolve `null`, o set sai **200** com "0 cartas catalogadas" e fica um dia no cache da borda; a carta sai 404. Proposta: chunk que não veio (`null`, diferente de lista vazia) vira 503 sem cache. |
| F1 · SEO-011 www → apex | **BLOQUEADO** (dono) | Regra no painel da Cloudflare (docs/SEO.md › "Fora do repositório", item 3). |
| F1 · SEO-011 `?line=` em um salto | pendente (P2) | `/games/naruto?line=nrt-dc` hoje vai para `/games/naruto-card-game-2002?line=nrt-dc`. Resolver a linha pelo `LINHAS_VIRARAM_JOGO` antes do apelido. |
| F1 · SEO-012 telas pessoais | **BLOQUEADO** (decisão do dono) | Disallow ou noindex: ver INDEXATION_POLICY › "Decisões pendentes". |
| F2 · SEO-020 elegibilidade central | pendente (P1) | Extrair um módulo (ex.: `functions/_lib/indexavel.js`) que o prerender e a borda usem, partindo da tabela do INDEXATION_POLICY, sem mudar o resultado de hoje. |
| F2 · SEO-023 `BreadcrumbList` na página de jogo | pendente (P2) | `metaDoJogo` / `telaDoJogo`. |
| F3 · SEO-030/041 "Lista completa" | **feito, no ar** (PR #415) | `listaCompleta` em `functions/_lib/pagina-set.js`, usada na borda, no prerender e na prévia do `/detail`. Muda a descrição de 809 páginas `-en` e das telas pt dos mesmos sets (QA_REPORT). |
| F3 · SEO-032 `Product`/`Offer` | **BLOQUEADO** (decisão do dono) | INDEXATION_POLICY, decisões pendentes, item 2. |
| F4 · SEO-040/042/043 | pendente (P1/P2) | Editorial, com revisão humana. Nada de texto gerado para encher página. |
| F5 · SEO-050 `<img>` no set | **avaliado: não fazer** (2026-12-04, decisão técnica, reversível) | Medido no catálogo do repositório (1.274 sets de Magic e Yu-Gi-Oh!): uma `<img>` por carta no índice da tela do set multiplica o índice por ~2,7 no HTML cru (p90: 35 → 99 KB; o "The List", 5.659 cartas: 677 KB → 1,8 MB) e por 2 a 3 comprimido (p90 em brotli: 5,4 → 14,4 KB). Esse HTML vai pra todo visitante, não só pro robô. O ganho é pequeno: a imagem de cada carta já está no HTML cru da página dela (a página certa pra busca de imagens, com `alt`, `width` e `height`), e o Googlebot, que roda JS, já vê as imagens do set (no ensaio da borda, o `attack-of-the-vine` do Lorcana: 0 `<img>` no HTML cru, 120 com `src` e `alt` depois do JS). A diferença com o `-en`, que tinha a grade estática, some no passo 3 (as `-en` viram 301). Rever se o GSC mostrar imagem de carta indo pra outra página que não a da carta. |
| F5/F6 · SEO-051/061/062 métricas | **BLOQUEADO** | Sem GSC, Bing ou CrUX. O KEYWORD_MAP já tem as URLs-alvo. |
| Dados dos pilotos | pendente (dado) | 4 sets abaixo do total impresso; 977 cartas do GCD sem nome legível; 139 cartas da NDC sem imagem (AUDIT, seção 7). Só com fonte, pelo docs/CATALOGO.md. |

## Arquivos mexidos na PR #412 e por quê

**Estados falsos no HTML (OBS-01 a 04):**

- **45 páginas `*.html`.**
  - O cartão `.falha-boot` ficou sem texto (o `<p>` e os dois links vazios,
    com `data-i18n` mantido).
  - Os avisos de vazio também ficaram sem texto: `sets`, `detail`, `vintage`
    (2), `explore`, `cards`, `artists`, `pokedex` e `trainers`.
- **`detail.html`**: os contadores nascem "—".
- **`styles.css`**:
  - o texto do cartão em `:empty::before`, nas três línguas;
  - o `@media (scripting: none)`;
  - remoção da regra morta `.line-tag`.
- **`functions/_lib/home-en.js`**: o `traduzHomeEn` não preenche elemento que
  já está vazio no `index.html` (senão a `/en/` voltaria a ter o texto do
  cartão).
- **Testes**:
  - `tests/html-inicial.test.mjs` (novo) trava tudo isso;
  - `tests/home-en.test.mjs` foi ajustado.

**Linhas vintage (SEO-023):**

- **`src/shared.js`**: o rótulo de cada linha no `GAME_LINES` passou a ser o
  nome dela no registro (`JOGOS_URL`), e os `titleKey` saíram.
  `initPageGameTitle` usa o rótulo na trilha.
- **`src/app.js`**: o `applyLineTitle` não troca mais o h1. Só põe a trilha
  "Jogos › <linha>" e o link de volta ao jogo-mãe.
- **`src/detail.js`**: o `trilhaDoSet` usa o nome da linha.
- **`src/i18n.js`**: saíram as chaves mortas `sets.category.{vintage, op2002,
  dcnr, nrtccg, nrtscg}` e `hub.vintageTagShort`, nas três línguas.
- **Testes**:
  - `tests/games-url.test.mjs` ganhou dois testes (o rótulo é igual ao
    registro; o h1 e a trilha não voltam ao título antigo);
  - `tests/seo-vintage.test.mjs` foi ajustado (só a série troca o título).

**Documentação:**

- `docs/seo/*` (esta pasta).
- Link na `docs/SEO.md`.

## Decisões (ADR curtas)

**ADR-1 · Nada de framework nem SSR novo.** A borda (HTMLRewriter) e o
prerender já entregam h1, meta, canonical, JSON-LD e os links reais no HTML.
O defeito era texto de outros estados no HTML, não falta de renderização.

**ADR-2 · O texto do cartão de falha mora no CSS, não no HTML.**

- O plano diz "não basta esconder o aviso por CSS". Esconder deixaria o texto
  no HTML, e é isso que o extrator lê.
- Tirar o cartão quebraria a saída de emergência de quem tem o JS falhando.
- O meio-termo: o elemento fica, vazio, e o texto vem do `content` do CSS,
  que aparece para quem vê o cartão e não existe para quem lê o HTML.
- O cartão precisa funcionar **sem JS**, então não dava para pôr o texto pelo
  JS.
- O teste garante que o texto do CSS é igual ao do `src/i18n.js` nas três
  línguas.

**ADR-3 · Linha que virou jogo é jogo: o JS não reescreve o h1.**

- A borda serve "Naruto Data Carddass Sets" e o `BreadcrumbList` diz
  "Jogos › Naruto Data Carddass".
- O JS trocava os dois pelo título antigo da linha, do tempo em que a linha
  era um filtro (`?line=`) dentro do jogo-mãe.
- Agora o rótulo vem do mesmo registro da borda (o teste confere a igualdade),
  e o link "← <jogo-mãe>" continua.

**ADR-4 · Sem `REDIRECT_MAP.csv` nesta PR.** Nenhuma URL mudou. Os mapas de
endereço antigo que já existem e funcionam são:

- `_redirects`;
- `data/cartas-movidas.json`;
- `data/sets-renomeados*.json`;
- `LINHAS_VIRARAM_JOGO` / `LINHAS_APELIDO` (`functions/_lib/jogos.js`);
- `cartaParecida` (`functions/_lib/slug-carta.js`).

Um CSV paralelo divergiria deles. Se um dia for preciso um relatório, ele
deve ser gerado a partir dessas fontes.

**ADR-5 · Documentação em `docs/seo/`.**

- Segue o pedido do plano.
- O `docs/SEO.md` continua o registro histórico e aponta para cá.
- O `OPERATIONS.md` não foi criado: o deploy, o IndexNow e o "Fora do
  repositório" já estão no docs/SEO.md e no README. Criar o arquivo quando
  houver monitoramento novo para descrever.
- `scripts/seo/` também não foi criado: os validadores já são testes
  (`tests/sitemap`, `robots`, `json-ld`, `html-inicial`…). A amostra de
  produção foi feita com scripts de sessão, não versionados, porque batem em
  produção.

**ADR-6 · Inglês como único idioma indexado; português e espanhol viram
idiomas de interface (decisão do Fernando, 2026-12-03).**

- **Por quê.** O público principal passa a ser o internacional. O GSC mostra o
  Brasil em primeiro, mas com tão pouca gente que a ordem não pesa, e a maior
  parte do tráfego já vem de fora.
- **O que muda no fim.**
  - As URLs da raiz servem o HTML em inglês, e só ele é indexado.
  - O português passa a ser tradução de interface, como o espanhol, sem URL
    própria.
  - As variantes `-en` dos sets saem com 301 para a raiz.
  - A `/en/` vira 301 para `/`.
- **O que não muda.** O blog segue com uma URL por idioma e o pt-BR indexado,
  por ser a única parte com texto longo que não é interface.
- **Condição (o "ajuste 3" do pedido).** A tradução tem de ser completa,
  interface **e** conteúdo, em pt, es e qualquer idioma futuro. Texto que
  faltar cai no inglês, nunca no português.
- **Alternativas descartadas.**
  - Prefixo `/pt/` com URLs próprias: dobraria páginas sem público que pague
    por elas.
  - Manter o pt como padrão: contraria o público.
- **Ordem, uma PR por passo.**
  1. Tradução completa no cliente, sem mudança de SEO.
  2. Piloto (NDC e GCD) e 1 a 2 semanas de GSC.
  3. O resto do `/games`, em lotes.
  4. As páginas fixas.
- **Passo 1, o que foi feito.** O levantamento mostrou que as telas do app
  (jogo, set, carta) **já** traduziam o conteúdo no cliente: o "Sobre" dos 27
  jogos (514 campos) em pt/en/es, o título da tela, o texto de abertura da
  carta. Faltavam três coisas:
  - as páginas estáticas `/games`, `/artist/*` e `/deck/*`, em português pra
    todo mundo. Agora são traduzidas pelo `src/estatica-textos.js`;
  - as Novidades, que em espanhol caíam no português. As 69 notas ganharam o
    espanhol;
  - a ordem de fallback, que caía no português. Agora cai no inglês.

  O robô segue lendo o HTML em pt: o texto que ele lê nas 899 páginas
  estáticas foi comparado com o de antes. A única diferença é a concordância
  de "1 set · 1 carta" num jogo da `/games`. Detalhes no
  [docs/IDIOMAS.md](../IDIOMAS.md) e no QA_REPORT.

- **Passo 2, o que foi feito (piloto).** Os jogos de `JOGOS_RAIZ_EN`
  (`functions/_lib/jogos.js`: `naruto-data-carddass` e `gundam-carddass`)
  servem a tela do jogo, do set e da carta **em inglês na raiz**, escrita pela
  borda. O mapa completo está no [docs/IDIOMAS.md](../IDIOMAS.md), "O piloto".
  Em resumo:
  - `<html lang="en">`, título, descrição, og/twitter, "Sobre", JSON-LD,
    índices, ficha, texto da carta e trilha em inglês. Os títulos pt e es vão
    em `data-titulo-pt`/`-es`, e o texto da carta em pt e es em `<template>`;
  - o texto de interface das cascas (`sets.html`, `detail.html`) também,
    trocado na borda por uma tabela **gerada** do `src/i18n.js`
    (`scripts/gen-casca-en.mjs`, mesmo desenho da home em inglês);
  - `/games/<jogo>/<set>-en` → 301 pra raiz, com a query; set renomeado vai
    direto pro nome de hoje sem o `-en`; o `/set/<slug>-en` antigo também, num
    301 só;
  - o set do piloto sem hreflang (a raiz é a única URL), o prerender sem a
    `-en` deles e o `sitemap-sets-en.xml` sem elas;
  - o theme.js passa a comparar o idioma de quem lê com o `<html lang>` que a
    página trouxe: quem lê em português uma tela do piloto espera o pacote pt
    em vez de ver o inglês piscar.

  **"Lista completa" (SEO-041), junto.** `listaCompleta(n, total)`: o
  catálogo tem, uma carta por número, pelo menos o total impresso
  (`setTotal`). É a mesma régua do selo de set 100% (`src/badges.js`:
  `total > 0 && have >= total`). Sem total impresso, a página não afirma
  completude nem "N cartas oficiais". Vale pro catálogo inteiro (borda,
  prerender e a prévia do `/detail`), não só pro piloto: das 2.967 páginas
  `-en` que seguem no ar, 809 mudaram de descrição (664 sets incompletos, 124
  sem total impresso, 21 de uma carta só). As 80 `-en` do piloto (42 da NDC,
  38 do GCD) deixaram de ser geradas. Nada inventado: o número dito é o de cartas
  na página.

  O que **não** mudou: os outros jogos (pt na raiz, `-en` estática), o app
  (a ponte já tira o `-en` do endereço) e o blog.

## Próximo passo recomendado: observar o GSC do piloto

1. **Conferir em produção:** *feito em 2026-12-03, build `e950d694`, tudo como
   esperado (QA_REPORT, "Depois do deploy").* O roteiro, pra repetir:
   - `curl -sI https://sleevu.app/games/naruto-data-carddass/<set>-en` → 301
     pra raiz, sem o `-en`;
   - `curl -s https://sleevu.app/games/gundam-carddass | grep -o '<html[^>]*>'`
     → `lang="en"`; o `<title>` em inglês com `data-titulo-pt`;
   - `https://sleevu.app/sitemap-sets-en.xml` sem `naruto-data-carddass` nem
     `gundam-carddass`;
   - uma carta da NDC: "About this card", "Card details", sem "Sobre esta
     carta" fora de `<template>`;
   - controle: `pokemon-carddass/<set>-en` segue 200.
2. **1 a 2 semanas de GSC**, comparando a olho (não há print de antes):
   - páginas da NDC e do GCD em "Indexada" e em "Página com redirecionamento"
     (os `-en`, esperado);
   - impressões e cliques dessas páginas, e os países;
   - nenhuma alta de "Cópia, o Google escolheu outra canônica" nelas;
   - Core Web Vitals sem piora (a borda faz mais trocas no HTMLRewriter).
3. Se estiver bom, **passo 3**: os outros jogos, em lotes, só acrescentando
   em `JOGOS_RAIZ_EN`. Medir antes, por lote, quantos `-en` viram 301.

## Prompt para continuar numa sessão nova

> Leia `docs/seo/IMPLEMENTATION.md`, `docs/seo/AUDIT.md`, `docs/IDIOMAS.md` e
> o `CLAUDE.md`. Continue o plano de SEO/GEO a partir da tabela "Status por
> tarefa", pegando o primeiro item pendente que não está BLOQUEADO (hoje: o
> piloto do passo 2 do ADR-6 está no ar desde 2026-12-03 e o passo 3 espera
> 1 a 2 semanas de GSC; o 503 do chunk que falha, SEO-010, pode ir antes).
> Antes de cada mudança, confira no
> código e em produção se ela já existe. Nada de inventar dado de carta ou de
> set. Rode os checks do CLAUDE.md, atualize a tabela de status e o
> `QA_REPORT.md`, e abra uma PR por item.

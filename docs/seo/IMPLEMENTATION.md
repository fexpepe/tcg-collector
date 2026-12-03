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
| Inglês como idioma principal (ADR-6), passo 1: tradução completa no cliente | **feito** | PR "Idiomas, passo 1". Ver [docs/IDIOMAS.md](../IDIOMAS.md). |
| ADR-6, passo 2: piloto NDC + GCD em inglês na raiz, 301 dos `-en`, "Lista completa" | pendente (**próximo**) | Ver "Próximo passo recomendado". Depois, 1 a 2 semanas de GSC antes do passo 3. |
| ADR-6, passo 3: o resto do `/games` | pendente | Em lotes, depois do piloto. |
| ADR-6, passo 4: páginas fixas, `/en/` → `/`, robots, `llms.txt`, sitemap, docs/SEO.md | pendente | Os 47 HTML em inglês, com o `check.mjs` comparando com o en. A versão legal de Termos/Privacidade é **decisão do dono** nesse passo. |
| F1 · SEO-010 teste do 503 | pendente (P0) | Teste unitário da `provisoria` (`functions/games/[[path]].js`) simulando a falha de leitura do chunk. |
| F1 · SEO-011 www → apex | **BLOQUEADO** (dono) | Regra no painel da Cloudflare (docs/SEO.md › "Fora do repositório", item 3). |
| F1 · SEO-011 `?line=` em um salto | pendente (P2) | `/games/naruto?line=nrt-dc` hoje vai para `/games/naruto-card-game-2002?line=nrt-dc`. Resolver a linha pelo `LINHAS_VIRARAM_JOGO` antes do apelido. |
| F1 · SEO-012 telas pessoais | **BLOQUEADO** (decisão do dono) | Disallow ou noindex: ver INDEXATION_POLICY › "Decisões pendentes". |
| F2 · SEO-020 elegibilidade central | pendente (P1) | Extrair um módulo (ex.: `functions/_lib/indexavel.js`) que o prerender e a borda usem, partindo da tabela do INDEXATION_POLICY, sem mudar o resultado de hoje. |
| F2 · SEO-023 `BreadcrumbList` na página de jogo | pendente (P2) | `metaDoJogo` / `telaDoJogo`. |
| F3 · SEO-030/041 "Lista completa" | pendente (**P1**) | Entra no passo 2 do ADR-6 (a descrição do set é reescrita ali de qualquer jeito). Ver "Próximo passo recomendado". |
| F3 · SEO-032 `Product`/`Offer` | **BLOQUEADO** (decisão do dono) | INDEXATION_POLICY, decisões pendentes, item 2. |
| F4 · SEO-040/042/043 | pendente (P1/P2) | Editorial, com revisão humana. Nada de texto gerado para encher página. |
| F5 · SEO-050 `<img>` no set pt | pendente (P2) | O set pt sai sem `<img>` no HTML; o `-en` tem. Avaliar o custo no tamanho do HTML da borda. |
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

## Próximo passo recomendado: passo 2 do ADR-6 (piloto), com o "Lista completa"

O piloto é a NDC e o GCD servidos em inglês na raiz:

- o HTML do set e da carta em inglês na borda;
- `<html lang="en">`;
- canonical na raiz;
- 301 do `-en` deles para a raiz;
- o sitemap sem os `-en` deles.

A descrição do set é reescrita aí, então o "Lista completa", abaixo, entra
junto. Antes de mexer, conferir o hreflang dos dois jogos e combinar com o
Fernando a janela de observação no GSC.

### "Lista completa das N cartas" (SEO-041)

A descrição do set (`functions/_lib/pagina-set.js`, `SET_L10N.pt.desc` e
`.en.desc`, e `functions/detail.js:84`) afirma completude sem conferir. Nos
pilotos, quatro sets estão abaixo do total impresso:

- NDC: Narutimate Cross Ch. 4, 53/54;
- GCD: dois sets com 20/21 e um com 41/42.

Proposta, a ser validada com o Fernando antes de mexer:

1. "Lista completa" só quando as cartas catalogadas (sem variante e sem
   aposentada) alcançam o `setTotal` impresso.
2. Abaixo disso, dizer "As N cartas catalogadas do set X…".
3. Sem `setTotal`, também usar "catalogadas".
4. A régua deve ser a mesma do selo de set completo, se já existir uma.
   Procurar antes de escrever outra.
5. Teste com os quatro sets reais.
6. Isso muda a descrição de **todo** o catálogo, não só dos pilotos: medir
   quantos sets mudam antes de subir (plano: piloto, depois expansão).

## Prompt para continuar numa sessão nova

> Leia `docs/seo/IMPLEMENTATION.md`, `docs/seo/AUDIT.md`, `docs/IDIOMAS.md` e
> o `CLAUDE.md`. Continue o plano de SEO/GEO a partir da tabela "Status por
> tarefa", pegando o primeiro item pendente que não está BLOQUEADO (hoje: o
> passo 2 do ADR-6, o piloto em inglês da NDC e do GCD, com o "Lista completa"
> do SEO-041; o teste do 503 pode ir junto ou antes). Antes de cada mudança, confira no
> código e em produção se ela já existe. Nada de inventar dado de carta ou de
> set. Rode os checks do CLAUDE.md, atualize a tabela de status e o
> `QA_REPORT.md`, e abra uma PR por item.

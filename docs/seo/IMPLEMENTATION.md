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
| F0 · SEO-001 inventário | **feito** (com partes BLOQUEADAS) | AUDIT + URL_INVENTORY nesta PR. GSC, Bing, CWV e conta de teste dependem do dono. |
| F1 · SEO-010 estados falsos no HTML (OBS-01 a 04) | **feito** | Nesta PR. Ver "Arquivos mexidos". |
| F1 · SEO-023 h1 e trilha das linhas vintage | **feito** | Nesta PR. |
| F1 · SEO-010 teste do 503 | pendente (P0) | Teste unitário da `provisoria` (`functions/games/[[path]].js`) simulando a falha de leitura do chunk. |
| F1 · SEO-011 www → apex | **BLOQUEADO** (dono) | Regra no painel da Cloudflare (docs/SEO.md › "Fora do repositório", item 3). |
| F1 · SEO-011 `?line=` em um salto | pendente (P2) | `/games/naruto?line=nrt-dc` hoje vai para `/games/naruto-card-game-2002?line=nrt-dc`. Resolver a linha pelo `LINHAS_VIRARAM_JOGO` antes do apelido. |
| F1 · SEO-012 telas pessoais | **BLOQUEADO** (decisão do dono) | Disallow ou noindex: ver INDEXATION_POLICY › "Decisões pendentes". |
| F2 · SEO-020 elegibilidade central | pendente (P1) | Extrair um módulo (ex.: `functions/_lib/indexavel.js`) que o prerender e a borda usem, partindo da tabela do INDEXATION_POLICY, sem mudar o resultado de hoje. |
| F2 · SEO-023 `BreadcrumbList` na página de jogo | pendente (P2) | `metaDoJogo` / `telaDoJogo`. |
| F3 · SEO-030/041 "Lista completa" | pendente (**P1**, próximo) | Ver "Próximo passo recomendado". |
| F3 · SEO-032 `Product`/`Offer` | **BLOQUEADO** (decisão do dono) | INDEXATION_POLICY, decisões pendentes, item 2. |
| F4 · SEO-040/042/043 | pendente (P1/P2) | Editorial, com revisão humana. Nada de texto gerado para encher página. |
| F5 · SEO-050 `<img>` no set pt | pendente (P2) | O set pt sai sem `<img>` no HTML; o `-en` tem. Avaliar o custo no tamanho do HTML da borda. |
| F5/F6 · SEO-051/061/062 métricas | **BLOQUEADO** | Sem GSC, Bing ou CrUX. O KEYWORD_MAP já tem as URLs-alvo. |
| Dados dos pilotos | pendente (dado) | 4 sets abaixo do total impresso; 977 cartas do GCD sem nome legível; 139 cartas da NDC sem imagem (AUDIT, seção 7). Só com fonte, pelo docs/CATALOGO.md. |

## Arquivos mexidos nesta PR e por quê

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

## Próximo passo recomendado (P1): "Lista completa das N cartas"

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

> Leia `docs/seo/IMPLEMENTATION.md`, `docs/seo/AUDIT.md` e o `CLAUDE.md`.
> Continue o plano de SEO/GEO a partir da tabela "Status por tarefa", pegando o
> primeiro item pendente que não está BLOQUEADO (hoje: o teste do 503, e
> depois o "Lista completa" do SEO-041). Antes de cada mudança, confira no
> código e em produção se ela já existe. Nada de inventar dado de carta ou de
> set. Rode os checks do CLAUDE.md, atualize a tabela de status e o
> `QA_REPORT.md`, e abra uma PR por item.

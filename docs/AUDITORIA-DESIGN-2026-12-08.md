# Auditoria de design — 2026-12-08

Feita com o detector da skill impeccable (`impeccable detect`, PR #435) em cima
da `main` 251e78c8, já com as correções da #436. Este arquivo só lista
problemas. Os quatro P1 foram corrigidos na mesma data, na branch
`claude/contraste-tinta-jogos-p1` (ver "Ordem sugerida").

## O que foi varrido

- **Código:** as 47 páginas `.html`, o `styles.css` e o `src/`, sem abrir o
  navegador.
- **Telas do ar (sleevu.app):**
  - 37 páginas públicas: home, hub, vintage, explorar, busca, cartas,
    pokédex, artistas, decks, ferramentas, institucionais, três páginas de
    jogo, três de set e três de carta. Cada uma em 1280×800 e 390×844, nos
    temas claro e escuro.
  - 9 páginas pessoais: coleção, painel, desejos, portfólio, fichários,
    badges, listas, meus decks e configurações. Abertas com uma coleção
    fictícia no navegador, sem login, nos dois temas e nos dois tamanhos.
- **Cor de cada jogo como texto:** calculada direto dos tokens do
  `styles.css`, para os 35 jogos nos dois temas.

**Ficou de fora:**
- o perfil público e a conta logada de verdade;
- modais e menus abertos;
- navegação por teclado e leitor de tela;
- desempenho;
- o app nativo.

## Nota

| # | Dimensão | Nota | Principal achado |
|---|---|---|---|
| 1 | Acessibilidade | 2/4 | Cor do jogo e verde/vermelho de preço abaixo de 4,5:1, sobretudo no tema claro |
| 2 | Desempenho | — | Não medido nesta rodada |
| 3 | Temas | 2/4 | Cor de preço, ouro e perigo fixas no CSS, sem par para o tema claro |
| 4 | Celular | 3/4 | Rótulos de 9,5–10px na barra de abas; um botão de 30px |
| 5 | Coerência do sistema | 3/4 | O sistema é coerente; os desvios são pontuais. Os ~1.160 achados `design-system-*` vêm dos 77 tamanhos de fonte |

**10/16 nas dimensões medidas.**

O sistema visual se sustenta: retos e arredondados seguem a regra da Coleção,
o design é plano e cada jogo tem sua cor. O problema que se repete é de
contraste, e quase todo no tema claro.

## P1 — falha de WCAG AA em interface central

### 1. A cor do jogo usada como texto reprova em 37 das 70 combinações de jogo e tema (corrigido)

- **Onde:** `styles.css:124`. Fora do Pokémon, `--accent-ink` é o próprio
  `--accent`, e há **125** regras com `color: var(--accent)` contra 38 que
  usam a tinta.
- **Impacto:** no tema claro, 16 jogos reprovam até sobre o fundo da página.
  Os piores:
  - **One Piece:** `#d9a400`, entre 1,6 e 2,3:1. No ar, o botão "Entrar" do
    cabeçalho dá **2,0:1** em `/games/one-piece-card-game`.
  - **Riftbound:** 2,6–3,8:1, e o "Entrar" dá 3,2:1.
  - Também abaixo de 4,5: Naruto CG, Duel Masters, HxH, LotR, WoW, Gundam,
    Ikorr, Union Arena, hololive, Grand Archive, Vanguard, Palworld, YGO e
    FaB.
- **No escuro:** quase tudo passa sobre o fundo e cai só no botão secundário
  (texto sobre o `accent-soft`). Ficam entre 3,7 e 4,4: Shadowverse,
  Vanguard, Hero Rush, Lorcana, Seiya, HP, YGO, Palworld, Gundam, Digimon,
  Magic, FaB, Naruto CG, WoW e CdM.
- **Recomendação:** dar a cada jogo um `--accent-ink` próprio por tema (como o
  Pokémon ganhou na #436) e trocar o `color: var(--accent)` de texto pela
  tinta.
- **Regra:** a cor do jogo (`--accent` como fundo) não muda; muda só o tom do
  texto.
- **Ferramenta:** `node scripts/tinta-do-jogo.mjs` refaz a tabela a partir
  do CSS e sugere a tinta de um jogo novo.

### 2. O botão secundário usa `--accent` em vez da tinta, em todas as telas (corrigido)

- **Onde:** `styles.css:991-995` (`.secondary { color: var(--accent) }`).
- **Impacto:** reprova até no Pokémon, que já tem tinta.
  - "Entrar" do cabeçalho: 3,7:1 no escuro e 3,9:1 no claro.
  - "Carregar mais": 3,5:1 no escuro e 3,1:1 no claro.
  - A conta "3,52 → 4,71" registrada na #436 valia para a tinta, que esse
    botão não usa.
- **Recomendação:** `color: var(--accent-ink)`. Depende do item 1 para os
  outros jogos.

### 3. O selo do alternador de visualização tem texto branco sobre a cor do jogo (corrigido)

- **Onde:** `styles.css:2206-2212` (`.view-toggle-badge { background:
  var(--accent); color: #fff; font-size: 9px }`).
- **Impacto:** com "todos os jogos" a cor neutra é `#e3e7ee`, e dá branco
  sobre quase-branco: **1,2:1**, ilegível, na Coleção e no Explorar. No Magic
  dá 2,5:1. A fonte é de 9px.
- **Recomendação:** `color: var(--on-accent)` e fonte de 10–11px.

### 4. Cores de sentido fixas no CSS, sem par para o tema claro (corrigido)

| Componente | Linha | Pior caso |
|---|---|---|
| Queda de preço na lista de desejos (`.wish-drop-pct`) | `styles.css:9855` | `#2ecc71` sobre branco: 2,1:1 |
| Variante Reverse (`.variant-reverse`) | `styles.css:7915` | `#f0b84b` sobre branco: 1,8:1 na página da carta. O `.cap-tipo` ganhou par no claro (7761); este não |
| Prêmio da graduada (`.gp-premium`, `var(--gold)`) | `styles.css:6402` | `#b07d10` sobre o fundo: 2,8:1 |
| Variação do set (`.set-trend.is-up/.is-down`) | `styles.css:15357-15359` | 3,5:1 no claro; 3,4:1 no escuro |
| Variação de preço (`.price-delta.is-down`) | `styles.css:10117-10119` | 3,1:1 no claro; 3,9:1 no escuro |
| Zona de perigo (`.settings-danger h2`) | `styles.css:13114` | `#d8443c`: 3,3:1 no claro; 4,3:1 no escuro |
| Painel: valores de alta e baixa (`small`) | Painel | 3,6–4,2:1 nos dois temas |
| Valor negativo (`.sensitive-value`) | Painel e Portfólio | `#e8553c`: 4,4:1 no escuro |

- **Recomendação:** tokens `--up`, `--down` e `--danger` com valor por tema,
  ao lado do `--money` e do `--gold`, que já têm. Também acertar o `--gold` do
  claro para texto.

## P2 — incomoda e tem como contornar, ou é AA em tela secundária

5. **Títulos pulando o h2** (corrigido). h1 seguido de h3 em quatro lugares:
   - lista de sets do jogo: "Pokémon Sets" → nome do set;
   - página da carta: o "Histórico", em `src/grafico-preco.js:129`;
   - Coleção: o "Visão geral", em `src/detail.js:1965-1969` e
     `collection.html:183`;
   - Desejos.

   Leitor de tela navega por nível. Basta trocar a tag e manter a classe.
6. **Texto de 9 a 10,5px em 10 componentes** (corrigido; o piso do detector é
   11px):

   | Componente | Linha | Tamanho |
   |---|---|---|
   | Data do set no cartão (`.set-release`) | `styles.css:3184` | 10px, ~500 ocorrências |
   | Quantidade no cartão de carta (`.tile-qty`) | `styles.css:10705` | 10px |
   | Rótulos da barra de abas no celular (`.mtab`) | `styles.css:8864` | 9,5–10px, em todas as telas |
   | Pokédex (`.pdx-num`, `.pdx-cartas`) | `styles.css:2479` | 10,5px |
   | Selo de anos do vintage (`.game-badge.vintage`) | `styles.css:5000` | 10,5px, 54 na `/vintage` |
   | "Da Sleevu" (`.vtr-rotulo`) | `styles.css:5707` | 10,5px |
   | Lore (`.lore-mito`) | `styles.css:16275` | 10px |
   | Anos na parede de logos da home (`.lp-logo-ano`) | `styles.css:13542` | 10px |
   | Chips de badges (`.bdg-chip`) | `styles.css:16163` | 9–10px |
   | Tipo do fichário (`.binder-card-type`) | — | 10,56px |

7. **Chips da tela de Badges:** contraste de 2,5–4,4:1, com o teal da
   temporada (`#14b8a6`) dando 2,5:1 sobre branco (`styles.css:9705-9713`).
   O detector ainda acusa "paleta roxa de IA" ali.
8. **Faixa de backup:** o "Depois" fica em 4,3:1 sobre a faixa âmbar e tem
   30px de altura, abaixo dos 44px do celular (`styles.css:10111`). Aparece
   em toda tela de quem tem coleção.
9. **Configurações:**
   - o botão de copiar o link do perfil usa o glifo "⧉" em vez de SVG
     (`settings.html:93`), contra a regra de ícones do `CLAUDE.md`;
   - o "Excluir conta" tem só 2,8px de respiro vertical.
10. **Título sépia das portas do Hub** (`.hub-porta-titulo`, `--sepia: #806336`
    no claro, `styles.css:5247`): 3,9:1. Tem 15px em negrito, que ainda não
    conta como texto grande.

## P3 — acabamento

11. **Linhas de ~100 caracteres no desktop** (corrigido) em Sobre, Ajuda, Termos,
    Privacidade e Novidades. Ler é mais confortável abaixo de 75–80;
    `max-width: 70ch` no texto corrido resolve.
12. **Seta "←" como texto nos links de voltar** (corrigido; `.serie-back`,
    `detail-back-link`, login), em 11 páginas. A regra pede SVG.
13. **Painel de valores do set** (corrigido; `#detailValues > article`): um cartão dentro
    de outro, com dupla moldura.

## Falsos positivos (conferidos, não são erro)

- **`design-system-*`, ~1.160 achados:** vêm dos 77 tamanhos de fonte do CSS.
  Só desaparecem com uma escala de tipo; é por isso que o hook segue
  desligado. A parte de tamanho de fonte zerou com a escala (item 3 da ordem
  abaixo); ficam os de cor e de raio.
- **`buried-raster`, 295:** é a imagem com carregamento atrasado, que aparece
  em fade ao carregar.
- **`text-overflow` no `.cap-extras`:** o corte é de propósito, com o contador
  "+N" (`styles.css:7773`).
- **`ai-color-palette` e `repeating-stripes-gradient` em todas as páginas:**
  - o roxo é a cor de jogo (Lorcana, YGO), mesma IP = mesma cor;
  - as listras são o hachurado âmbar de "completa com o outro idioma", que
    está no DESIGN.md.
- **`em-dash-overuse` e `straggler`:** é pontuação normal em português.
- **`text-occlusion` do "9:41" da home:** está no celular desenhado da
  ilustração, que é `aria-hidden`.

## Ordem sugerida

1. **[P1] Feito em 2026-12-08** (branch `claude/contraste-tinta-jogos-p1`):
   - tinta por jogo e tema em todos os 70 blocos;
   - 124 das 125 regras de texto passaram para a tinta, e o foco do teclado
     também (a que ficou é o selo sobre o `--on-accent`);
   - `.secondary` na tinta, com o hover na borda;
   - selo com `--on-accent` e fonte de 11px;
   - tokens `--up`, `--down`, `--danger` e `--gold-ink`;
   - o `tests/contraste-tinta.test.mjs` segura a regressão.
2. **[P2] Acertos pequenos feitos em 2026-12-08** (branch
   `claude/acertos-p2-auditoria`), os itens 7 a 10 e três sobras:
   - chips das medalhas com cores de raridade por tema (`--tier-*`) e sem a
     opacidade de .72 no cartão travado: tudo 5,5:1 ou mais;
   - "Depois" no `--muted` (7,5 no escuro, 5,2 no claro) e área de toque de
     44px nos três botões da faixa, sem a faixa crescer;
   - copiar o link com SVG nas Configurações e no Perfil, e "Excluir conta"
     numa linha só (descendo pra baixo do texto no celular);
   - sépia da porta do Hub no claro em `#6b5229` (5,1:1);
   - sobras do P1 no Painel: valor do azulejo do mapa (4,3 → 4,7) e passo
     feito do checklist (3,7 → 6,9 no claro), os dois sem `opacity`;
   - "Sign in" do cabeçalho quebrava em duas linhas em 1024 e 1280 no inglês.
3. **[P2] Títulos e escala de tipo feitos em 2026-12-08** (branch
   `claude/escala-tipo-titulos`), os itens 5 e 6:
   - nenhuma tela pula nível de título. O h3 que vinha logo depois do h1
     virou h2 (Visão geral, Histórico, seções da tela da carta, cartões do
     resumo do set). Lista de sets, Coleção, Desejos e o set ganharam um h2
     escondido antes da grade;
   - Coleção e Portfólio no celular passaram a ter h1 (escondido, para o
     leitor de tela); antes o cabeçalho inteiro saía com `display:none`;
   - na tela da carta (página) o nome é h1 e as seções h2. Na camada por
     cima de outra tela, o nome segue h2 e as seções h3;
   - régua de 13 degraus (11 a 34px) no DESIGN.md e 364 tamanhos do CSS
     levados para ela (meio pixel sobe, nada abaixo de 11px). Isso cobre
     todos os componentes da tabela do item 6;
   - o `tests/escala-tipo.test.mjs` segura a régua, e o detector foi de 605
     achados de `design-system-font-size` para 0.
   O hook segue desligado: sobram 183 de cor e 178 de raio.
   - **Raios, 2026-12-09** (branch `claude/regua-raios`): os 178 raios fora da
     régua zeraram no detector. 69 eram código morto, anulado por regra
     posterior de mesmo seletor; o resto foi para o papel do DESIGN.md
     (controle 0, bolso 12/14px, arte de carta 4,8% / 3,4%). Ficam 6 exceções
     de desenho, registradas, e o `tests/raios.test.mjs` segura a régua.
     Sobram 185 achados de cor para religar o hook.
   - **Cores, 2026-12-09** (branch `claude/cores-tokens`): os 185 achados de
     cor zeraram. Cada papel virou um token no `:root` com o par do claro
     (`--want`, `--warn`, `--foil`, `--proxy`, `--switch-on` e outros), e o
     DESIGN.md ganhou a seção "Cores de sentido". O ganho real foi no tema
     claro, que herdava o tom do escuro: o rosa do Quero ia de 2,8:1 para
     6,1:1, e o interruptor de 2,5 para 5,5. Ficam 20 exceções de domínio ou
     desenho (cor de jogo, PSA, Magic, Google, verso de carta), registradas,
     e o `tests/cores.test.mjs` segura cada uma no seu seletor. Para religar
     o hook sobram 9 achados de outras regras: a pilha da fonte mono, a Arial
     da prévia do Google e duas faixas do kit A4.
   - **Hook religado, 2026-12-09** (branch `claude/hook-detector`). Antes de
     ligar, a varredura foi do repo inteiro (HTML, `src/*.js`, `functions/`),
     e não só do `styles.css`: sobravam 181 achados, agora em 0. O que era
     real foi corrigido:
     - o hover do botão secundário da home pintava o fundo da cor de ação
       debaixo da tinta, e o texto sumia (2,3:1);
     - a fonte mono virou token (`--font-mono`);
     - o Hub perdeu os rótulos em maiúsculas, e o backup ganhou título de
       seção em 20px (hierarquia achatada);
     - a folha impressa do fichário passou para a paleta do claro;
     - as páginas do servidor tinham reservas de cor antigas.

     O que é de outra natureza ficou registrado só no arquivo dele, com o
     motivo:
     - as cores de dado (regiões de idioma, séries de gráfico);
     - o HUD de câmera do scanner;
     - o editor de UI;
     - a faixa listrada do Ex. e dois raios do celular da home.

     O hook mora no `.claude/settings.json` (vale pra toda sessão) e roda em
     ~0,1–0,25 s. Com `hook.limits.maxFileBytes` em 2 MB, porque sem isso ele
     pulava o `styles.css` (902 KB). Ele avisa na hora de contraste,
     degradê no texto, brilho e imagem quebrada, e no fim do turno roda as
     outras regras. Não mostra as regras `design-system-*` (cor, raio e tipo
     fora do DESIGN.md), que o motor marca como aviso brando. Essa deriva
     segue segura pelos `tests/cores|raios|escala-tipo.test.mjs` no CI.
4. **[P3] Acabamento feito em 2026-12-08** (branch `claude/acabamento-p3`),
   os itens 11 a 13 e a sobra do `--money`:
   - texto corrido em 60ch: os 70ch davam 81–96 caracteres por linha, porque o
     "ch" é o 0 da Outfit, mais largo que a letra média. Agora a mediana fica
     em 68–76 em Sobre, Ajuda, Termos, Privacidade, Novidades, FAQ e
     Comparar. A coluna segue em 70ch, para a tabela do Comparar não apertar;
   - seta de voltar em SVG (`::before` com máscara, `currentColor`) em todos
     os links de voltar. Eram 65 "←" escritos no texto das traduções, do HTML
     e do JS; o texto agora é só o destino;
   - painel de valores do set sem a borda de dentro;
   - `--money` do claro `#0c7a54` → `#0a6d4b`: 4,07 → 4,84 sobre o fundo da
     página, 6,36 no painel.

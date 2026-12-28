# Roadmap & estado do projeto

Resumo do que existe e do que vem a seguir, pra retomar o contexto em qualquer
sessão (local ou na nuvem) só pelo Git. Complementa o [README.md](README.md)
(que documenta a **arquitetura**) — aqui é o **plano** e as **decisões**.

**Tese:** um colecionador de cartas **multi-TCG**, grátis, local-first e em
português, com valores localizados pro Brasil. Não é concorrente pago do
Collectr — é a alternativa livre: sem cartão, sem plano "pro", sem limite de
cartas, com export a qualquer momento. A sincronização na nuvem, que noutro
produto seria o extra pago, aqui é grátis.

**Princípio: trazer de volta à vida os TCGs mortos e esquecidos** (2026-11-12).
O vintage é o diferencial do Sleevu: jogos que acabaram há décadas, sem loja,
sem API e muitas vezes sem site, levantados carta a carta e guardados pra não
sumir. Cada um ganha a sua história no site, não só a lista de cartas: o
"Sobre" no topo da página do jogo (ver docs/CATALOGO.md, 3.5) diz o que o jogo
foi, quem fez, quando nasceu e quando parou, com fonte. É o que dá contexto a
quem coleciona, a quem chega pelo Google e às IAs que leem o site. Nenhuma
carta vintage sai do índice (veto de 2026-10-10), e o que se escreve sobre
elas é só o que se pode provar.

Última revisão: 2026-09-14.

---

## ✅ O que existe hoje

Detalhe técnico de cada item está no README; aqui é só o mapa.

**Catálogo — 14 jogos + JUMP em preparação.** Pokémon (5 idiomas, via TCGdex),
Lorcana, One Piece, Magic, Flesh and Blood, Gundam, Dragon Ball Fusion World,
Yu-Gi-Oh!, Digimon, Riftbound, Union Arena, Naruto, Hunter × Hunter e Dragon Ball
Carddass — do lançamento de ontem ao Carddass de 1988. Os vintage japoneses (Carddass Hyper Battle, Carddass
Masters, Miracle Battle, Data Carddass, Formation/Cross) foram levantados carta a carta de fontes
que não têm API, e ficam versionados como snapshot pra nunca regredir.

**Coleção.** Por variante **e condição** (escala LigaPokémon: M/NM/SP/MP/HP/D),
com quantidade por cópia. Páginas unificadas: a Coleção, o Portfólio, a Wishlist
e as demais pessoais leem todos os jogos de uma vez e filtram por jogo dentro da
página. Pastas, custo pago por cópia e histórico de vendas.

**Listas.** Checklist de um set ou lista avulsa, com modo compacto (uma linha
por carta, sem imagem — a tela de cadastro em série), export pra LigaPokémon /
texto / CSV, "aplicar à coleção" com prévia do delta e criar deck a partir da
lista. As **tags custom viraram listas** (migração automática por navegador).
Ver [docs/LISTAS.md](docs/LISTAS.md).

**Portfólio 2.0.** Visão financeira da coleção: patrimônio (raw + graded, todos
os jogos) com **uma linha por jogo** no gráfico e um modo **%** que compara
desempenho em vez de tamanho; valor das **listas e binders** (com "custo pra
completar"); **vendas realizadas** em seção própria — taxas/frete, câmbio
congelado na data, resultado por mês e nota de cobertura ("considera N de M
vendas"); movers das **suas** cartas por impacto no bolso; **benchmark** contra o
índice de mercado do jogo; modo privacidade e retrospectiva anual. O total bate
com a Coleção porque a fórmula vive num lugar só — a borda devolve dado, nunca o
total calculado. Ver [docs/PORTFOLIO.md](docs/PORTFOLIO.md).

**Preços.** TCGplayer (USD) **por impressão** — Normal, Holo, Reverse, 1st
Edition — via TCGCSV, diário, pro Pokémon EN e JP; Cardmarket (EUR) da TCGdex;
PokemonPriceTracker pro graded; câmbio do dia da AwesomeAPI, moeda escolhida
pelo usuário (BRL/USD/EUR). Os sets JP que a TCGdex não tem (promos S-P/SM-P/
XY-P, eras DP/BW/XY) entram inteiros pela TCGCSV; set EN recém-lançado que a
TCGdex ainda não publicou entra inteiro por pin (`enImport`) — decisão de
16/09/2026, quando o 30th Celebration saiu no mundo todo sem PR na TCGdex e os
concorrentes (Collectr, Dex) já o mostravam a partir do grupo do TCGplayer. O
`setId` do pin é uma aposta no id que a TCGdex vai usar, e ela erra: em
18/09/2026 o set chegou lá como `30th`/`30th-c` e ficou AO LADO do nosso
`cel30`/`cel30cc` — 4 coleções de 30 anos onde existem 2. Desde então quem
aposenta o duplicado é o `retire-imported-sets.mjs`, em todo build, com o
de-para de `cardId` versionado pra ninguém perder o que marcou (ver
"Aposentadoria do set importado" no README). Com essa rede no lugar, em
19/09/2026 o pin deixou de ser obrigatório: grupo EN de era moderna, dos
últimos 90 dias e com 20+ singles entra sozinho, e o id provisório é aposentado
quando a TCGdex publicar o dela. A régua de fonte está fixada no README ("Quem
manda em quê"): TCGdex é o CATÁLOGO, TCGCSV é o PREÇO, e o inglês não sai da
TCGdex — onde a TCGCSV domina (o japonês) metade das cartas fica sem artista e
sem tipo. PT
e ZH continuam dependendo da TCGdex: o TCGplayer só vende EN e JP. Histórico de
preços sem servidor: o acervo vive no R2 desde 20/09/2026 (antes a produção era
o único banco, e produção fora do ar + cache expirado recomeçava o histórico do
zero); segue o de-para de id, então carta aposentada não perde a série. O
conjunto — catálogo TCGdex, lançamento TCGCSV, preço por impressão, histórico
no R2, espelho de imagem, id como contrato com de-para — está fixado no README
como o **modelo de carregamento do Pokémon EN, v1**: é a régua pra trazer JA,
PT e ZH. Decisão de 14/09/2026, depois da comparação com
o TCG Collector: a tabela tinha um preço por carta (o do Normal), o preço JP
dependia de crédito e chegava atrasado, e promos JP estavam injetadas em sets
EN — ver "Preço do Pokémon" no README.

**Graded.** Slabs PSA/BGS/CGC/SGC/TAG com nota, certificado e valor — automático
por graduadora+nota quando a PPT tem, editável sempre. A carta do catálogo é
renderizada dentro de um slab sintetizado (sem foto).

**Decks.** Construtor multi-jogo com engine genérica + rule pack por jogo:
formatos, side/maybeboard, marcar carta como proxy, valor do deck separando o que
já se tem do que falta comprar. Galeria pública da comunidade com destaque por
visitas e páginas pré-renderizadas pra SEO. Ver [docs/DECKS.md](docs/DECKS.md).

**Binders.** Fichários 2×2/3×3/4×4 montados por clique, tipo coleção ou venda
(com preço/condição/nota), export da grade como imagem. Fotos do usuário ficam
100% locais no IndexedDB.

**Vendas e trocas.** Lista com preço e condição, valor total, link público ou
imagem pros grupos. A wishlist cruza com quem tem à venda (RPC `find_sellers`).

**Conta.** Login por link mágico ou Google, sync multi-jogo na nuvem, perfil
público em `/users/<handle>` (nasce público, com escolha do @ no primeiro login),
badges, notificação de queda de preço por web push. As **páginas pessoais exigem
login** desde 2026-07-14 (`enforceLoginGate`); o dado continua vivendo no
aparelho (local-first), mas o cadastro não existe mais "sem conta". Catálogo,
busca, decks públicos, perfis e links `?s=` seguem abertos.

**Scanner de carta.** Câmera + OCR no aparelho (Tesseract.js em WASM,
auto-hospedado) lendo o código impresso e buscando no catálogo — fase 1 em
2026-09-09. Em 2026-11-10 (fase 1.8): a foto confere toda leitura, o código é
encaixado no catálogo e, com o set travado, a carta é reconhecida pela arte
(é o que cobre o vintage sem código). Desde 2026-12-23 o padrão é reconhecer pela
imagem, com o índice de arte do catálogo inteiro, e o leitor de código ficou de
reserva. Falta a leitura contínua e a versão exata (reimpressão e idioma com a mesma
arte). Ver [docs/PLANO-SCANNER-2.md](docs/PLANO-SCANNER-2.md) e, do leitor antigo,
[docs/PLANO-SCANNER.md](docs/PLANO-SCANNER.md).

**Infra.** PWA instalável e offline, API na borda com D1 (busca global e "só as
minhas cartas"), páginas de set/carta/deck pré-renderizadas, CSP e cabeçalhos de
segurança, analytics first-party anônimo com painel `/admin`, uptime probe,
Turnstile no login, SMTP próprio (Resend), CI com testes e guardas de mobile.

**Idiomas.** Site em pt/en/es; cartas em Todas/PT/EN/JA/ZH. O japonês está na
v2 do modelo de carregamento (README, "v2 — japonês"): série em toda era,
categoria/tipo/estágio pelo irmão inglês e nome em inglês pesquisável já no
ar; nome japonês, raridade, ilustrador e scans vintage dependem da primeira
rodada local do `sync-bulbapedia-ja.mjs`. O chinês simplificado ganhou a
linha exclusiva da China continental (Gem Pack, Collection 151, Storming
Emergence, Terastal Gathering… — 118 sets) pela Bulbapedia (README, "v3 —
chinês simplificado"), com a arte da impressão EN/JA de que cada carta é
reimpressão; sem preço (nenhuma fonte grátis cota esses sets).

---

## 🔜 Próximos passos (em ordem)

> A segunda análise competitiva (2026-08-29) e o plano de execução — trilha de
> performance sem perder qualidade, 10 melhorias, 10 features e extras — estão
> em [docs/PLANO-UX-2.md](docs/PLANO-UX-2.md). O item 1 abaixo (preço BR/MYP)
> ganhou um caminho novo lá (F1: a API pública da MYP tem Swagger atualizado).
>
> Passe técnico depois da campanha paga (2026-10-02): como ler os erros do
> /admin separando celular e desktop, a lista de correções e as melhorias de
> detecção estão em [docs/PLANO-TECNICO.md](docs/PLANO-TECNICO.md). O P0 de lá
> (o rastreio que gera o próprio erro, o câmbio de terceiro, a tela que pula no
> celular e o Early Hints velho) vale antes do resto, enquanto a campanha ainda
> traz gente.

### 0. Preço da Comunidade + graded no card — **F0 a F6 no ar**
Plano e estado por fase em `docs/COMMUNITY-PRICES.md`. Prontas: F0 (merge de
preço por condição), F1 (SQL aplicado e verificado), F2 (contribuição + toggle em
Configurações → Privacidade + política), F3 (gráfico com Cadastrados × Vendas,
mediana e n), F4a (valores PSA no card), F4b ("+ Graded" de dentro do card, via
hook opcional no `createCardPreview`) e F5 (painel reorganizado; "Detalhes" virou
`<details>` no fim e abre fechado no celular) e F6 (2026-09-14: o
`sync-price-history.mjs` fotografa o `g` por nota PSA em
`graded-history.generated.json`, e o card desenha uma linha por nota assim que
houver 2+ pontos — nasce invisível e enche a 1 ponto/dia, como o de mercado).

O gráfico só aparece quando uma carta tem 3+ contribuições — então ele nasce
invisível e enche com o uso.

Fora de escopo por decisão: os "market tags" com ícone por loja (exigiria asset
curado por loja) e contribuir o preço **pago** (ver a nota de privacidade em
[docs/BACKEND.md](docs/BACKEND.md)).

### 1. Preço BR de verdade (MYP) — **a tese do projeto, travada num e-mail**
"Valores localizados pro Brasil" é a promessa central, e hoje o preço BR só
existe como registro manual. O lado do código está pronto: `sync-myp.mjs` existe,
o front já lê `TCG_PRICING.b` e mostra a linha "Brasil · MYP", e o passo do
deploy é no-op enquanto o secret não existir. Falta:

1. pedir o `X-Api-Token` ao suporte do MYP;
2. rodar `MYP_API_TOKEN=… node scripts/sync-myp.mjs pokemon` e inspecionar a
   resposta real (nomes de campos, paginação);
3. finalizar o matching carta↔MYP (`edition_code` + número e/ou nome);
4. adicionar o secret `MYP_API_TOKEN` no GitHub.

Destrava também o preço BR do One Piece, que espera a mesma fonte.

### 2. Lançar
O site está tecnicamente pronto pra ter gente: SMTP próprio, Turnstile, rate
limits, uptime, analytics, zero migração pendente. Antes de divulgar:

- colar o template de `supabase/email-templates/magic-link.html` também na aba
  **Magic Link** do painel (o Confirm signup já está customizado; usuário que
  volta ainda recebe o e-mail padrão em inglês);
- semear conteúdo: o "Em destaque" da galeria é por visitas, então a vitrine não
  pode nascer vazia.

### 3. Regras de deck além de Pokémon, Magic e Yu-Gi-Oh!
A "Fase 0" (enriquecer o catálogo) **está feita**: `sync-magic.mjs` grava
`type_line`/`mana_cost`/`cmc`/`colors`/`color_identity` e o `sync-tcgdex.mjs`
grava `types`/`stage`, e os rule packs de Pokémon, Magic (8 formatos) e
Yu-Gi-Oh! vivem em [src/deck-rules.js](src/deck-rules.js). **Lote 1 no ar
(2026-11-14):** Gundam, Star Wars: Unlimited, Flesh and Blood, Riftbound, Union
Arena, Vanguard, Final Fantasy e Grand Archive, com as regras conferidas na
fonte oficial (tabela e versões em [docs/DECKS.md](docs/DECKS.md), §4). O
próximo lote — hololive, Shadowverse: Evolve, Weiß Schwarz, Sorcery, Duel
Masters e DBS Masters — já tem a regra pesquisada; o resto segue em modo livre.

### 4. Magic em português
O catálogo está em EN v1 e o Scryfall já traz nome e imagem impressos em pt —
reforça a tese "em português" no segundo jogo mais popular do site.

### 5. Polimento acumulado
- **JUMP**: o slug existe e o compilador de curadoria roda, mas o catálogo está
  vazio — decidir se entra de verdade ou sai do registro.
- **Peso do núcleo**: o `shared.js` saiu de 99% pra ~89% do teto em 2026-09-14
  (importação de backup/CSV, resgate de `?card=` e facetas de set viraram
  módulos por página ou sob demanda) e o CSS passou a ser medido pelo NÚCLEO
  que toda página baixa, com o split por área rodando no CI. Bloco frio novo
  continua tendo que nascer fora do `shared.js` — o padrão está em
  `src/backup-import.js`.

(Saiu daqui em 2026-11-14: os nomes dos 75 sets japoneses do Naruto, que o
Fernando decidiu traduzir. O `set` do catálogo é o inglês e o original vai pro
`setJp`, como o `name`/`nameJp` das cartas — `translate-naruto-names.mjs`; o
endereço antigo de cada set tem 301 pelo `data/sets-renomeados-auto.json`.)

(Saíram daqui em 2026-09-14, por já estarem no ar: o espanhol das páginas de
conteúdo — `src/i18n-docs.js` cobre Sobre/Ajuda/FAQ/Privacidade/Termos nos três
idiomas — e o realce dourado de 100% nos cards de set/artista.)

---

## 💡 Backlog / ideias

- **Anúncios e afiliados — fase 0 pronta em 2026-09-27.** O espaço
  ("vitrine") existe nas páginas de catálogo, medido, só com conteúdo da casa
  e de parceiros; afiliado TCGplayer/eBay pronto com os IDs vazios (falta o
  cadastro nos programas); política, termos e FAQ reescritos. Migração
  `20260927a` aplicada e verificada em 2026-09-28. **Fase 1 no ar
  (2026-09-28):** AdSense ligado pra todo mundo (sem o grupo de controle a
  50%; o efeito é lido antes × depois no /admin), conta
  `pub-0808280324005030` e os 3 blocos, CSP com nonce só nas páginas com
  vitrine, UE/UK/CH sem rede de anúncio. O apoiador sem anúncio (R$ 10 = 30
  dias, migração `20260928c`) ficou no ar de 2026-09-29 a 2026-11-09 e saiu:
  o site é 100% grátis e se paga só com anúncio (migração `20261109b`
  apaga a tabela). Falta ainda: aprovação do site no painel do AdSense e as
  páginas pré-renderizadas (`/card`, `/set`, `/deck`). Plano, números e fases em
  [docs/PLANO-ADS.md](docs/PLANO-ADS.md); arquitetura no README ("Vitrine").

- **Naruto Card Game (2027), jogo `narutocg` desde 2026-11-11** (era a linha
  `nrt-ncg` do `naruto`): a TCGCSV tem a categoria 93 desde 16/09/2026, e o
  dedupe com a promo curada já é o `PRODUTO_CURADO` do `sync-naruto.mjs`. O
  deploy a lê todo dia desde 2026-11-22 (a 93 virou o padrão do sync; antes
  dependia da variável `NARUTO_TCGCSV_CATEGORY`, que nunca foi criada, e o
  preço das 2 cartas publicadas ficou 50 dias parado). Com ela entrou a
  terceira, que o TCGplayer chama de "NYCC 2026" e a Bandai só de "Chakra
  Card"; a imagem é a do TCGplayer, com a marca "SAMPLE", até haver scan
  próprio (curadoria, como a da Gen Con). Quando sair o
  primeiro booster, conferir o código do set contra o `SECOES_BANDAI`
  (src/app.js), que hoje supõe BT/ST.
- **Cores e posições no hub (14/11/2026):** o Fernando deixou a cor por conta
  do Claude e manteve as posições de hoje. Ficaram as propostas de Duel Masters
  (`#fde68a`), Vanguard (`#ff5a7a`), Grand Archive (`#f0abfc`), hololive
  (`#38d6f5`), Godzilla (`#5e7c68`) e Palworld (`#81ad4c`); o Final Fantasy
  passou de `#93c5fd` pra `#a5d8ff`, porque o antigo ficava a 60 do índigo do
  Shadowverse, abaixo da régua de 65 entre franquias (`GAME_COLOR`, em
  `src/shared.js`).
- **Duel Masters (`duelmasters`, 2026-11-13)**: entrou com 24.039 cartas
  de 396 produtos, do banco oficial da Takara Tomy, SEM preço — o TCGplayer não vende o jogo, e
  o preço da Yuyu-tei (uma loja japonesa) foi desligado em 14/11: os termos
  dela proíbem republicar sem autorização. Os preços de 13/11 estão guardados
  em `scripts/data/duelmasters-precos-yuyutei.json`. A migração `20261113e` está aplicada (e a `20261113g`, mais
  nova, leva o `duelmasters`). Pendências: o pedido de
  permissão à Yuyu-tei (sem resposta, religar só com o aval); logo
  melhor (o do site oficial tem 154 px e foi ampliado); nome em inglês das
  cartas e dos sets (não há oficial; a wiki do Fandom tem os dos sets);
  filtros de civilização, custo e raça; o verso das cartas de duas faces;
  data dos 48 produtos sem data; regra de deck; leitura do scanner;
  o Duel Masters americano de 2004–2006 (sem fonte de preço).
- **Cardfight!! Vanguard (`vanguard`, 2026-11-13)**: entrou com as 26.438
  cartas dos 268 sets da TCGCSV (cat. 16), as cinco eras. A migração
  `20261113c` foi aplicada e conferida no mesmo dia (ela cobre a 20261113a e
  a 20261113b das PRs abertas: essas duas não rodam mais). Pendências:
  imagem melhor pras eras original e G (200 px no TCGplayer; medir a do site
  oficial, que carrega por JavaScript); loja BR e Cardmarket sem link
  (ligavanguard.com.br e o MYP responderam 403 ao robô, nada conferido à
  mão); a tela de Sets junta as cinco eras nas mesmas quatro seções —
  separar por era é melhoria, se o Fernando quiser; sem regra de deck.
- **Final Fantasy TCG (`fftcg`, 2026-11-11)**: entrou com as 5.700 cartas
  dos 38 sets da TCGCSV (cat. 24), Opus I ao Memories of Life; a migração
  `20261111f` foi aplicada e conferida em 2026-11-12. Pendências: o próximo
  Opus entra sozinho como `OP31`, mas o pin no
  `ABREV_FIXA` do `sync-fftcg.mjs` tem de entrar antes do deploy que o
  publica (o log avisa); Cardmarket sem link porque não deu pra conferir
  (anti-robô).
- **Grand Archive TCG (`grandarchive`, 2026-11-13)**: entrou com as 5.356
  cartas dos 52 sets da TCGCSV (cat. 74), do Dawn of Ashes ao
  .asphodel/paradise. A migração `20261113d` não precisa mais rodar: a
  `20261113g` (hololive), aplicada e conferida em 13/11, é cópia dela com o
  `hololive` a mais, e o `grandarchive` segue na lista até a `20261114c`.
  Pendências: o ilustrador, que só o Index oficial (api.gatcg.com) tem — falta o
  de-para dos códigos de set; loja BR e Cardmarket não conferidos; o logo
  (o branco oficial pintado de escuro pra ler na cápsula); o scanner não lê
  o jogo (número solto).
- **hololive Official Card Game (`hololive`, 2026-11-13)**: entrou com as
  2.304 cartas dos 25 sets da TCGCSV (cat. 87), do Blooming Radiance ao Diva
  Fever, só a edição em inglês. A migração `20261113g` foi aplicada e
  conferida no mesmo dia. Pendências: a edição
  japonesa, que só o banco oficial tem e vem sem preço; o ilustrador; loja BR
  e Cardmarket não conferidos; logo de set não pesquisado.
- **Shadowverse: Evolve (`shadowverse`, 2026-11-13)**: entrou com as 7.447
  cartas dos 50 sets da TCGCSV (cat. 73), do Advent of Genesis ao Omens and
  Heirs, só a edição em inglês; 7.142 com preço. A migração `20261114b` foi
  aplicada e conferida em 14/11. Pendências: a edição japonesa, que não está no
  TCGplayer; o ilustrador; loja BR e Cardmarket não conferidos; logo de set
  não pesquisado. A cor (`#818cf8`) e o lugar no hub (seção "Outros TCGs")
  foram confirmados pelo Fernando em 14/11.
- **Godzilla Card Game (`godzilla`, 2026-11-11)**: entrou com as 940 cartas
  da edição inglesa (TCGCSV cat. 88). Pendências: o Booster Set #5
  ("Overlord Zero", 18/12/2026) e os starters ESD03–05 (04/12/2026) entram
  sozinhos com o setId do código impresso, mas o pin no `ABREV_FIXA` do
  `sync-godzilla.mjs` tem de entrar antes do deploy que os publica (o log
  avisa); MYP e Cardmarket ficaram sem link porque não deu pra conferir
  (anti-robô).
- **Palworld Official Card Game (`palworld`, 2026-11-11)**: TCGCSV cat. 91,
  647 cartas em 8 sets (migração `20261111e` aplicada em 2026-11-12). Pendências:
  conferir à mão Liga, MYP e Cardmarket
  (os três barram acesso automatizado), que ainda não estão no `MARKETS`. O
  BP03 (29/01/2027) e os TD03/TD04 (18/12/2026) já estão pinados e entram
  sozinhos quando o TCGplayer listar as cartas; a 2ª edição do BP01 ganha
  preço no build seguinte ao das primeiras vendas.
- **Naruto Mythos TCG (`narutomythos`) e Naruto Kayou (`narutokayou`),
  2026-11-12**: jogos próprios, pelas fontes oficiais. O ouro claro do Mythos
  e a posição dos tiles (fim da grade do hub e da landing) foram confirmados
  pelo Fernando no mesmo dia. A cor da Kayou mudou no merge: o coral que ele
  tinha confirmado ficou a 26 do coral do Vanguard, que entrou em 13/11, e
  virou magenta (#d946ef); desde 14/11 vale a do Naruto (mesma IP = mesma
  cor), como em todo jogo da marca. Pendências: preço (nenhum dos
  dois está no TCGplayer; o Mythos deve estar no Cardmarket, que barra acesso
  automatizado); lojas do `MARKETS` conferidas à mão; no Mythos, as três
  versões das Common e Uncommon (standard, full art e holográfica), que a
  galeria oficial lista como uma carta só; na Kayou, a linha chinesa de 2021
  (só existe lista de fã, e a que achei esconde os dados de propósito), as
  cartas deitadas (as peças de cena vêm em paisagem) e o código das 4
  Creative Rare do Earth Scroll 3, que o site oficial repete do Earth Scroll
  1. O Mythos promete edição em português pro Brasil a partir do Set 3
  (Akatsuki, 2027).
- **NARUTO 疾風伝 カードゲーム (`nrt-scg`, 2026-11-10)**: entrou com as 573
  cartas e só 13 imagens (as do tcg-db). Falta fonte de imagem que aceite
  acesso automatizado (o Suruga-ya barra) e o logo recortado: o oficial está
  no Wayback em `carddas.com/naruto/cardgame/image/top/naruto_logo.jpg`, com
  200×140 e fundo azul.
- **Naruto Boruto Card Game (`narutoboruto`, 2026-11-13)**: jogo vintage
  próprio (o Fernando definiu que cada jogo antigo do Naruto é um jogo).
  Entrou com as 97 Tournament Pack Cards da TCGCSV (categoria 60), 28 com
  foto. Faltam as cartas das quatro caixas (NB01 a NB04): o site oficial
  (chronoclashsystem.com, no Wayback) só tem a página de cada produto, sem
  lista carta a carta, e o TCGplayer só vende as caixas lacradas. Falta
  também foto das outras 69 cartas de torneio. O TCGplayer tem preço de 7
  delas, que não entrou. A cor é a do Naruto (mesma IP = mesma cor, 14/11).
- **Linhas do Naruto que são jogos distintos** (Data Carddass, CCG americano
  e Shippuden Card Game): pela mesma regra viram jogos próprios. É o caminho
  que o `narutocg` e o `mbc` fizeram (ids mantidos, migração da coleção no
  cliente, 301 dos endereços de linha). Espera o Fernando dizer quais e em
  que ordem.
- **Naruto Trading Cards (`narutotc`, 2026-11-13)**: jogo vintage próprio
  (pela regra de que cada jogo antigo do Naruto é um jogo). As cartas de
  coleção da Amada e da Ensky entraram com os quatro produtos que têm lista
  carta a carta no 火の国庵: Etching Card Collection 1, 2 e 3 (45 + 72 + 72) e a
  忍術大全 (66), 255 cartas; 195 têm imagem desde 25/12/2026, por foto de
  anúncio do Suruga-ya. Faltam: (1) imagem da No.123 do Etching 3 e de 59 da
  忍術大全 (a loja anuncia 46 delas sem foto); (2) os produtos fora do
  catálogo: o トレーディングコレクション da Amada (03/2003, 108 cartas, mais o
  pacote J-SP de 9 da Jump Festa 2003), o Etching 4 (Ensky, 04/2006), que o
  Suruga-ya lista inteiro com nomes em japonês (No.136–215 e SP-19–28, 90
  cartas, 26 com foto), e a 忍術大全 弐号 (Ensky, 07/2006, NO.57–112), com 47
  anúncios lá; (3) o nome em japonês dos Etching 2 e 3, que a fonte só dá em
  romaji (os títulos do Suruga-ya têm); (4) conferir no verso de uma carta
  real a numeração das especiais do Etching 3 (hoje SP.10–SP.18, pela loja) e
  o mês do Etching 1 (agosto ou setembro de 2004); (5) logo próprio (hoje
  vale o do Naruto); a cor é a do Naruto (mesma IP = mesma cor, 14/11). As
  coleções da fase Shippuden da Ensky (2007 em diante) não foram levantadas.
- **WJカードセット da Jump Festa (candidato ao `jump`)**: o set de 24 cartas
  que a Shueisha vendia na Jump Festa (2001 a 2005, segundo o Card Check Box)
  é multi-título, com uma carta do Naruto por ano. Não é jogo do Naruto: é
  crossover da revista, o caso do jogo `jump`. Sem lista carta a carta nem
  imagem em fonte aberta; só a ficha do produto
  (`cardcheckbox.com/a03b-shueisha/wjcardset.html`).
- **Carddass Masters (`cdm`)**: jogo próprio desde 2026-11-09, uma seção por
  IP. Entrou o HUNTER×HUNTER completo (Partes 1 e 2 pela カードリスト do verso,
  Premium Edition e o brinde VD3; 299 cartas, todas com scan da Hunterpedia)
  e, em 2026-11-10, o Evangelion de 1996–1997 (第壱集, 第弐集 e os dois Wide
  dos filmes; 608 cartas, 436 com scan do animecollection.fr, com a marca
  d'água do site, e as 172 da 第弐集 com foto de anúncio do Suruga-ya desde
  2026-12-25, pequena: trocar se aparecer scan maior); em 2026-11-11, a 新劇場版:破 第2章 (73 cartas) e as três
  CR de pachinko (55 cada), listas lidas na frente das cartas, todas com
  scan (nas CR, a maioria dos nomes é descrição nossa: a carta não imprime); em 2026-11-13, a coleção do
  filme de 2005 do Naruto (63 cartas pela lista do 火の国庵, só com o ano; 33 com foto do Suruga-ya desde 2026-12-25, 30 sem imagem); em 2026-11-22, o 鋼の錬金術師 (PART 1–3, FINAL PART e a coleção do filme de 2005; 461 cartas, todas com scan do animecollection.fr, nome pelo rótulo do subset e quem aparece, nosso). Faltam: (1) as outras edições (Gundam, Cowboy Bebop, One
  Piece, Inuyasha, Bleach…, 1996–2009), sem fonte carta a carta achada
  (a Final Fantasy Wiki tem FF7 e FF8 com frente e verso; o
  animecollection.fr tem scan numerado, sem nome, de
  Ghost in the Shell, Gunbuster, Lupin III, Nadia, Slam Dunk, Kochikame,
  Nuku Nuku, Steamboy, Gundam Chronicle e Saint Seiya G Crusade, cobertura
  não medida); (1b) no Evangelion: imagem da 第弐集, imagem própria no lugar
  dos scans com marca d'água, a 第参集 (1998, 181; o VintageCardPrices lista
  86 em inglês), a 第四集 (2003, 99), o 序 (2008, 99+1) e o 破 第1章 (2010,
  99+1), sem lista carta a carta (a ficha do hp-ez dá só os subsets; a saída
  é o verso das タイトル＆リストカード, como no HxH, se aparecer scan); o
  序 de troca de pachinko (2008, 63, sem scan achado); o Carddass comum de 1996–97 (não é Masters) pede linha ou jogo
  próprio; (2) no HxH, o último kanji do nome da Parte 2 nº 44
  (千耳会斡旋…, ilegível nos scans: fica sem `nameJp`), os outros brindes de
  VHS (VD1, VD2…), o mês dos três sets (só o ano) e as cartas de episódio,
  que vêm deitadas no scan e aparecem giradas.
- **Gundam Carddass (`gcd`)**: jogo próprio desde 2026-11-10 (no mesmo dia foi
  linha do `gundam`). Entrou o que o
  animecollection.fr cobre — SD Gundam World 本弾 (13弾), 外伝 (16弾), 戦国伝
  (4弾), 新戦国伝 第1弾, 聖伝 (2) e o Gガンダム, 1.474 cartas com scan e nome
  transcrito, mais os três prêmios de sorteio da Comic BomBom do 本弾 (No.0,
  No.124 e o da edição 100), com foto curada (auditoria de 2026-11-15; fotos
  e nomes impressos de 2026-11-16). Faltam:
  (1) três cartas que a fonte não tem, onde ela repete o scan da carta
  anterior — o 六十 da 戦国伝 第3弾, o 十九 da 新戦国伝 第1弾 e o No.031 do
  Gガンダム (os sets mostram o total oficial, 20/21 e 41/42) —, um scan dos
  três prêmios no lugar das fotos, e a carta de cinema 武者ガンダム＆パトレイバー
  e as reedições (真124, 0番 復刻版), que não estão no catálogo; o 謎の最強武者, camada de baixo da No.500, está no snapshot
  (`face: 2`) esperando a tela mostrar 2ª face; (2) as séries sem fonte carta a carta — 新SDガンダム外伝 (11
  章), ネオバトル (10), SDコマンド戦記 (5), ガンドランダー (3), スーパーバトル
  (3), バトル・オブ・ナイツ (7) e a 新SD戦国伝 do 第2弾 em diante; (3) nome em
  inglês das séries de história (外伝, 戦国伝, 聖伝), hoje só em japonês; (4)
  o mês de cada 弾 (o 80storage só dá o ano); (5) conferir o subtítulo do 外伝 第7弾
  ("キングガンダム" no 80storage) numa segunda fonte.
- **Gundam War (`gw`)**: jogo próprio desde 2026-11-11, só a versão japonesa.
  Entraram 6.534 cartas de 67 produtos pelas listas do site oficial da Bandai
  (do 第1弾 ao 第23弾, do 第26弾 ao 第28弾, boosters especiais, starters,
  promos e as reedições de 2010–2011). Faltam: (1) o 第24弾 e o 第25弾 (2010) e
  os produtos que o site não lista (シャア編, 入門用スターター, 乱世に生きる漢たち,
  コラボ2, DXウイナーズスターター, o 拡張シート do 覇王の紋章) — o Wayback pode
  ter a lista da época (`/cardlist/?category=1124`/`1125`), não conferido
  (estava inacessível daqui em 2026-11-11); (2) imagem: as miniaturas do site
  têm 100–129 px; (3) as reimpressões dentro dos produtos de 1999–2009, que a
  lista antiga não mostra; (4) raridade "comum" da lista antiga, que vem em
  branco; (5) logo do jogo (o do site oficial, a recortar); (6) o NEX-A
  (2012–2015) e a versão inglesa de 2005, se forem entrar.
- **Fullmetal Alchemist Carddass (`fma`)**: jogo próprio desde 2026-11-22, o
  Carddass do anime de 2003 com uma seção por produto: o card game ALCHEMIC
  CARD BATTLE (FILE.1–4, 297 cartas; nome e tipo transcritos dos scans) e as
  placas da Jumbo Carddass (Alchemist Plate Collection 1–3, 29; nome por quem
  aparece, nosso), tudo com scan do animecollection.fr e datas do Card Check
  Box. Faltam: (1) a コインプラス (CC-001 a CC-008, 2004-11), o EXTRA FILE do
  filme (2005-07-25, 45 cartas novas, C-109 a C-126, B-100 a B-108 e E-091 a
  E-108, mais paralelas das antigas com arte nova) e as promos (P e PR), sem
  lista carta a carta achada; (2) scan e nome de quatro cartas do FILE.4
  (B-086, B-087, C-087, C-089), que a fonte lista só com a imagem genérica;
  (3) logo do jogo (o tile e a Vintage saem em texto); (4) as 8 promos do
  Carddass Masters do FMA no animecollection (fichário, campanha, jogo,
  revista), sem número impresso; (5) o Fullmetal Alchemist TCG americano da
  Joyride (2005) e as coleções do Brotherhood (Alchemist Card Collection,
  Board Clear, 2009), fora deste jogo.
- **Saint Seiya (`seiya`, `seiyatc`, `seiyacr`)**: três jogos vintage desde
  2026-11-13 (um por produto), do mesmo sync. Entraram 1.724 cartas em 27
  sets, todas com scan: no Saint Seiya Carddass, as Part 1–3 (1988–89), a
  Saint Paradise ACT.1–3 e a jumbo (1991–92) e o Reborn Saint Paradise 1–3
  (2022–23); no Saint Seiya Trading Collection, as cinco coleções da Amada
  (2000–03) com as promos; no Saint Seiya Crusade, os sete boosters (2012–14) e
  as promos. Faltam: (1)
  o PP Card da Amada (fim dos anos 80, 4 partes): sem número impresso, sem data
  e sem lista de nomes (o saint-seiya.it tem scans de 3 partes, com descrição
  em italiano; a 4ª, de Asgard, não tem scan em lugar nenhum); (2) o Card Game
  Collection da Amada (2004: o starter 銀河戦争編 e os boosters 黄金聖衣争奪編
  e 黄金十二宮編 ブースターパック2): número impresso (CH-, PL-, AC-) e scans de
  370 px no saint-seiya.it, mas sem a divisão das 186 cartas por produto e com
  37 nomes incertos; (3) metade do Crusade de 2014 (～LEGEND of
  SANCTUARY／聖闘士星矢Ω～: 91 oficiais, 46 na fonte; a lista da loja BIGWEB
  tem o resto, sem imagem); (4) o C-012 verde do Crusade
  ～アスガルド・海皇ポセイドン編～ sem imagem (a fonte repete o scan do U-012);
  (5) logo maior (o atual vem de um display de 1988, 249 px) e um logo pra cada produto (o Trading Collection e o Crusade usam o da marca, como o narutotc); (6) o Knights of
  the Zodiac CCG da Bandai America (2004, 232 cartas, scans de 321 px), que
  não estava no pedido; (7) a Kayou (圣斗士星矢 圣衣觉醒卡, China, 2023 em
  diante): ainda à venda, sem regras de jogo e sem checklist com nome, fica de
  fora do vintage.
- **Pokémon Carddass (`pcd`)**: jogo vintage desde 2026-11-16, com as Partes
  1–4 (1996–97): 462 cartas em 4 sets, todas com imagem e raridade desde
  2026-11-29 (Partes 1 e 2 pelo PokeBoon e as prismas pelo Carddass Census).
  Faltam: (1) **scan maior das Partes 1 e 2**: os do PokeBoon têm 210×300 e
  marca d'água. Os maiores estão no Bulbagarden Archives, que devolve o
  desafio do Cloudflare ao Node (contrato 4); baixados à mão, o
  `scripts/importa-scans-pcd.mjs` põe por cima como imagem curada;
  (2) ~~a série do anime~~: virou o jogo `pcda` em 2026-11-30 (abaixo). O
  logo ("POCKET MONSTERS / Carddass") entrou em 2026-11-30, enviado pelo
  Fernando, também como logo dos quatro sets.
- **Pokémon Carddass Anime Collection (`pcda`)**: jogo vintage desde
  2026-11-30, com as Partes 1–8 da série do anime (1998–99): 360 cartas em 8
  sets, todas com imagem (recortada das grades do blog ひみつつうしんの
  カードダス自販機), título e fala transcritos das cartas e as prismas
  marcadas. Faltam: (1) **o 金・銀編** (2000, 3 partes de 45, numeração
  própria, mais as MOVIE do filme do Entei): nenhuma fonte aceitável em
  30/11 — a PokeInvest tem nome e foto de ~100 cartas (as do PriceCharting),
  mas os termos dela proíbem coletar e redistribuir; o Elite Fourum barra
  robôs da Anthropic nas imagens; o PriceCharting devolve o desafio do
  Cloudflare; o blog diz que um dia publica. Se entrar, ids `pcda-gs-…`;
  (2) **scan maior**: o recorte tem ~215×310 (a grade do blog tem ~700 px);
  imagem curada por cima, como no `pcd`; (3) a face de baixo dos 隠しキラ
  (a imagem é a face que o blog fotografou); (4) **permissão do blog**: as
  fotos são dele, sem licença (contato pelo Hatena, id cotoli_piyohiko);
  (5) a data de cada parte (só o ano é conhecido: a ポケモンWiki
  tem a lista da Bandai, mas pede verificação de robô).
- **Dragon Ball Carddass (`dbc`)**: entrou só o Hondan 第1弾–第18弾, sem imagem.
  Faltam (1) o Hondan 第19弾–第30弾 e o 特別弾, que o sync pega sozinho quando o 80storage
  publicar; (2) Super Battle, Visual Adventure e Super Barcode Wars, sem fonte
  carta a carta acessível; (3) scans — o dragonballcards.com tem, mas é só HTTP;
  (4) raridade (prisma × regular), que nenhuma fonte marca por carta.
- **Data Carddass NARUTO (`nrt-dc`)**: desde 2026-11-04 a linha sai das listas
  OFICIAIS da Bandai no Wayback (`scripts/lib/naruto-dc-oficial.mjs`): a
  Formation completa (344 NF), a Cross com 342 de 344, as promos da Mission
  (`nrt-dc-s16`) e do Card Battle (`nrt-dc-s17`) e os 疾風クリアカード
  (`nrt-dc-s18`), 1.367 cartas. Imagens: o Card Battle inteiro (GIFs do site
  oficial), a Formation e o 第1・2・5・6・7章 da Cross (recortes dos PDFs de
  checklist). Faltam: (1) a NX-172, que nenhuma fonte achada identifica (a 2ª
  página do 第4章 foi capturada incompleta; a NX-191 entrou pela auditoria de
  2026-12-02, por foto); (2) imagem da Mission, das
  séries à parte da Formation/Cross e da Cross 第3・4章 — o Wayback não guardou
  os `.gif` da Mission nem os PDFs desses dois capítulos; (3) raridade da
  Formation e da Cross 第1–4章 onde o Suruga-ya não tem a carta (as listas
  oficiais não dão); (4) raridade das cartas do Card Battle que VOLTARAM num
  volume seguinte. Desde 2026-12-01 cada set do Card Battle traz, além das
  estreias, as cartas antigas que voltaram nele mudadas (desenho, fundo, foil
  ou a moldura da folha combo e do 第８弾), cada uma com a página e a imagem
  dela na lista oficial: 173 cartas, e a スペシャルコンボシート ganhou set
  (`nrt-dc-s04`). A raridade delas só tem fonte do 第２弾 ao 第４弾 (as
  páginas do hinokunian) e em duas do 第８弾 (nao-yoshi); as 14 do 第５弾, 12
  do 第６弾, 4 do 第７弾, 8 do 第８弾, as 85 das duas folhas combo e a DN-067
  do 第４弾 (fontes em conflito) estão sem. Nas 49 em que há fonte, todas
  mantêm a raridade da estreia. Os anúncios do Suruga-ya resolveriam (ele anuncia pelo código
  da versão, "DN-025T2[N]"), mas a busca do Rakuten só mostrou a impressão
  de estreia e o site dele pede o navegador.
  A auditoria de 2026-12-02 (`docs/NARUTO_DATA_CARDDASS_AUDIT_REPORT.md`, com
  o manifesto em CSV) deixou, além disso, cinco decisões com o Fernando:
  (a) número das 249 estreias do Card Battle sem o "T" impresso (DN-014 ×
  DN-014T), porque corrigir muda o endereço delas; (b) as distribuições que
  o catálogo não representa (reedições idênticas do Vol. 2, cartas normais
  das clear cards, o 忍者学校ルール), com proposta de um bloco "também saiu
  neste produto" na página do set; (c) teste de locação e cartas "SAMPLE"
  entram ou não; (d) apelido "minato" (DMP-012/013 e NFP-004 têm "？？？？？"
  impresso). O 301 de www.sleevu.app pro domínio sem www saiu em 22/12/2026.
- **Worker de preços BR** (LigaBRA/LigaPokémon) como complemento do MYP. MYP e
  MYP só: as ligas não têm API pública e o CORS impede fazer do navegador.
- **Raridade em zh**: a TCGdex traz a maioria das cartas chinesas sem raridade.
- **Chinês simplificado — o que falta depois da v3**: scan CHINÊS (hoje a arte
  é a da impressão EN/JA, e as full arts que só a China imprimiu ficam sem
  imagem — o Archives tem scans esparsos, listáveis só da rede local), nome
  em chinês das cartas e dos sets (a 52poke tem, mesma licença), variantes
  espelhada/Poké Ball/Master Ball e PREÇO (PriceCharting só com licença
  comercial; PikaQian a avaliar).
- **Índice de busca** com MiniSearch/FlexSearch, se a busca da borda não bastar.
- **IndexedDB pra coleção**, se o `localStorage` apertar.

---

## 🔒 Decisões tomadas (não reabrir sem motivo novo)

- **Site único, jogo é sessão.** O plano antigo de subdomínios
  (`poke.sleevu.app`, `lorcana.sleevu.app`) foi substituído pelo modelo
  `?game=`/`?line=` com sessão no `localStorage` — está implementado e
  documentado no cabeçalho do [src/game.js](src/game.js).
- **Sem upload de foto por carta/slab.** Fotos existem só nos binders, e ficam
  no IndexedDB do próprio navegador.
- **Pokémon EN é a v1 do modelo de carregamento** (20/09/2026; README, "Modelo
  de carregamento do Pokémon EN — v1"). Id é o contrato, id que muda tem
  de-para, carta indexada nunca some, fonte fora do ar congela, e o que é nosso
  fica no nosso servidor (git, R2, D1). Idioma novo entra por essa régua, não
  por uma régua própria.
- **Japonês (v2) enriquece, não troca de fonte.** TCGdex segue o contrato de
  id; a TCGCSV segue trazendo os sets que ela não tem; o que falta (série,
  categoria, nome japonês, raridade, ilustrador, scans vintage) entra por
  `enrich-ja` só em campo vazio, com a Bulbapedia como fonte de ingestão
  OFFLINE (cache versionado, imagem no R2, crédito no Sobre). O site oficial
  pokemon-card.com fica de fora: sem API e sem termos que permitam copiar.
- **Nada de backend em runtime pro preço.** Preço é puxado no build e servido
  estático: mantém o site estático, o token seguro no CI e o custo previsível.
- **A borda devolve dado, não total.** Uma fórmula de valor só, no cliente —
  duas fórmulas divergem, e esse bug já custou caro.
- **Catálogo versionado é a durabilidade.** Fonte fora do ar congela o catálogo
  em vez de esvaziá-lo; nenhum item de portfólio pode sumir.
- **Chinês é um só.** zh-cn (simplificado) é o padrão, com zh-tw fundido dentro
  do mesmo eixo "ZH".
- **Anúncio só onde se descobre, nunca onde se trabalha** (2026-09-27). Nada
  nas páginas pessoais nem em popup/modal; quem recusa o consentimento não
  carrega script do Google (só vitrine da casa e parceiros); todo mundo vê o
  mesmo — não há período pago sem anúncio (decidido em 2026-11-09; Pix/Ko-fi
  são só ajuda voluntária); afiliado nos links de loja
  com aviso, sem mudar ordem nem quais lojas aparecem. Detalhe em
  [docs/PLANO-ADS.md](docs/PLANO-ADS.md), seção 14.
- **O dado é do usuário, sempre.** O `localStorage` é a fonte da verdade e o
  export está a um clique — a nuvem sincroniza, não aprisiona. (Esta linha já
  disse "conta é opcional, pra sempre"; deixou de valer em 2026-07-14, quando as
  páginas pessoais passaram a exigir login por decisão do Fernando — "tá confuso
  elas existirem sem logar". O que permanece é o local-first, não o anonimato.)

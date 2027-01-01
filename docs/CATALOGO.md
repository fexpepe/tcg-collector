# Catálogo: como entram cartas, sets e jogos

Regra de trabalho (o [CLAUDE.md](../CLAUDE.md) aponta pra cá): toda adição ao
catálogo — carta, set, linha ou jogo — segue este documento. Os mecanismos
(sync, merge de idiomas, aposentadoria de set, modelo v1 do Pokémon) estão no
[README.md](../README.md) e não se repetem aqui. Aqui fica **o que fazer, em
que ordem e como saber que terminou**.

> **Estado (2026-11-22):** as seções 1 a 4 descrevem o processo que vale hoje.
> A seção 5 mede de onde vem o ruído (números de 2026-09-30, medidos na `main`
> em `f1df1aae`, já com o Star Wars, e no deploy dela), e a seção 6 é o plano
> pra reduzir o custo de um jogo novo: hoje são 41 pontos de registro por jogo
> no caso típico, e só 8 deles têm alguma trava automática (a conta está no fim
> da 4.2). O plano tem as fases F1–F8, uma PR cada: a F2 está feita e a F3
> pela metade, e o resto não começou (a situação de cada fase está no fim da
> seção 6).

## 0. Resumo

| Adição | O que é automático | O que é manual | Quem barra o erro |
|---|---|---|---|
| Carta nova num set que já existe | tudo: o build completo (diário 06:20 UTC, e sexta 21:00) roda os syncs | nada | `lint-catalog`: id publicado que some ou passa a apontar pra outra carta barra o deploy |
| Set novo | quase tudo: entra pelo sync, com filtros e página de SEO | conferir a tela (3.2); logo e nome em inglês quando existirem; no Pokémon, pin quando a janela automática não pega (3.3) | `lint-catalog` e os relatórios de cobertura |
| Linha ou jogo novo | nada | a ficha (4.1) e o checklist (4.2) inteiros | só 8 dos 41 pontos têm trava automática (4.2) |

## 1. Contratos que valem pra toda adição

1. **O id é o contrato.** Coleção, wishlist, decks, binders, vendas, custos,
   histórico de preço, D1 e páginas pré-renderizadas são indexados pelo `id` da
   carta. Id publicado nunca muda nem some. O `lint-catalog` barra o deploy nos
   dois casos. Na prática:
   - o id sai de algo que **não muda**: número oficial (Pokémon, vintage) ou
     `productId` do TCGplayer (família TCGCSV). Nunca da impressão escolhida
     pelo preço (é por isso que existe o `numDoId` em
     [scripts/lib/sync-common.mjs](../scripts/lib/sync-common.mjs)) nem da
     ordem em que a fonte lista;
   - cada jogo tem um **prefixo de id exclusivo** (`gcg-`, `ua-`, `dbc-`…).
     Os ids do Pokémon são `<setId>-<número>`, então o prefixo não pode
     coincidir com um setId dele (`np`) nem com o começo de um (`tk-bw-e` ocupa
     `tk-`). Também não pode coincidir com os prefixos do Lorcana (`cp-`,
     `DIS-`, `P1-`…). O comando da seção 7.3 confere;
   - em fonte de fã, o id fica **gravado no snapshot** e o refresh reaproveita
     o da carta já conhecida (ids pegajosos, ver
     [scripts/sync-dbc-carddass.mjs](../scripts/sync-dbc-carddass.mjs));
   - id que precisa mudar ganha de-para em `data/card-id-merges.json`, que hoje
     só o `retire-imported-sets` do Pokémon escreve. Em outro jogo, isso é
     conversa antes de código.
2. **Carta indexada nunca some.** Carta que a fonte tira fica congelada no
   catálogo (`preserveMissingCards`). Snapshot de fonte de fã só é regravado
   quando **não regride** (menos cartas é suspeito, e fica o anterior). Set
   aposentado deixa as cartas sem par congeladas, com `retired`. A **imagem**
   publicada também não regride (2026-12-09): no build completo, a URL nova de
   uma carta que já estava no ar só entra se responder; senão fica a publicada,
   que existe na origem ou no R2 ([scripts/lib/imagem-nao-regride.mjs](../scripts/lib/imagem-nao-regride.mjs)).
   O espelho guarda por URL de origem, então é essa conferência que segura a
   troca de fonte (as Mew RGB do 30th, um mês sem imagem com a foto no R2).
   Tirar uma imagem de propósito = tirá-la também do catálogo versionado, no
   mesmo commit do sync.
3. **Dado que falta não se inventa.** Set sem logo próprio fica com
   `setLogo: ""` e a tela mostra o **nome** (sem arte de carta, sem logo
   genérico do jogo). Imagem de carta como `setLogo` é proibida, e o
   `lint-catalog` reprova (era o que o One Piece Carddass fazia até
   2026-11-28). Exceção decidida pelo Fernando, jogo a jogo: os vintage em que
   nenhum set tem logo e o logo do jogo é a marca impressa levam o
   `game_<slug>.webp` em todo set, e o nome segue embaixo do tile. Os jogos da
   exceção, como estão no dado em 2026-11-30 (LOTR e WoW desde 2026-10-27; DBZ
   CCG desde 2026-11-02; Pokémon Carddass e Anime Collection desde 2026-11-30):
   - Naruto: `naruto` (cada linha com o logo da linha; os 7 sets do Narutimate
     Mission não têm logo e mostram o nome), `narutotc`, e os jogos de um set só
     `narutoboruto` e `narutocg`;
   - Dragon Ball: `dbc`, `dbsb`, `dbva`, `dbbw` (o logo do jogo de cada uma) e
     `dbz`;
   - `lotr`, `wow`, `hxh`, `mbc`, `fma`, `pcd` e `pcda`;
   - `cdm` (Carddass Masters): o logo é o da franquia (`set_cdm_<ip>.webp`),
     igual em todos os sets dela.

   Mostram o nome, e só viram exceção por decisão nova: One Piece Carddass
   (`opcd-`) e 2002 (`op2002-`), Gundam War (`gw`), Gundam Carddass (`gcd`) e as
   três linhas de Saint Seiya (`seiya`, `seiyatc`, `seiyacr`). Carta sem preço
   fica sem preço. Nome traduzido só
   com fonte citada, e marcado quando a tradução é nossa (os títulos de cena do
   Naruto). Set fan-made fica fora do catálogo (`skip: true` no snapshot, como o
   "Set 29" do Naruto CCG).
4. **Fonte com procedência.** O cabeçalho do sync diz de onde vem cada campo,
   a URL e a data da última conferência do que muda com o tempo (lojas, logos,
   categoria). O User-Agent identifica o Sleevu (`Sleevu (sleevu.app) catalog
   sync` nas APIs; `Mozilla/5.0 … Sleevu/1.0 (+sleevu.app)` nos sites de fã).
   Fonte que recusa acesso automatizado (403, desafio do Cloudflare) não entra
   no sync, e o bloqueio não se contorna.
5. **Fonte fora do ar não derruba o deploy; catálogo corrompido derruba.** Todo
   passo de sync no `deploy.yml` termina em `|| echo "… mantém o catálogo
   versionado"`, e o `lint-catalog` é o contrapeso que falha alto.
6. **Um jogo, um registro.** Comportamento por jogo mora nas tabelas que já
   existem (4.2). Um `if (game === "x")` novo só entra quando o comportamento
   não cabe em tabela nenhuma, e com o porquê no comentário.
7. **O nome do set é só o nome do set** (Fernando, 2026-11-02). Nada do jogo
   nem da linha na frente: eles já estão no cabeçalho, no logo, no chip e no
   endereço (`/games/naruto-ccg`), e o tile corta justo o fim do nome, que é
   a parte que diferencia os sets. Vale pra jogo moderno, vintage e linha:
   - é **"The Path to Hokage"**, não "Naruto CCG — The Path to Hokage"; "First
     Stage", não "Carddass — First Stage"; "本弾 第1弾「…」", não
     "カードダス本弾 第1弾「…」". O código oficial do set pode ficar quando é
     ele que separa sets de mesmo nome dentro do jogo (Miracle Battle: "DB01 —
     ブースターパック 第1弾", porque "ブースターパック 第1弾" existe em seis
     franquias);
   - nos modernos da família TCGCSV, o TCGplayer põe o jogo na frente dos
     grupos genéricos ("One Piece Promotion Cards", "Flesh and Blood: Promo
     Cards", "Yu-Gi-Oh! Tokens"): todo sync da família passa o nome do grupo
     por `nomeDoSet` ([scripts/lib/nome-do-set.mjs](../scripts/lib/nome-do-set.mjs)),
     que tira a marca, então grupo novo já entra limpo. Jogo novo da família
     entra no `NOMES_DO_JOGO` de lá;
   - fica como a fonte publica o nome em que a marca abre o **título de outra
     obra** (série, mangá, videogame, filme, evento) e sem ela perde o sentido:
     "Magic 2015", "Pokémon GO", "Digimon LIBERATOR", "Yu-Gi-Oh! GX Tag Force
     Promotional Cards", "Yu-Gi-Oh! Day Promos", "Lorcana Challenge Year 3",
     "LOTR Online Promos" (o jogo digital). Na família TCGCSV, essas exceções
     são o `TITULOS_COM_A_MARCA` do mesmo arquivo;
   - o nome é a **chave** do set e do endereço: dois sets do mesmo jogo não
     dividem nome. Quando uma linha tem nome igual a outra da mesma marca
     ("Promotional Cards" no Naruto 2002 e no CCG), o logo do set e a seção
     separam os dois;
   - nome em inglês de exibição (`VINTAGE_SET_EN`) pode levar a série quando
     é ela que separa os sets fora da página do jogo ("Narutimate Card Battle —
     Vol. 1"); dentro da seção da série, o `group<Jogo>Sets` tira o prefixo
     (`groupMbcSets`, `groupNarutoDataCarddass`);
   - no Naruto vintage (`naruto`, desde 2026-11-14) o `VINTAGE_SET_EN` é também
     o nome do CATÁLOGO: o `translate-naruto-names.mjs` grava o inglês no `set`
     e o japonês no `setJp`, como faz com o nome da carta. Então a tradução de
     set novo ali é chave de endereço e cai nas mesmas regras deste contrato
     (única no jogo, sem a linha na frente) — `tests/naruto-sets-en.test.mjs`;
   - quem trava: `tests/nome-do-set.test.mjs`, nos catálogos vintage (o nome
     sai dos nossos syncs) e nos da família TCGCSV (o nome gravado tem de ser o
     que o `nomeDoSet` devolve). Pokémon, Magic e Lorcana usam o nome oficial
     da fonte.
   Renomear set já publicado troca o endereço dele e o de todas as cartas: ver
   "Set renomeado" em 3.2.

## 2. Carta nova num set que já existe

Não há o que fazer: a carta entra no próximo build completo. O que pode
aparecer no passo "Lint dos catálogos" do deploy:

| Mensagem | Tipo | O que fazer |
|---|---|---|
| `N id(s) PUBLICADO(S) sumiram do catálogo` | erro, deploy barrado | a fonte tirou ou re-identificou cartas. Achar o motivo antes de tudo. O `--aceitar-mudanca-de-id` só entra com a lista de quem perde carta na mão |
| `N id(s) passaram a apontar pra OUTRA carta` | erro, deploy barrado | o mesmo: é o caso que troca a carta da pessoa por outra |
| `N id(s) o TCGplayer mudou de set` | aviso | nada: é o mesmo produto (exceção `ID_DE_PRODUTO`, item A5). Vale com o nome igual, ou com o mesmo número e o nome só ganhando/perdendo qualificador no fim (`… (Alternate Art)`) ou trocando um qualificador que só repete o número ou o nome de um dos sets (`Fury Rune (Vendetta)` → `Fury Rune (R01b)`, 2026-11-12); o espaço entre dois qualificadores não conta (`(Yellow)(Marvel)` → `(Yellow) (Marvel)`, 2026-11-13); o item da lista mostra o nome antigo e o novo. O passo seguinte do deploy grava o endereço antigo em `data/cartas-movidas.json` (301 pro set novo, ver `docs/SEO.md`) |
| `N id(s) mudaram de número` | aviso | conferir se é só formatação da fonte (`4/102` → `4`) |
| `N cartas < régua` ou `imagens X% (régua Y%)` | aviso | regressão da fonte? Conferir antes de rodar `--update-baseline` |

Carta que muda de set **numa PR** (correção de snapshot, como a #224 do Data
Carddass) não passa pelo deploy com o HEAD antigo: rodar
`node scripts/registra-cartas-movidas.mjs` antes de commitar o catálogo (ou
`--antes origin/main` depois do commit) e commitar o `data/cartas-movidas.json`
junto. Sem isso, o endereço antigo das cartas movidas dá 404.

## 3. Set novo

### 3.1 Como o set entra, por família de fonte

| Família | Jogos | Como o set novo entra | `setId` | Logo |
|---|---|---|---|---|
| TCGdex, com a TCGCSV no lançamento | Pokémon | pela TCGdex; no lançamento a TCGCSV antecipa (3.3) | o da TCGdex (o provisório é aposentado) | espelhado por `mirror-set-logos` (EN/PT) e `mirror-ja-set-logos` (JA, de-para curado, passo local) |
| API própria | Lorcana (Lorcast), Magic (Scryfall) | sozinho no sync | código oficial | Lorcana: curado em `data/lorcana/set-logos/`; Magic: símbolo espelhado |
| TCGCSV (espelho do TCGplayer) | One Piece, FAB, Gundam, DBFW, Dragon Ball Super Masters, Yu-Gi-Oh!, Digimon, Riftbound, Union Arena, Star Wars, Cyberpunk, Sorcery, Weiß Schwarz, Godzilla, Palworld, Final Fantasy, Grand Archive, hololive, Shadowverse: Evolve, Vanguard, `narutocg`, WoW, Rush of Ikorr | sozinho no sync (grupo novo da categoria) | abreviação do grupo; rename da fonte é re-fixado sozinho (`repinSetIdsRenomeados`) | vazio, salvo curadoria local (One Piece, FAB e Star Wars) |
| Site oficial do jogo, fora da TCGCSV | Marvel Hero Rush, Naruto Mythos, Naruto Kayou, Duel Masters | no sync, pelo produto, edição ou série que a fonte publica (Hero Rush e Duel Masters por produto; Mythos pelo trecho `S<set>E<edição>` do SKU; Kayou pela série pinada no `SERIES`, e o sync avisa das que não conhece) | montado no script, estável (código do produto, SKU ou série pinada) | vazio, salvo o arquivo local do Duel Masters |
| Fã (ou site oficial antigo), com snapshot em `data/vintage/` | Naruto (e as linhas dele), Naruto Boruto, Naruto Trading Cards, HxH, Dragon Ball (Carddass, Super Battle, Visual Adventure, Barcode Wars e o CCG da Score), LOTR, Harry Potter, Miracle Battle, Carddass Masters, Gundam Carddass, Gundam War, Saint Seiya (Carddass, Trading Collection e Crusade), Fullmetal Alchemist, Pokémon Carddass, Pokémon Carddass Anime Collection e os vintages do One Piece | quando a fonte publica e o snapshot não regride; set sem lista carta a carta não gera carta | fixo no script | curado ou vazio |
| Curadoria | JUMP | à mão em `data/jump/curated/` | — | — |

### 3.2 O que conferir quando um set novo aparece

- A tela de Sets mostra o set com **nome, data e X/Y**. O Y é o total oficial
  (`setTotal`) quando a fonte tem, senão a contagem do chunk. O nome é só o do
  set, sem o jogo ou a linha na frente (contrato 7).
- **Data do set na TCGCSV:** sempre pela `dataDoGrupo(g)` de
  [scripts/lib/sync-common.mjs](../scripts/lib/sync-common.mjs), nunca pelo
  `publishedOn` cru. Grupo sem data no TCGplayer vem com a hora em que a
  TCGCSV gerou o arquivo, e até 2026-12-10 ~80 grupos antigos apareciam todo
  dia como lançados ontem em /lancamentos e nos "Sets novos" da Busca. Sem
  data, o set fica fora de /lancamentos e vai pro fim do Ordenar por data;
  quando a data real tem fonte, ela entra no `DATA_FIXA` do sync (Final
  Fantasy, Grand Archive e WoW já têm). O
  `tests/tcgcsv-data-do-grupo.test.mjs` barra a leitura crua.
- **Set sem pin no Naruto Mythos** (2027-01-01): a fonte não dá a data, então
  o set novo entra sozinho com o nome dela e sem data, e o `lint-catalog` avisa
  no deploy e nos checks de toda PR até alguém pôr a chave (`S4E1`) no `SETS` do
  [scripts/sync-narutomythos.mjs](../scripts/sync-narutomythos.mjs), com nome e
  data do site oficial. Depois do pin, rodar o sync e commitar o catálogo junto:
  o teste do jogo reprova set pinado com nome ou data diferentes do `SETS`. É
  aviso e não erro porque o `setId` já é o definitivo e o snapshot do catálogo
  não roda o CI: o erro cairia na PR seguinte, que não tem culpa. Raridade nova
  também passa crua (o Set 3 trouxe `KIMONO`): entra no `RARIDADE` e na escada
  do [src/detail.js](../src/detail.js).
- **Set renomeado** (mudança de sync, ou a fonte trocou o nome): o slug de
  `/games/<jogo>/<set>` sai do nome, então o endereço do set e o das cartas
  mudam. O 301 cobre sozinho o nome que só GANHOU prefixo (`setRenomeado` em
  [functions/_lib/borda.js](../functions/_lib/borda.js)) e, desde 2026-11-10,
  o nome que mudou **na fonte**: o deploy compara o catálogo novo com o
  publicado e grava o endereço antigo em `data/sets-renomeados-auto.json`
  (vai no commit do snapshot; o porquê está em
  [scripts/lib/sets-renomeados.mjs](../scripts/lib/sets-renomeados.mjs)).
  Quando a renomeação vem **numa PR** (mudança de sync com o catálogo
  regravado), o deploy já encontra o nome novo no HEAD: rodar
  `node scripts/registra-cartas-movidas.mjs` antes de commitar o catálogo (ou
  `--antes origin/main` depois) e commitar o registro junto, como na carta
  que muda de set (seção 2). O que o registro automático não cobre entra à mão em
  [scripts/data/sets-renomeados.json](../scripts/data/sets-renomeados.json):
  rodar o prerender sem rede antes e depois da mudança, copiar pra `games`
  (`<endereço do jogo>: { <slug antigo>: <setId> }`) os slugs que sumiram de
  `data/game-pages/<jogo>.json` e, pra `set` (`<slug do /set/>: "<endereço
  do jogo>/<setId>"`), as chaves do `legado-sets.json` que passaram a levar a
  OUTRO set. Esse mapa do `/set/` de antes de 2026-09-30 é refeito a cada
  build com os nomes de hoje e dá o slug sem -2 ao primeiro jogo da lista:
  quando o One Piece virou "Promotion Cards", o `/set/promotion-cards` (os
  promos do Naruto) ia passar a levar pro One Piece. O prerender põe o de-para
  no mapa do jogo (campo `r`) e no `legado-sets.json`, e a borda responde 301
  no set, na variante `-en`, nas cartas e no link de compartilhar com o nome
  antigo. Foi assim com os 213 sets que perderam o prefixo em 2026-11-02 (197
  vintage e 16 grupos do TCGplayer). O `setId` que a tabela aponta pode sumir
  na fonte depois: em 16/12/2026 o TCGplayer juntou quatro grupos do Riftbound
  em "Bundles", e o `RWB` deixou de existir. Desde 2026-12-19 o deploy grava o
  endereço da tabela no mesmo `data/sets-renomeados-auto.json` (a chave fixada
  do `/set/` entra como `set/<slug>`) e o 301 segue a maioria das cartas, sem
  editar a tabela. Sem maioria, ou se as cartas saíram do catálogo, o
  `tests/nome-do-set.test.mjs` falha: aponte a tabela pro set de hoje, ou
  ponha `""` se o set se dividiu (o endereço leva à página do jogo).
- **Ordem das cartas no set** (2026-11-29): abrir o set com Ordenar → "Ordem
  do set". A régua é o `compareCardOrder` (`src/shared.js`): a série
  principal (número que começa com dígito) primeiro, depois as séries de
  letra pelo prefixo (H, RC, TG, GG, SV…), e número natural em todo o texto
  (BW9 < BW10 < BW100). Quando a letra é o **tipo** da carta e não uma série
  (忍-/術-/作- do Naruto, U-/CH-/C- do Gundam War), ou quando o mesmo número
  se repete por **cor** no set, a ordem alfabética não é a oficial: a linha
  ganha uma entrada em `ORDEM_DOS_TIPOS`, com a fonte da ordem no
  comentário. Sem fonte, não entra (fica a regra geral). A ordem em que a
  fonte do sync lista não serve de régua: o TCGdex lista em ordem de texto e
  o DBZ vem por raridade.
- **Nome em japonês com sobra de letras latinas**: o slug do set é o `setId`
  quando o nome tem kana ou kanji e o que sobra do nome é só ruído, isto é,
  4 ou mais caracteres sem nenhuma palavra (3 letras seguidas) e sem código
  (`30-db`, `29-4`, `2000`, `20th` viram `dbc-h30`, `dbc-h29`, `hxh-hb-jf00`,
  `dmbd-16`). Sobra com palavra (`naruto`, `seed-destiny`) ou com código
  (`as01-j-1`) fica como está. A regra mora em `baseDoEnderecoDoSet`
  ([scripts/lib/paginas-de-set.mjs](../scripts/lib/paginas-de-set.mjs)); os 52
  endereços que ela trocou em 2026-11-28 estão em `games` no
  `sets-renomeados.json`, e o `tests/endereco-set-pelo-codigo.test.mjs` trava a
  regra e os 301. Set novo com nome assim ganha o endereço pelo código desde o
  primeiro build, então não precisa de de-para.
- O set caiu na **categoria certa**. Lorcana, Naruto, HxH e DBC agrupam pelo
  `setId` (`group<Jogo>Sets` em [src/app.js](../src/app.js)); os modernos da
  Bandai (One Piece, Gundam, Fusion World, Dragon Ball Super Masters, Digimon,
  Union Arena e o `narutocg`), o Godzilla, o Palworld e o Vanguard (Bushiroad),
  o Final Fantasy (Square Enix), o Duel Masters (Takara Tomy), o Grand Archive,
  o hololive, o Shadowverse: Evolve, o Marvel Hero Rush e o Rush of Ikorr, na
  mesma forma, pelas regras de código do `SECOES_BANDAI`, no mesmo arquivo
  (Principais, Boosters extras, Decks, Cartas de evento, Promos). Um formato
  de código inédito cai em "outros" ("Promos e eventos", nos da Bandai):
  booster ou deck com código novo entra na regra do jogo, com o caso no
  `tests/sets-padrao.test.mjs`. Nos da Bandai, pre-release, release event e
  torneio de aniversário vão pra "Cartas de evento" pelo NOME
  (`EVENTO_BANDAI`), não pelo código.
- O set **entrou no cartão certo** (3.4): produto do lançamento ("<Set>
  Promos", "<Set> Trainer Gallery") vira chip dentro do cartão do set; set
  novo da série ("<Set> Vol. 2") ganha cartão próprio; **edição** do set
  ("<Set> (2nd Edition)") não ganha cartão nem chip, vai pro seletor
  "Edição" da página do set.
- **Filtros**: nada a fazer. As facetas (`GAME_FACETS` em
  [src/facets.js](../src/facets.js)) saem dos campos que o sync grava, e um
  valor inédito aparece sozinho no fim da lista.
- **Logo**: vazio é o certo quando o set não tem logo próprio. Quando tem, o
  arquivo vai em `data/<jogo>/set-logos/<setId>.webp`, no padrão dos logos
  ([LOGOS.md](LOGOS.md): recortado, sem véu, cabe em 960×320, até 60 KB,
  nítido em tela retina), gerado pelo `scripts/normaliza-logo.mjs`; o CI
  confere. Nos jogos com logo local (Lorcana, One Piece, FAB e Star Wars), o
  sync usa o arquivo que existe e não baixa por cima.
  - **Caçador semanal** (`scripts/cacar-logos-set.mjs`, workflow "Caça logos
    de set", segunda 10:40 UTC e Run workflow): procura logo pros sets sem logo
    do Lorcana (página do produto + Fandom), One Piece (Bandai, identidade pelo
    alt da imagem) e FAB (the-fab-cube por código ou nome), normaliza no padrão
    do jogo e **propõe numa PR** da branch `bot/logos-de-set`, com tabela de
    fontes e galeria (chip claro e fundo escuro). Nunca publica: quem decide é
    quem revisa. Logo recusado vai pra `scripts/data/logos-set-ignorar.json`
    com o motivo, senão volta na semana seguinte. Jogo cujo sync não tem a
    guarda "logo local vence" é pulado (o relatório diz), e o
    `tests/cacar-logos-set.test.mjs` trava o nome de arquivo e a guarda contra
    os syncs. Os demais jogos saem no relatório com o motivo de ficarem de fora.
  - Sem permissão do Actions pra abrir PR (Settings → Actions → General →
    "Allow GitHub Actions to create and approve pull requests", desligada por
    padrão), a rodada sobe a branch e abre uma issue com o link de um clique.
- **Nome em inglês** (set japonês do Pokémon e vintages): `JA_SET_EN` e
  `VINTAGE_SET_EN` no [src/nomes-sets.js](../src/nomes-sets.js), com a fonte
  verbatim (Bulbapedia no japonês). Os dois mapas saíram do `shared.js` em
  2026-10-08, então um nome novo não pesa no teto do núcleo (5.4); só as
  páginas que mostram nome de set carregam o arquivo. O que a F3 ainda não fez
  é gravar o nome em inglês no catálogo de todo jogo (o Naruto vintage já
  grava, contrato 7).
- **Preço**: aparece no build seguinte ao da listagem dos singles no
  TCGplayer. Set em pré-venda pode entrar sem preço.

### 3.3 Pokémon: o caminho do lançamento

Resumo do README ("Preço do Pokémon" e "Modelo de carregamento do Pokémon EN —
v1"):

- Grupo EN de era moderna, publicado há no máximo 90 dias, com pelo menos 20
  singles numerados e sem set nosso, entra **sozinho** pela TCGCSV, com
  `setId` provisório tirado do nome.
- Fora dessa janela, entra por **pin** (`enImport` em
  `data/tcgcsv-set-map.json`), que escolhe o `setId` (uma aposta no id que a
  TCGdex vai usar), o nome, a série e a data. O log do sync lista os candidatos
  a pin.
- Quando a TCGdex publica, o `retire-imported-sets` aposenta o provisório,
  grava o de-para, e a conta de quem marcou migra sozinha. Não há passo manual.
- Set japonês que a TCGdex não tem entra inteiro pela TCGCSV (ids
  `<CÓDIGO>-<número>-ja`). Código ambíguo precisa de apelido em `ja.alias`.
- Set japonês importado com id **escolhido por nós** entra em `jaImport`, no
  `data/tcgcsv-set-map.json`: é o pin que deixa o `retire-imported-sets`
  aposentá-lo. Sem ele, o set fica em dobro quando a TCGdex publicar, como o
  `svpj` ficou ao lado do `SV-P` até 25/12/2026. O par é pela foto do TCGplayer,
  então só funciona enquanto a TCGdex não tem arte própria do set.
- Nove sets que temos com o código do TCGplayer a TCGdex lista com outro, ainda
  sem nenhuma carta (conferido em 25/12/2026): `XY-Bx`/`XY-By` (`XY1a`/`XY1b`),
  `XY5-Bg`/`XY5-Bt` (`XY5a`/`XY5b`), `XY8-Bb`/`XY8-Br` (`XY8a`/`XY8b`),
  `XY11-Bb`/`XY11-Br` (`XY11a`/`XY11b`) e `smP2` (`SMP2`). Se ela publicar as
  cartas, os nove passam a aparecer em dobro.
- Produto que o TCGplayer guarda com o número de **outra** carta vai em
  `ja.produtos` (`productId` → id da carta certa). A Taipei's Pikachu está no
  grupo japonês com o 057 da Penny, que por isso aparecia a US$ 119.
- Set japonês que já temos e o TCGplayer não numera (1996–2001) casa carta a
  carta pelo `productId`, em `data/tcgcsv-ja-produtos.json`. Antes de gravar um
  par novo, olhar a foto: o nome impresso tem de ser o da carta. Foto com marca
  d'água sobre a arte não vai pro site: o par entra só pelo preço, com o número
  em `semFoto` (é o caso de PMCG1, PMCG3, PMCG4, neo1, neo2 e neo4 inteiros, que
  usam a imagem curada, no item seguinte). Tiragem diferente é outro grupo: o
  "Expansion Pack (No Rarity)" não é o nosso PMCG1.
- Carta de Pokémon que nenhuma fonte tem aceita imagem curada, em
  `assets/cards/pokemon/<id>.webp` (procedência no README de lá). Ela só preenche
  o vazio: o scan da TCGdex ou da Bulbapedia, quando sair, passa na frente. O
  endereço do TCGplayer não conta como imagem da fonte: em set importado de lá ele
  pode estar gravado na carta sem a foto existir (o `SVM` inteiro).
- Carta japonesa não herda nada da inglesa pelo número, nem a imagem nem o preço.
  `neo1` a `neo4` têm o mesmo `setId` nos dois idiomas e numeração própria em cada
  um. Quem herda a cotação é só a em português (`basePricingId`), que é a mesma
  carta traduzida.
- Set em inglês que já temos e não casa pelo nome do grupo (McDonald's, Trainer
  Kits, energias, promos soltas) casa do mesmo jeito, em
  `data/tcgcsv-en-produtos.json`. Três cuidados: as duas metades de um Trainer
  Kit dividem o grupo e a numeração, então o produto certo é o da metade; o
  TCGplayer tem produto cuja "foto" é o cartaz "Image Coming Soon" (vai em
  `semFoto`, que guarda só o preço); e set que já aparece pela pokemontcg.io não
  entra, porque a foto daqui passaria na frente de uma maior.
- O nome das cartas japonesas de 1996 a 2001 vem traduzido por máquina na TCGdex
  (奇妙な no lugar de ナゾノクサ). O nome impresso mora em
  `scripts/data/pokemon-ja-nomes.json`, uma linha por carta, e o `enrich-ja` o
  aplica por cima da fonte em todo build completo: corrigir no chunk não dura até
  o dia seguinte. Nome novo só entra conferido na foto da carta ou no título do
  anúncio dela, com a Pokédex junto. O mesmo arquivo corrige número errado
  (`numero`). O id da carta não muda nunca.

### 3.4 A página de Sets: o padrão de todo jogo

A página de Sets (`/games/<jogo>`) tem **um visual só**, o do Pokémon e do
Magic. Ele vale em todo jogo e em toda linha desde 2026-10-09 (antes, 13 jogos
e as linhas vintage ficavam sem ele). Jogo ou linha nova já nasce assim; não
há o que ligar. São quatro peças, todas no
[src/app.js](../src/app.js), num caminho só
(`getViewItems` → `aninhaPorNome` → `agrupaSetsDoJogo` → `vitrineDoTopo` →
`ordenaSets`):

1. **Produtos do lançamento dentro do cartão do set** (`aninhaPorNome`). O
   pai de um set é o set de nome mais longo que é prefixo do nome dele
   (seguido de espaço ou dois-pontos), lançado a até 400 dias. "Paramount War
   Pre-Release Cards" vira o chip "Pre-Release Cards" no cartão do Paramount
   War. Não viram chip:
   - o **volume seguinte**: o que sobra do nome é só número ("Vol. 2", "2",
     "II", "2019", "第1章");
   - **deck/caixa** (`setKind: "deck"`), que tem seção própria;
   - a **edição** do set (abaixo);
   - nos **jogos da Bandai** (`SECOES_BANDAI`), nada: o cartão do set não
     leva chip (2026-11-12). Pre-release, release event e torneio de
     aniversário viram set próprio na seção "Cartas de evento"; o resto
     (Alternate Art Reprints do Fusion World) vai pela regra do código.

   O chip sai do nome de exibição (o inglês dos vintages japoneses), sem o
   separador e sem os parênteses.

   **Pai declarado** (2026-12-08): quando a fonte diz o pai, ele vale antes
   do nome. O sync grava na carta `setParent` (código do pai), o
   `setManifestMeta` leva como `parent` no manifest e a tela lê como
   `parentId`. Hoje só o Magic tem (o `parent_set_code` do Scryfall, em
   `paiDosSets` no [scripts/sync-magic.mjs](../scripts/sync-magic.mjs)). Pelo
   nome, 42 produtos do Magic ficavam em cartão solto, como o "Tales of
   Middle-earth Commander", que não começa com "The Lord of the Rings: Tales
   of Middle-earth". O pai declarado vale quando o set saiu até 400 dias dele
   ou quando o nome confirma. O "Prismatic Pride" (2026), que o Scryfall
   pendura no "Unknown Event" de 2023, continua com cartão. O rótulo do chip
   tira do nome o que ele tem do set do cartão: o nome inteiro na frente, o
   fim dele ("Neon Dynasty Commander" ← "Kamigawa: Neon Dynasty" =
   "Commander") ou o começo em comum ("Strixhaven Mystical Archive" =
   "Mystical Archive"). Sem nada disso, o chip leva o nome inteiro ("The Big
   Score"). Jogo novo com o pai na fonte só precisa gravar `setParent` no
   sync.

   **Edição do set** (2026-11-12, regra de todo jogo): o MESMO set impresso
   de novo — "BP01: Dawn of Palpagos (2nd Edition)" no Palworld, "Metal
   Raiders (Worldwide English)" e "…Movie Pack: Gold Edition" no Yu-Gi-Oh!.
   Não vira chip nem cartão: vai pro `edicoes` do set original (sem a janela
   de 400 dias) e aparece num seletor **"Edição"** no título do cartão
   "Visão geral" da página do set (`edicoesDoSet` no
   [src/detail.js](../src/detail.js)), no original e em cada edição, pra ir
   e voltar. A régua é uma só, `edicaoDoSet` no
   [src/nomes-sets.js](../src/nomes-sets.js): nome "<original><separador>
   <edição>" com edição numerada (1st…), Unlimited, Revised, Gold, Secret ou
   Worldwide English, e o original existindo no catálogo na mesma língua.
   "Special/Deluxe/Advanced Edition" (caixas de promo do Yu-Gi-Oh!) e "Super
   Pre-Release Edition" (evento) não são edição. Jogo novo com edição já
   nasce assim; grafia de edição inédita entra na régua, com o caso no
   `tests/sets-padrao.test.mjs`.
2. **Seções do jogo** (`agrupaSetsDoJogo`). É o único lugar que escolhe o
   agrupamento:
   - Pokémon por série;
   - Magic por ano, mais a seção de eventos e coleções especiais;
   - jogo com `group<Jogo>Sets` próprio pelas seções dele;
   - os modernos da Bandai (o Dragon Ball Super Masters entre eles), o Godzilla, o Palworld, o Final Fantasy, o Vanguard, o Grand Archive, o hololive, o Duel Masters, o Shadowverse: Evolve, o Marvel Hero Rush e o Rush of Ikorr (`SECOES_BANDAI`) no formato do One Piece:
     Principais (a coleção numerada), Boosters extras e especiais, Decks
     iniciais, Cartas de evento (2026-11-12, pelo nome) e Promos e eventos,
     pelo código do set (2026-11-11);
   - linha vintage em ordem de lançamento;
   - o resto por ano.

   Agrupador novo entra no mapa `porJogo` e monta os cabeçalhos com
   `cabecalhoDeSecao(chave, n)`. Nunca é um `return` direto no
   `getViewItems`: o `tests/sets-padrao.test.mjs` barra os dois casos.
3. **Topo da Vitrine** (`vitrineDoTopo`), só na lista inteira (sem busca). Mora
   fora da grade, na caixa `#setsTopo`, **acima** da linha do contador, do
   Ordenar e da Visualização (`pintaTopo`, 2026-11-14) — o mesmo lugar do
   "Sobre" dos vintage (3.5). Nos dois, a linha de filtros fica embaixo do
   topo:
   - o **destaque** é o set principal mais novo já lançado. Não disputam as
     seções de promo, deck, raid e eventos (`SECOES_FORA_DO_DESTAQUE`); a de
     boosters extras disputa, porque é lançamento (o Extra Booster do One
     Piece, o EX do Digimon). Também não disputa o
     nome que não é lançamento (`NAO_DESTAQUE`: promo, energia, kit, deck
     inicial, pré-release, evento, caixa);
   - **ao lado**, até dois "Em breve" (lançamento no futuro) e, se faltar,
     os outros recentes;
   - jogo parado há mais de um ano (vintage) mostra "Último set" e
     "Anteriores", com a data na precisão que o catálogo tem ("outubro de
     2002", sem dia inventado);
   - jogo vintage **com "Sobre"** (3.5) não tem destaque: o topo é a
     história do jogo;
   - sem nenhum set com data (Miracle Battle), não há destaque.

   O "Continue completando" (sets começados, abaixo do destaque) saiu em
   2026-11-14, a pedido: era informação a mais. O lugar dele é o Ordenar.
4. **Ordenar** (`ordenaSets`, 2026-11-14), ao lado da Visualização, guardado
   em `tcg-sets-ordem` (vale em todo jogo). O **padrão** é a lista nas seções
   do jogo (item 2). As outras ordens tiram as seções e põem os sets numa
   lista só: **Progresso: mais completos primeiro** (o progresso do cartão,
   com as cartas em outra língua somando; sem carta no fim), Lançamento (mais
   recentes ou mais antigos), Nome e Valor. "Progresso" some do menu sem
   carta no jogo e "Valor" no modo colecionador (`ordemDosSets`). O menu é o
   do `src/ordenar.js`; as opções são de set e moram no `sets.html`.

O cartão do set é o mesmo em todos (`createSetCard`): logo, ou o nome do set
quando não há logo (política de logo); data; "N cartas" pra quem não tem
coleção no jogo e "X/Y · %" pra quem tem; tendência e valor quando há preço.

**Limite conhecido:** sequência com nome próprio, lançada a até 400 dias, vira
chip do primeiro set. Exemplos: "Legendary Duelists: Ancient Millennium" no
Yu-Gi-Oh! e "BanG Dream! Girls Band Party!" no Weiß, uns 6 casos em ~1.400
sets fora do Magic e do Pokémon (medido em 2026-10-09). O chip continua
levando ao set. Apertar a janela mudaria o Pokémon e o Magic, que são a
referência.

### 3.5 O "Sobre" do jogo vintage

Jogo que morreu ganha, no topo da página dele, o **"Sobre"**: logo, nome
oficial e o original, um resumo, a ficha (lançamento, encerramento,
fabricante, licença, origem, distribuição…), a história e a linha do tempo,
com as fontes. É o princípio do Sleevu de trazer de volta à vida os TCGs
mortos e esquecidos (ver o [ROADMAP.md](../ROADMAP.md)): quem chega pelo
Google ou por uma IA precisa saber o que o jogo foi antes de ver a lista de
cartas. Os modernos não têm o bloco: estão vivos, e o lançamento diz mais.
Começou pelo Dragon Ball Carddass e, no mesmo dia (2026-11-12), chegou aos 16
vintage. **Jogo ou linha vintage nova entra no registro já com o "Sobre"**: o
teste barra vintage sem ele.

- **Texto:** `data/sobre/<url do jogo>.json`, os três idiomas no mesmo
  arquivo. Todo campo de texto é string (vale pros três) ou `{ pt, en, es }`.
  Só fato com fonte: a fonte vai em `fontes` e aparece no pé da história. O
  que as fontes não confirmam fica de fora (não se arredonda data nem número).
- **Desenho:** um arquivo só, `src/sobre-jogo.js`, usado pela borda
  (`functions/games/[[path]].js` põe o bloco em pt no HTML, mais o JSON-LD
  `Game` e o resumo como descrição) e pelo navegador (o `app.js` redesenha no
  idioma da pessoa, com a linha do tempo linkando os sets pelo `setId`).
- **Jogo novo no "Sobre":** o JSON + o endereço em `COM_SOBRE` no
  `src/sobre-jogo.js`. O `tests/sobre-jogo.test.mjs` confere a lista contra os
  arquivos, os campos obrigatórios nos três idiomas, o tamanho do resumo (é a
  descrição do Google) e que todo `set` da linha do tempo existe no catálogo.
- **O molde é o Dragon Ball Carddass.** A cápsula de cima tem de caber na
  altura dela, e o corpo aberto não vira artigo. Tetos (por idioma, travados
  no mesmo teste; é o pior caso do DBC com folga pequena):

  | Campo | Teto |
  |---|---|
  | Resumo | 70 a 160 caracteres |
  | Nome / nome original / romaji | 40 / 24 / 32 |
  | Etiquetas | até 3, com até 12 cada |
  | Ficha | até 6 fatos (duas linhas de três), valor com até 50 |
  | História | 2 a 4 parágrafos, até 520 cada e 1.900 no total |
  | Linha do tempo | 5 a 12 marcos, até 80 cada |
  | Fontes | 1 a 6 |

  Texto que não cabe se corta, não se espreme: o que sobra é assunto pra um
  post do blog, não pro "Sobre". Subir um teto é decisão do Fernando.
- **Layout:** o "Saber mais" fica no canto de cima do cartão, na altura do
  título (no celular, no pé, na largura toda); a história e a linha do tempo
  nascem fechadas e, abertas, têm a mesma altura.

### 3.6 A página Vintage

Jogo que saiu de linha não entra na grade "Jogos" (`hub.html`, só os que
estão em atividade): entra na **página Vintage** (`/vintage`, `vintage.html`
+ `src/vintage.js`, desde 2026-11-12), que tem item próprio no menu. O
acervo cresce rápido e cada jogo tem começo e fim, então a página é uma
**linha do tempo**: uma linha por jogo, com a barra do lançamento ao
encerramento numa régua de anos comum. Em cima, na linha dos filtros, o
seletor de **marca** (Dragon Ball, Naruto…; um campo que abre um painel, e
não uma fileira de chips, pra ocupar o mesmo espaço com 11 marcas ou com
50): escolhida uma, a página vira a história da marca em cartas, com o
resumo de cada jogo (o do "Sobre") e o jogo que continua hoje. Há também a
visão agrupada por marca e a grade de logos. Em todas, a linha inteira é o
link do jogo: Vintage > jogo, os mesmos dois cliques de Jogos > jogo.

- **A lista é HTML**, como no hub (o link não depende do JS e o buscador lê
  tudo). **Jogo vintage novo: uma linha no `vintage.html`, na posição da
  data de lançamento**, com:
  - `data-inicio` e `data-fim`: o `periodo` do "Sobre" do jogo (3.5), que é
    a data com fonte. Mês quando a fonte dá (`1999-11`), senão só o ano;
  - `data-pais`: `jp` ou `us` (a bandeira; país novo pede o símbolo no
    `<svg class="vt-simbolos">`);
  - `data-marcas`: a franquia, ou as franquias separadas por espaço quando
    o jogo junta várias (leva a etiqueta "Várias marcas"). O slug tem de
    estar em `MARCAS` no `src/vintage.js`; marca nova entra lá com o nome e,
    se o Sleevu tem o jogo dela em atividade, o `hoje`;
  - o nome, o logo e os anos iguais aos do registro (`functions/_lib/jogos.js`).
- **Jogo em atividade novo** sobe o `PRIMEIRO_VINTAGE` do `src/game.js` (é
  por ele que o menu acende "Vintage" na tela de um jogo que saiu de
  linha).
- **No celular** não há aba Vintage (a barra logada já tem seis): a faixa
  "Em atividade | Vintage" no topo das duas páginas faz a troca, e as duas
  acendem a aba Jogos.
- **Sets e cartas de cada jogo** vêm de `data/game-pages/contagem.json`, que
  o `prerender-catalog.mjs` escreve no deploy. Em desenvolvimento o arquivo
  não existe e a página fica sem esses números.
- Quem trava: `tests/vintage.test.mjs` (cada linha contra o registro e o
  "Sobre", a ordem, as marcas, a régua) e `tests/games-url.test.mjs` (todo
  endereço tem porta em uma das duas páginas, e na certa).

## 4. Linha ou jogo novo

### 4.1 A ficha: decidir antes de escrever código

Parte destas decisões é do Fernando (linha ou jogo, cor, logo, posição no
hub). A ficha preenchida vai na descrição da PR.

- **Linha ou jogo? Regra do Fernando desde 2026-11-13: cada jogo é um jogo.**
  Jogo antigo de uma marca que já tem slug entra como **slug próprio**, como
  os outros jogos do site, com chip, cor e contagem dele. Fica no mesmo jogo
  só o que é **parte do mesmo jogo**: os quatro títulos do arcade Data
  Carddass, uma IP nova dentro do Carddass Masters. O primeiro a seguir a
  regra foi o Naruto Boruto Card Game (`narutoboruto`), que na primeira
  versão da PR era a linha `nrt-nb` do `naruto`. As linhas publicadas antes
  disso (as do `naruto` e as do `onepiece`) seguem como estão até ele dizer
  quais viram jogo; o parágrafo abaixo descreve esses precedentes.
- **Como era (precedentes até 2026-11-12):** virava **linha** (`GAME_LINES`,
  `?line=`) quando já existe um slug que é a **marca**: as vintages do One
  Piece e do Naruto são linhas de `onepiece` e `naruto`. Vira **slug próprio**
  quando o slug existente é um **jogo específico** (o `dbc`, Carddass de Dragon
  Ball, não é linha do `dbfw`, que é o Fusion World), quando não há slug da
  marca, ou quando o jogo é um **crossover** de várias marcas: o Miracle Battle
  Carddass foi linha de `onepiece`, `naruto` e `hxh` até 2026-10-01 e virou o
  `mbc`, com uma seção por série. Linha soma na conta da marca; slug tem chip,
  cor e contagem próprios. Desfazer a escolha custa caro, porque os ids ficam:
  o `mbc` manteve os ids antigos (`op-mb-`…), precisou de uma migração da
  coleção no cliente (`src/migra-mbc.js`), de 301 dos endereços de linha e de
  uma exceção no lint (`MUDOU_DE_JOGO`).
- **Uma linha ou uma por título?** Títulos em sequência da MESMA plataforma
  são **uma linha com seções**, como as eras de um jogo: o arcade Data
  Carddass do Naruto teve Card Battle, Mission, Formation e Cross, e é a linha
  `nrt-dc` com uma seção por título (PR #134, 2026-09-30). Cada título pode ter
  prefixo de id próprio: a linha lista todos em `prefixes` no `GAME_LINES`, e
  um `group<…>` no `app.js` monta as seções (item B16). O mesmo vale pras
  séries de uma linha só: o Gundam Carddass (`gcd`, 2026-11-10) tem um prefixo
  e uma seção por série (World, 外伝, 戦国伝…), tirada do código do set. Ele
  entrou como linha do `gundam` e virou jogo no mesmo dia (`gcd`), pelo mesmo
  caminho do `mbc` (`src/migra-mbc.js`, `MUDOU_DE_JOGO`, `LINHAS_VIRARAM_JOGO`). O
  NARUTO CARD GAME de 2027 (`narutocg`, 2026-11-11) fez o mesmo caminho saindo
  de uma linha COM preço: o sync novo herda as cartas e o preço do catálogo
  antigo na 1ª rodada e as tira de lá, e o histórico de preço herda as séries
  do acervo antigo (`HERDA` em `scripts/lib/price-history-retention.mjs`), em
  vez de zerar o gráfico. Se uma linha já
  publicada virar seção de outra, o `?line=` antigo entra em `LINE_ALIASES`
  (shared.js), pra favoritos e links seguirem abrindo.
- **slug**: minúsculo, `[a-z0-9]+`, curto (`unionarena`, `dbc`). Vai pra URL
  (`?game=`), pro banco e pras chaves do localStorage
  (`tcg-collector-<slug>-…`).
- **Nome completo** e **rótulo curto** do chip ("Star Wars: Unlimited" e
  "Star Wars").
- **Prefixo de id**: ver 1.1 e o comando da 7.3.
- **Fonte e família** (3.1). Na TCGCSV, anotar a categoria e a `tcgLine`: o
  prefixo do slug na URL de produto da própria TCGCSV é a linha do TCGplayer.
- **Nome dos sets** (contrato 7): o nome que o set tem, sem o jogo ou a linha
  na frente. Se dois sets do jogo têm o mesmo nome, o que os separa (código
  impresso, franquia) e onde isso aparece. Jogo vintage entra na trava do
  `tests/nome-do-set.test.mjs` (`NOMES_DO_JOGO`).
- **Durabilidade**: no padrão FAB, o `cards.js` inteiro é versionado e os
  chunks saem no build. Perto do teto de **25 MiB por arquivo** do Pages, vale o
  padrão Magic/YGO: chunks versionados e monólito fora do git e do deploy
  (`.gitignore` e o passo "Remove arquivos" do `deploy.yml`). O YGO foi pra esse
  padrão com 22 MB. Fonte de fã usa snapshot versionado em
  `data/vintage/<fonte>.json`.
- **Preço**: slots `u`/`uf` (USD normal e foil) e `e` (EUR), variantes em ordem
  canônica. Jogo vintage fica sem preço.
- **Imagem**: host e resolução (largura útil de pelo menos 440 px). A moldura
  63/88 resolve a proporção na exibição (README, "Imagem de carta: contrato pra
  jogo novo"). Host novo é o item C16.
- **Lojas** (`MARKETS`): Liga e MYP (BR), `tcgLine`/`usText` (EUA), `cm`
  (Cardmarket). Cada URL é aberta e conferida no dia, com a data no comentário,
  como no Union Arena ("sem loja BR, conferido em 07/08/2026").
- **Cor**: mesma IP = mesma cor (Fernando, 14/11/2026). Jogo de uma franquia
  que já está no site usa a cor do jogo MODERNO dela (Dragon Ball = a do
  Fusion World, Naruto = a do Naruto Card Game, Gundam = a do Gundam Card
  Game); sem jogo moderno, a dos outros vintage da marca (Saint Seiya = a do
  Carddass). No `GAME_COLOR` ele repete o hex do jogo-cabeça, e no CSS entra
  no seletor do accent dele, sem bloco próprio. Franquia nova ganha cor própria: contraste AA com texto
  preto ou branco (o `textOnColor` escolhe o melhor) e pelo menos 65 de
  distância RGB do vizinho mais próximo de OUTRA franquia (a régua que o ouro
  do Riftbound fixou). Crossover e jogo de várias IPs (Carddass Masters,
  Miracle Battle, Weiß, Union Arena) têm cor própria.
- **Logo do jogo e posição no hub**: logo em `assets/games/game_<slug>.webp`,
  no padrão dos logos ([LOGOS.md](LOGOS.md)), com a procedência no
  [assets/games/README.md](../assets/games/README.md).
  Sem logo, o tile mostra o nome. A ordem da grade moderna do hub é escolha do
  Fernando, em fileiras de 4 (a de 14/11/2026, com 20 jogos, está no comentário
  da grade no `hub.html`); abaixo dela fica a seção "Outros TCGs", em tiles
  menores, pros jogos de menor porte. A posição do jogo novo (grade ou Outros,
  e onde) se pergunta, não vai pro fim por padrão. As duas primeiras fileiras carregam o logo sem `loading="lazy"`.
  Jogo vintage não entra no hub: entra na página Vintage (3.6), na posição
  da data de lançamento.
- **Orçamento** (5.3 e 5.4): arquivos no deploy e bytes no `shared.js` e no
  CSS. Se não cabe, o jogo espera a fase que abre espaço. O teto não sobe por
  reflexo (cabeçalho do [scripts/check-size.mjs](../scripts/check-size.mjs)).

Modelo pra descrição da PR:

```text
Ficha do jogo — <Nome completo> (`<slug>`)
- Linha ou jogo: <slug próprio | linha `<linha>` de `<slug>`> — <porquê>
- Rótulo curto (chip): <…>
- Prefixo de id: `<prefixo>-` (7.3: livre)
- Fonte: <TCGCSV cat. N | API <nome> | fã: <site>, snapshot data/vintage/<x>.json | curadoria> — conferida em <data>
- Nome dos sets: <como a fonte publica | montado no sync: <regra>> — sem o jogo na frente (contrato 7); homônimos: <nenhum | separados por …>
- Durabilidade: <padrão FAB | padrão Magic | snapshot>
- Preço: <u/uf/e de <fonte> | sem preço>
- Imagem: <host>, <largura> px — host novo? <não | sim (C16)>
- Lojas: BR <…|nenhuma, conferido em <data>> · EUA <tcgLine/usText> · EU <cm|—>
- Cor: <hex> — <x>:1 com texto <preto|branco>; vizinho mais próximo <jogo>, a <d> RGB
- Logo: <arquivo | sem logo, tile em texto> · posição no hub: <…>
- Orçamento: <n> sets ≈ <3n + 40> arquivos (último deploy: <total> de 19.000);
  shared.js +<b> B gz, CSS +<b> B gz (folga depois: <…>)
- Migração: supabase/migrations/<arquivo>.sql (aplicar em ordem de nome)
```

### 4.2 Checklist

A ordem das letras é a ordem dos commits (4.5). "Se faltar" diz o que
acontece. "Trava hoje" diz quem pega o esquecimento; **—** quer dizer que
ninguém pega e o erro vai calado pro ar. Itens com condição ("só vintage")
valem só nesse caso.

**A. Fonte e dados** (commit 1)

| # | Onde | O que entra | Se faltar | Trava hoje |
|---|---|---|---|---|
| A1 | `scripts/sync-<slug>.mjs` | o sync, a partir do modelo da família: [sync-unionarena.mjs](../scripts/sync-unionarena.mjs) (TCGCSV), [sync-dbc-carddass.mjs](../scripts/sync-dbc-carddass.mjs) (fã com snapshot). Grava por `writeGameCatalog` e preserva carta sumida | — | — |
| A2 | `tests/<slug>*.test.mjs` | parse e atribuição de id com fixture, sem rede; obrigatório quando o sync tem lógica própria | regressão de parse ou de id passa | — |
| A3 | `data/<slug>/` (e `data/vintage/<fonte>.json`) | rodar o sync e versionar o que o `.gitignore` deixa | dev e build rápido sem catálogo | guarda C15 |
| A4 | `data/catalog-baseline.json` | `node scripts/lint-catalog.mjs --update-baseline` e commitar **só a linha do jogo novo** | sem régua, catálogo zerado desse jogo não barra o deploy | — |
| A5 | `scripts/lib/id-stability.mjs` (`ID_DE_PRODUTO`) | formato do id, se ele é `productId` do TCGplayer | quando o TCGplayer mudar uma carta de grupo, o lint derruba o deploy agendado (foi o que criou a exceção, com Gundam e FAB, em 26/09/2026) | lint, mas tarde |
| A6 | `scripts/lint-catalog.mjs` (`GAMES`) | slug e dataDir | jogo fora da checagem de integridade e da régua | — |
| A7 | vintage: `tests/nome-do-set.test.mjs` (`NOMES_DO_JOGO`); TCGCSV: `scripts/lib/nome-do-set.mjs` (`NOMES_DO_JOGO`, e `set: nomeDoSet("<slug>", g.name)` no sync) | os nomes do jogo e da linha (em latim e em japonês) que não podem abrir nome de set | o jogo na frente do set passa calado (contrato 7) | o próprio teste, depois de registrado |

**B. Registro no front** (commit 2)

| # | Onde | O que entra | Se faltar | Trava hoje |
|---|---|---|---|---|
| B1 | `src/game.js` (`GAMES`) | slug, nome completo, dataDir | `?game=<slug>` rejeitado, a página cai no Pokémon | — |
| B2 | `src/game.js` (`IMG_HOST`) | só se o host de imagem não tem preconnect no HTML | imagem começa mais tarde (LCP) | — |
| B3 | `src/shared.js` (`DATA_GAMES`) | o slug (o dataDir sai dele, `data/<slug>/`, desde 2026-11-11) | `normalizeGame` devolve "pokemon" e `gameDataDir` devolve `data/`: as páginas pessoais não carregam o jogo | — |
| B4 | `src/shared.js` (`GAME_COLOR`) | a cor (ficha) | etiqueta na cor do Pokémon | — |
| B5 | `src/i18n.js` (`filter.game<Slug>` em pt, en e es: o slug com a inicial maiúscula, `filter.gamePalworld`) e, só se o nome é composto, `src/shared.js` (`GAME_LABEL_KEY`, como `filter.gameOnePiece`) | rótulo curto; desde 2026-11-11 o `gameLabel` deriva a chave do slug | a chave crua no lugar do rótulo | `tests/rotulo-jogo.test.mjs` (todo jogo do `DATA_GAMES` com a chave nos três idiomas) |
| B6 | `src/lojas.js` (`MARKETS`) | lojas da ficha; `noTcgplayer` quando o TCGplayer não tem o jogo | links da carta vão pra LigaPokémon e pro TCGplayer do Pokémon | — |
| B7 | `src/shared.js` (`EXPLORE_SUBNAV`) | só se o jogo tem artista | sem aba Artistas (o padrão é o mínimo seguro) | — |
| B8 | `src/shared.js` (`VINTAGE_ID_PREFIX`), `src/explore.js` (`VINTAGE_GAMES`), `filter.vintageHint` | só vintage | cartas fora do filtro Vintage | — |
| B9 | `src/shared.js` (`GAME_LINES`), `sets.category.*`, tile no hub | só linha | linha sem página própria | — |
| B10 | `styles.css` (`[data-game-accent="<slug>"]`) | bloco do escuro e do claro; no claro, os dois seletores (no `<html>` e de descendente, que o tile do hub usa) | página e tile no vermelho do Pokémon, que é o accent base | — |
| B11 | `src/app.js` (`GAME_LOGO`) e `src/admin.js` (`KIT_LOGO`) | arquivo do logo, ou `""` sem logo | sem logo no lugar do set e no kit | — |
| B12 | `src/binders.js` (`PREFIXO_JOGO`) e `src/card-rescue.js` (`ID_PREFIX_GAME`) | o prefixo de id | carta do jogo no binder sem jogo atribuído ("Tenho" e preço manual olham a coleção errada); link de carta resolve em duas ondas | — |
| B13 | `src/backup-import.js` (`mapCsvGame`) e `tests/csv-import.test.mjs` | o nome do jogo como Collectr e TCGplayer escrevem | import de CSV tenta todos os jogos (mais lento; pode casar carta homônima de outro jogo) | — |
| B14 | `src/portfolio.js` (`csvGameName`) | nada: o nome no CSV do Portfólio sai do `GAMES` do `game.js` desde 2026-09-30 (o `CSV_GAME_LEGACY` só guarda a grafia antiga do Naruto e do HxH) | — | — |
| B15 | `hub.html` (em atividade) ou `vintage.html` (vintage, 3.6) | em atividade: tile na grade, com a posição da ficha; vintage: a linha, com período, país e marcas; nos dois, `href="/games/<endereço>"` e `data-game="<slug>"` (desde 2026-09-30) | jogo sem porta de entrada | `games-url.test.mjs` (todo endereço tem porta, na página certa) e `vintage.test.mjs` |
| B16 | opcionais: `src/facets.js`, `src/detail.js` (`RARITY_LISTED_GAMES`), `src/app.js` (`group<Jogo>Sets`, registrado no `agrupaSetsDoJogo` — padrão da página de Sets em 3.4), `src/deck-rules.js` | filtros, agrupamento e regras de deck próprios | tudo genérico (funciona) | `tests/sets-padrao.test.mjs` (agrupador fora do padrão) |
| B17 | `src/game.js` (`URL_DOS_JOGOS`) | a cópia do C17: `[endereço, slug, linha, prefixos]` | a tela do jogo em `/games/<endereço>` não sabe qual jogo abrir e cai no da sessão | `games-url.test.mjs` (a cópia bate com o C17) |
| B18 | `src/scan.js` (`extrair`, `FORMATOS`, `PISTAS`) e `tests/scan-cobertura.test.mjs` (`JOGOS`) | o formato do código que a carta imprime e a pista do rodapé (o © que só ela tem); no teste, a taxa mínima — ou `semCodigo` com o motivo, quando a carta não imprime um código que a identifique (`linhaSemCodigo`, pra linha vintage dentro de um jogo que tem código) | o scanner não acha a carta do jogo, ou acha a de outro jogo (em 10/11/2026: 89 % do Weiss sem candidato, e SWU e Harry Potter filtrados pra Pokémon) | `tests/scan-cobertura.test.mjs` (jogo do `DATA_GAMES` sem declaração quebra; taxa abaixo do mínimo quebra) |

**C. Borda, build e deploy** (commit 2)

| # | Onde | O que entra | Se faltar | Trava hoje |
|---|---|---|---|---|
| C1 | `functions/api/search.js` (`GAMES`) | slug | `/api/search?game=<slug>` responde 400 | — |
| C2 | `functions/api/collection.js` (`GAMES`) | slug | a borda ignora o jogo, e quem também tem carta de outro jogo **não vê as cartas dele** na Coleção nem no Portfólio (o cliente segue com o que veio) | — |
| C3 | `functions/detail.js` (`JOGOS`) | slug | página de carta sem os metadados de SEO | — |
| C4 | `scripts/lib/d1-catalogo.mjs` (`JOGOS`) | slug e dataDir | jogo fora do D1: mesmo efeito do C2, sem busca global, e o espelho R2 não vê as imagens | — |
| C5 | `scripts/prerender-catalog.mjs` (`GAMES` e `DECK_GAME_LABELS`) | slug e nome | sem páginas de set e de carta pro Google | — |
| C6 | `scripts/enrich-manifest.mjs` (`DIRS`) | dataDir | o manifest do jogo fica fora da manutenção de todo build: no build rápido, mudança de formato não chega nele e set sem chunk vira tile vazio | — |
| C7 | `scripts/split-pricing.mjs` (`DIRS`) | dataDir | sem chunks de preço (o cliente cai no monólito) | — |
| C8 | `scripts/build-releases.mjs` (`JOGOS` e rótulo) | slug, dataDir, nome | sets fora de /lancamentos e do .ics | — |
| C9 | `scripts/build-market.mjs` (`JOGOS`) | slug e dataDir | sem trilho de altas e quedas | — |
| C10 | `scripts/build-set-trends.mjs` (`DIRS`) | dataDir | sem o chip de variação por set | — |
| C11 | `scripts/send-wishlist-push.mjs` | só com preço | sem aviso de queda de preço | — |
| C12 | `scripts/healthcheck.mjs` | cartas (`checkManifest` no `manifest.generated.js`: o `cards.js` cru não sobe desde 2026-11-14); preço e deltas se tem preço | queda do catálogo em produção não alerta | — |
| C13 | `.github/workflows/deploy.yml` | passo do sync (com `\|\| echo`); passo `sync-price-history.mjs data/<slug>` se tem preço | catálogo não atualiza e fica sem histórico | — |
| C14 | `deploy.yml` (restore e save do cache do build rápido) | `data/<slug>/sets` (padrão FAB) ou os monólitos (padrão Magic) nas **duas** listas de cache, idênticas e na mesma ordem | listas diferentes: o build rápido não acha o cache e todo push vira build completo (5.5). O espelho de imagens não tem lista: lê o pacote genérico (`data/*/sets`) | — |
| C15 | `deploy.yml` ("Decide o modo do build") | `data/<slug>/manifest.generated.js` na guarda | build rápido publica o tile sem catálogo atrás | — |
| C16 | `_headers`, `sw.js`, `scripts/lib/img-mirror.mjs` | só com host de imagem novo: `img-src` **e** `connect-src` (o SW baixa por `fetch`), `IMAGE_HOSTS` (e `MUTABLE_IMAGE_HOSTS` se a arte muda na mesma URL), `FONTES` do espelho | imagens bloqueadas pela CSP somem do site | — |
| C17 | `functions/_lib/jogos.js` (`JOGOS_URL`) | endereço oficial em inglês e por extenso (`star-wars-unlimited`, o nome que o TCGplayer usa), nome, logo, e pra linha o `linha` e os `prefixos`; apelido novo em `APELIDOS` | sem `/games/<endereço>` (404), sem páginas de set e de carta, fora dos sitemaps e da página /games | `games-url.test.mjs` (todo jogo do app tem endereço; endereço único e fora das rotas reservadas) |

**D. Banco** (commit 2, aplicada pelo Fernando)

| # | Onde | O que entra | Se faltar | Trava hoje |
|---|---|---|---|---|
| D1 | `supabase/migrations/<AAAAMMDD><letra>_add_<slug>.sql` e o README de lá | cópia da migração de jogo mais nova, com a lista inteira mais o slug, nas **duas** whitelists (`card_views`/`increment_card_view` e `contribute_price`), mais o par de `curl` de verificação | views de carta e Preço da Comunidade descartados em silêncio (as funções só dão `return`) | — |

**E. Textos** (commit 3)

| # | Onde | O que entra | Se faltar | Trava hoje |
|---|---|---|---|---|
| E1 | `README.md` ("Os jogos") | linha da tabela; seção própria só se o jogo tem peculiaridade | — | — |
| E2 | `assets/games/game_<slug>.webp` e `assets/games/README.md` | logo no padrão de [LOGOS.md](LOGOS.md) (`normaliza-logo.mjs`) e procedência (ou a pendência anotada) | tile em texto | `check-logos.mjs` no CI (só o que mudou) |
| E3 | `index.html` (`.lp-stat`) e `src/i18n.js` (`home.lp.*`) | número de jogos; "de <ano>" se o jogo é mais antigo que o atual | landing desatualizada | — |
| E4 | `src/i18n-docs.js` (`about.s.games` e `faq.a.games`, em pt, en e es) | número e lista de nomes | Sobre e FAQ desatualizados | — |
| E5 | `scripts/og/og-image.html` (inglês, o site) e `scripts/og/og-image-pt.html` (português, o blog), e os PNGs `og-image.png` e `og-image-pt.png` | número de jogos e o "and N more games" / "e mais N jogos", nos dois; PNGs regerados com `node scripts/build-og-image.mjs` (Chrome local, fora do CI). Se cartas e sets mudarem de patamar ("240,000+" / "240 mil+", "2.200+"), também o `KIT_CATALOGO` do `src/admin.js` e a landing | imagem de compartilhamento desatualizada | — |
| E6 | `src/i18n-docs.js` (`vs.s.table`, linha "Jogos" da página /comparar, em pt, en e es) | número de jogos com catálogo | o CI falha | `tests/comparar-veracidade.test.mjs` (compara com o `catalog-baseline.json`, então depende do A4) |

Contagem (refeita em 2026-11-22 sobre as tabelas acima, que têm 49 linhas, A1 a
E6): um jogo TCGCSV com preço, sem host novo e sem opcionais, passa por
**41 itens** (A1, A3–A7; B1, B3–B6, B10–B13, B15, B17, B18; C1–C15, C17; D1;
E1–E6). Ficam de fora os condicionais (A2, B2, B7, B8, B9, B16, C16) e o B14,
que não pede mais nada. Só 8 têm alguma trava que pega o esquecimento do
passo: A3 (pela guarda C15), A5 (pelo lint, que derruba o deploy agendado),
B5 (pelo `rotulo-jogo.test.mjs`), B15, B17 e C17 (pelo `games-url.test.mjs`),
B18 (pelo teste de cobertura do scanner) e E6 (pelo teste do /comparar). A7 e
E2 citam um teste e uma checagem, mas eles só olham o que já foi registrado ou
o arquivo de logo que mudou; esquecer o passo passa. Os outros 33 dependem de
alguém lembrar. Parte aparece na tela quando se testa (tile, cor, página do
jogo), mas os da borda, do build, do banco e os mapas que caem no Pokémon vão
calados pro ar.

### 4.3 O que não mexer: é ruído

- **Chips estáticos** de `collection.html` e `wishlist.html`: o
  `initGameFilterChips` (shared.js) reconstrói a fileira a partir de
  `GAME_SLUGS`. O HTML traz 6 dos 49 jogos e não faz falta.
- **`<option>` do `explore.html`**: também é reconstruída (`src/explore.js`).
  Mas hoje é ela que faz o `check.mjs` exigir a chave `filter.game<X>`: a
  regra dele só enxerga `t("…")` e `data-i18n`, e o `GAME_LABEL_KEY` é um
  literal num mapa. Fica até a F1 travar as chaves, e aí sai junto com os
  chips.
- **Amostra de cores em `settings.html`** (`.sw-<slug>`): é vitrine de exemplo
  com 6 jogos, não registro.
- **Comentário com contagem de jogos** ("os 13 jogos"): das 41 menções no
  código, 31 já estão erradas. Escrever "todos os jogos".
- **Ordinal em commit ou PR** ("15º jogo"): o `dbc` e o `swu` se chamaram os
  dois de 15º, porque um conta o JUMP e o outro não. Use o slug.

### 4.4 Pronto = PR

Antes da PR:

1. `node scripts/sync-<slug>.mjs` local, com as contagens do log batendo com a
   fonte, e `node scripts/lint-catalog.mjs` mostrando a linha do jogo e
   terminando em "catálogos íntegros".
2. Os checks do CLAUDE.md, mais o orçamento de peso (7.1), porque o
   `check-size` está colado no teto.
3. Na tela (servidor local, 1280 px e 390 px, tema claro e escuro): tile do
   hub; tela de Sets (categorias, nome, data, X/Y); um set aberto, com os
   filtros; o popup com o preço e **cada link de loja clicado** (tem que cair
   na busca do jogo certo); o Explorar com o jogo no seletor; a Coleção com uma
   carta do jogo (chip, cor, valor). As páginas pessoais exigem login.

Depois do merge (vai na PR como pendência):

4. Migração aplicada pelo Fernando e conferida com o par de `curl` do próprio
   arquivo. A view **cria a linha** no `card_views`, e um jogo inventado **não
   cria**. O 204 sozinho não prova nada: a função devolve 204 até pra jogo
   inválido.
5. No log do primeiro deploy completo: a linha do jogo no lint, a contagem do
   prerender e "Arquivos no deploy".
6. `/api/search?game=<slug>&q=<nome>` devolvendo carta depois da recarga do D1
   (em jogo grande a troca leva minutos, e nesse tempo a resposta vem vazia).

### 4.5 Commits e PR

- Branch a partir da `origin/main` (CLAUDE.md), em três commits:
  1. **fonte**: bloco A (sync, teste, dados, régua, lint);
  2. **registro**: blocos B, C e D;
  3. **textos**: bloco E.

  Assim o diff de dados fica isolado. O `dbc` entrou num commit só: 51
  arquivos e 10.830 linhas, 9.866 delas do snapshot. Separado, a revisão lê o 2
  e o 3, e reverter o registro não mexe nos dados.
- Descrição da PR: a ficha preenchida, o que foi conferido (4.4) e as
  pendências pós-merge (migração, logo).
- **Dois jogos em paralelo** (aconteceu em 2026-09-30, com `dbc` e `swu`):
  quem mescla depois faz rebase e resolve os conflitos de registro por **união**
  (as duas entradas ficam). A migração do segundo tem de conter o slug do
  primeiro, porque cada uma **reescreve a lista inteira**. Se a do primeiro
  ainda não foi aplicada, ela sai da lista de pendentes no mesmo commit: a do
  segundo já a cobre, e aplicá-la depois apagaria o segundo jogo (5.5).

## 5. Diagnóstico: de onde vem o ruído

Medido em 2026-09-30 na `main` em `f1df1aae`, já com o Star Wars, e no deploy
dela (15:06 UTC).

### 5.1 Registro espalhado

O commit do `dbc` mexeu em 51 arquivos, e os 3 commits do Star Wars (`swu`),
em 62. A lista de jogos (slug, dataDir ou os dois) se repete em 10 scripts, nas
3 Functions, no `DATA_GAMES` e no `game.js`; o nome completo, em pelo menos 5
lugares; o prefixo de id, em 3 mapas (`binders.js`, `card-rescue.js`,
`id-stability.mjs`). Eram 39 itens por jogo, e 35 deles sem trava automática;
a conta de hoje, sobre o checklist da 4.2, é 41 itens e 33 sem trava.

### 5.2 Mapas que envelhecem e caem no Pokémon

- `CSV_GAME_NAMES` ([src/portfolio.js](../src/portfolio.js)) parou nos 6
  primeiros jogos. O CSV do Portfólio exportava `magic`, `ygo`, `fab`,
  `gundam`, `dbfw`, `digimon`, `riftbound`, `unionarena` e `swu` como slug cru.
  **Resolvido em 2026-09-30:** o mapa saiu, e o `csvGameName` lê o nome do
  `GAMES` do `game.js` (`window.SLEEVU.games`), então jogo novo já nasce com
  nome.
- Todo mapa por jogo sem a entrada cai no **Pokémon**, sem erro: rótulo
  (`gameLabel`), cor (`GAME_COLOR` e o accent base do CSS), lojas
  (`marketOf`), jogo (`normalizeGame`) e diretório (`gameDataDir`).

### 5.3 Orçamento de arquivos do Pages

- Deploy com o Star Wars: **16.479 arquivos**, 161 a mais que o anterior (das
  12:46 UTC, sem ele). O passo "Conta arquivos" avisa acima de 16.000 e **falha
  acima de 18.000** (o teto do Pages é 20.000). Folga: 1.521.
- Um set custa 3 arquivos: chunk de cartas, chunk de preço e página de SEO
  (2.694 páginas de set pra 2.694 sets). Um jogo soma ainda uns 40 fixos:
  catálogo, índices, histórico de preço e os logos de set (o Star Wars trouxe
  12). As páginas de carta e de artista têm teto global e não crescem com o
  jogo.
- **Chunks de preço vazios: resolvido em 2026-11-14.** Jogo sem preço ganhava
  um arquivo `{}` por set: eram 138 quando esta seção foi escrita e 471 no
  deploy de 14/11 (17.912 arquivos), com 18 jogos sem preço. Desde então o
  `split-pricing.mjs` não grava chunk de preço pra jogo sem preço nenhum e
  tira a flag `pc` do manifest dele. O cliente usa o monólito, um `{}` só. Foi
  o que abriu espaço pro Dragon Ball Super Masters (F2). Jogo COM preço segue
  gravando o `{}` dos sets sem preço, porque o `pc` promete o irmão de todo
  chunk de carta.
- **Poda do deploy, também em 2026-11-14.** A main chegou a 18.903 (a guarda
  passou a falhar acima de 19.000 no mesmo dia, com o aval do Fernando). O
  segundo corte, sem tirar nada do ar: a poda do deploy
  (`scripts/poda-deploy.mjs`) tira os crus do modo dev de cada jogo
  (`cards.js`, `indexes.js`, `pricing.js`, `indexes-<chave>.json`, ~8 por
  jogo) e os logos de set que nenhum arquivo cita (o Magic espelha 1.068
  símbolos pra 654 sets); o "Remove arquivos" tira a matéria-prima dos syncs
  (`data/ja-enrich`, `data/zh-import`, `data/vintage`). Jogo novo não precisa
  fazer nada: a poda acha os crus dele sozinha.

### 5.4 Orçamento de peso do núcleo

Medido como o CI (minificado e gzip -9). O custo de cada bloco é o que sai
quando ele é tirado (método em 7.1). Os números desta seção são de
2026-09-30; o teto de hoje está no `scripts/check-size.mjs`.

- `shared.js`: 83.883 de 83.968 bytes gz (folga de **85**). CSS núcleo: 33.552
  de 33.792 (folga de 240).
- O registro de um jogo custa **70 B** no `shared.js` (`DATA_GAMES`,
  `GAME_COLOR`, `GAME_LABEL_KEY` e `MARKETS`, medido tirando as entradas do
  Star Wars) e **58 B** no CSS (os dois blocos de accent). Com 85 B de folga,
  cabe mais um jogo só se ele não trouxer mais nada pro núcleo: nome de set em
  inglês, agrupamento ou qualquer ajuste junto estoura o teto.
- O que é dado por jogo dentro do núcleo: `VINTAGE_SET_EN` 2.456 B,
  `JP_NAME_ALIASES` (apelidos em romaji da busca dos vintages) 1.776 B e
  `JA_SET_EN` 1.367 B, cerca de 5,6 KB, ou 7% do teto. O `JA_SET_EN` cresce a
  cada set japonês novo. No CSS, os accents dos 15 jogos de então somam 960 B
  (hoje o `styles.css` tem accent pra 49 jogos, e os da mesma IP dividem o
  bloco, 4.1). Em 2026-10-08 o `VINTAGE_SET_EN` e o `JA_SET_EN` saíram do
  núcleo pro `src/nomes-sets.js`; ficou o `JP_NAME_ALIASES` (que saiu em
  2026-11-28: ver a F3 na seção 6).

### 5.5 Cópias que divergem

- **Syncs TCGCSV**: 9 scripts de 130 a 240 linhas com o mesmo esqueleto (One
  Piece, FAB, Gundam, DBFW, Yu-Gi-Oh!, Digimon, Riftbound, Union Arena e Star
  Wars). O do Union Arena difere do Riftbound em ~50 linhas de diff, quase tudo
  mapeamento de campo. Os 9 têm o mesmo `api()` copiado, com 4 tentativas em
  ~15 s, e não usam o `fetchJsonRetry`, que nasceu quando uma queda da TCGdex
  derrubou o deploy (15/09/2026). A abreviação repetida (dois grupos "P26") é
  tratada de dois jeitos: o `sync-swu.mjs` e os syncs mais novos dão o sufixo
  do grupo a todo repetido; os 8 que tiravam o `setId` direto da abreviação
  (One Piece, FAB, Gundam, DBFW, Yu-Gi-Oh!, Digimon, Riftbound, Union Arena)
  passam desde 22/11/2026 pelo `desempataSetIds` do
  `scripts/lib/setid-unico.mjs`: entre os grupos com carta, o de menor
  `groupId` fica com o código e os outros viram `<código>-<groupId>`, com uma
  tabela de `setId` fixo por grupo quando o desempate daria um id ruim. Sem
  isso, dois grupos dividiam um `setId` e um dos sets ficava sem cartão na
  tela de Sets (27 sets e 1.847 cartas em 21/11/2026). Sync novo que tire o
  `setId` da abreviação tem de passar pelo desempate; o
  `tests/setid-unico.test.mjs` cobra.
- **Migração de jogo novo**: copia os corpos inteiros de `increment_card_view`
  e `contribute_price`, com a lista de jogos em três lugares, e cada uma
  reescreve a lista inteira. Isso já aconteceu: a `20260930a` (`swu`),
  aplicada em 30/09, trouxe o `dbc` na lista, e a `20260924a` (`dbc`) ficou em
  "Pendentes de aplicar" no [README das migrações](../supabase/migrations/README.md).
  Aplicada depois, ela tiraria o `swu` das duas whitelists. Saiu da lista no
  mesmo dia, e o README a registra como "não aplicar".
- **Listas de cache**: as duas listas de `path` do cache do build rápido
  (restore e save no `deploy.yml`) precisam ser idênticas e na mesma ordem,
  porque o `actions/cache` deriva a versão da entrada dessa lista. Com listas
  diferentes, o cache não é encontrado e o push cai no build completo. Pelo
  mesmo motivo, um jogo novo sempre "perde" o cache salvo antes dele, até o
  próximo build completo. O `mirror-images.yml` restaurava esse mesmo cache
  com uma terceira cópia da lista e, a cada jogo novo, saía verde sem espelhar
  nada (13–14/11/2026). Desde então ele lê o pacote `catalogo-espelho.tar`,
  que o build completo da `main` salva num caminho fixo com padrões genéricos
  (`data/*/sets`): jogo novo entra sozinho, e pacote faltando deixa o job
  vermelho.

### 5.6 Textos com contagem

O número de jogos está escrito à mão no `index.html`, no Sobre e na FAQ (3
idiomas, com a lista de nomes) e nos dois templates do og-image (e nos PNGs, regerados com um
Chrome local). O kit do `/admin` já faz o certo: conta pelo `GAME_SLUGS`. Nos
comentários, 31 das 41 menções já estão erradas.

## 6. Plano: de 41 pontos pra ~10, com trava nos que sobram

Cada fase é uma PR que entrega sozinha, na ordem recomendada: primeiro a trava
(F1), depois o que abre espaço pro próximo jogo (F2 e F3), e por fim o que
encolhe o checklist (F4 a F8).

| Fase | O que faz | Efeito | Esforço | Risco |
|---|---|---|---|---|
| **F1** trava do registro | teste que confere todos os espelhos contra o `game.js` | quase todos os itens sem trava passam a falhar no CI | pequeno | nenhum |
| **F2** preço só onde há preço | `split-pricing` pula jogo sem preço | −138 arquivos; jogo vintage novo custa zero ali | pequeno | baixo |
| **F3** dados de vintage e JA no catálogo | tira `VINTAGE_SET_EN`, `JA_SET_EN` e `JP_NAME_ALIASES` do `shared.js` | ~5,6 KB gz fora do núcleo; abre espaço pros próximos jogos | médio | médio |
| **F4** lib TCGCSV | um esqueleto, e cada jogo vira configuração | jogo TCGCSV novo ≈ 30 linhas; correção vale pra todos | médio | baixo |
| **F5** jogos numa tabela do banco | migração de jogo vira um `insert` | fim da cópia de função e do risco de ordem | médio | médio |
| **F6** registro único no Node | scripts e Functions leem uma lista só | −15 itens do checklist | médio | baixo |
| **F7** accent fora do CSS núcleo | cor do jogo sai do registro | até −960 B gz do CSS núcleo, e jogo novo custa zero ali | médio | médio |
| **F8** textos e CI derivados | contagens e listas de cache saem do registro | −5 itens do checklist | pequeno | baixo |

**Situação em 2026-11-22.** Feita: a **F2** (14/11, #314: o `split-pricing.mjs`
pula o jogo sem preço, ver 5.3). Pela metade: a **F3**. O `VINTAGE_SET_EN` e o
`JA_SET_EN` saíram do `shared.js` pro `src/nomes-sets.js` em 2026-10-08, e em
14/11 os 75 sets japoneses do Naruto vintage passaram a levar o nome em inglês
no próprio catálogo; o `JP_NAME_ALIASES` saiu do `shared.js` em 28/11 (pacote 4A
da Fase 4 do plano de revisão: a tabela é o `functions/_lib/apelidos-jp.js` (a borda também usa), e o
escritor grava o texto na carta, campo `apelidos`), e o `setDisplayName` ainda
lê os mapas. A **F6** tem dois pedaços feitos: o CSV do
Portfólio lê o nome do `GAMES` (2026-09-30) e o dataDir do `DATA_GAMES` sai do
slug (B3). Não começaram: a **F1** (não há `tests/registro-jogos.test.mjs`;
as travas que existem estão na 4.2), a **F4** (não há `scripts/lib/tcgcsv.mjs`),
a **F5** (não há tabela `public.jogos`: a migração do `ikorr`, a 20261122b, ainda
reescreve as listas), a **F7** (os accents seguem no `styles.css`) e a **F8** (a
contagem do `index.html` segue escrita à mão, e as listas de cache do
`deploy.yml` seguem uma por jogo).

**F1 — Trava do registro.** Um `tests/registro-jogos.test.mjs` que toma o
`GAMES` do `src/game.js` como fonte da verdade e, com as exceções declaradas no
próprio teste (JUMP sem catálogo, jogo sem preço fora das listas de preço),
confere:

- `DATA_GAMES`, `GAME_COLOR`, `GAME_LABEL_KEY` e `MARKETS` completos (lidos
  pelo `tests/lib/shared-sandbox.mjs`), e cada chave do `GAME_LABEL_KEY` em pt,
  en e es;
- as listas das 3 Functions, do `d1-catalogo`, do `lint-catalog`, do
  `prerender-catalog`, do `enrich-manifest`, do `split-pricing`, do
  `build-releases`, do `build-market`, do `build-set-trends`, do
  `send-wishlist-push` e do `healthcheck`;
- o accent (escuro e claro) de cada jogo no `styles.css` e um tile
  `sets?game=<slug>` no `hub.html`;
- o prefixo de id no `PREFIXO_JOGO` e no `ID_PREFIX_GAME`, sem colisão com o
  Pokémon e com o Lorcana (a mesma regra da 7.3);
- as três listas de cache idênticas, e o manifest de cada jogo na guarda do
  build rápido;
- a migração mais nova que redefine `increment_card_view` e `contribute_price`
  listando todos os slugs.

A mensagem de falha aponta o item da 4.2. Com isso a `<option>` do
`explore.html` e os chips estáticos podem sair (4.3).

**F2 — Chunk de preço só onde há preço.** O `split-pricing` pula o jogo cujo
monólito não tem nenhuma entrada: não escreve chunks e não liga `pc`. O
carregamento do cliente já trata a falta da flag baixando o monólito (`{}`, um
arquivo). O único outro leitor de `pricing-chunks/` é o prefetch da tela de
Sets (`prefetchChunk` em `src/app.js`), que pede o irmão de preço sem olhar a
flag. Ele passa a olhar, senão vira 404.

**F3 — Dados de vintage e JA no catálogo.** O sync grava o nome de exibição
do set no catálogo (chunk e manifest), e o `setDisplayName` lê de lá em vez do
`JA_SET_EN`/`VINTAGE_SET_EN`. Os apelidos em romaji do `JP_NAME_ALIASES` vão
pra carta no sync, como texto de busca (feito em 2026-11-28: campo `apelidos`,
gravado pelo `writeGameCatalog` e pelo `merge-catalogs`). Fica a resolver: a borda (a tabela
`cards` do D1 não tem essas colunas), o prerender (que hoje mostra o nome
original do set) e o `tests/set-display-name.test.mjs`, que trava a regra de
idioma do JA (`neo1` existe no EN e no JA). É a fase que abre espaço de verdade
no `shared.js`.

**F4 — Biblioteca TCGCSV.** Um `scripts/lib/tcgcsv.mjs` com o esqueleto:
grupos, produtos e preços por `fetchJsonRetry`; `setId` pela abreviação, com o
tratamento de repetida e de vazia; variantes em `u`/`uf`; URL de imagem;
`preserveMissingCards`; logo local com skip-if-exists; `writeGameCatalog`. Cada
sync vira configuração mais um `mapCard`. Os jogos migram um a um com **teste
de ouro**: `cards.js` e `pricing.js` iguais byte a byte antes e depois. Onde a
regra nova de `setId` mudaria um id publicado, ela fica desligada pra aquele
jogo.

**F5 — Jogos numa tabela do banco.** Uma `public.jogos(slug)`, com
`card_views.game` apontando pra ela e as duas funções conferindo
`exists (select 1 from public.jogos where slug = p_game)`. A migração de um
jogo novo vira `insert into public.jogos (slug) values ('<slug>') on conflict
do nothing;`: idempotente, sem ordem e sem copiar corpo de função. Precisa ser
testada num PostgreSQL local (como a `20260924a`) e reafirmar os grants e
revokes das funções.

**F6 — Registro único no Node.** Um `scripts/lib/jogos.mjs` (slug, nome,
dataDir, prefixo, família, preço) importado pelos scripts. As Functions leem
de um `functions/_jogos.js`: falta confirmar se o build das Functions importa
de fora de `functions/`, e se não importar, fica uma cópia travada pela F1. No
front, o `DATA_GAMES` passa a derivar do `GAMES` do `game.js` (hoje repete o
slug; o dataDir já sai dele, B3), e o `KIT_LOGO` e os rótulos do
prerender saem do registro. O `CSV_GAME_NAMES` já saiu: o CSV do Portfólio lê o
`GAMES` desde 2026-09-30.

**F7 — Accent fora do CSS núcleo.** Eram 15 pares de blocos (960 B gz) no CSS
que toda página baixa quando isto foi medido (2026-09-30), e cada jogo novo
somava mais um (58 B). Hoje o `styles.css` tem accent pra 49 jogos, e os da
mesma IP dividem o par (4.1): jogo de franquia nova soma um par, jogo de
franquia que já está no site entra no seletor do par dela. Há duas opções
pra medir antes de escolher: aplicar as cores do registro pelo `game.js`, que
roda síncrono no `<head>` antes do primeiro paint; ou uma regra genérica que
lê as cores de variáveis.

**F8 — Textos e CI derivados.** A contagem do `index.html` passa a ser
carimbada no build a partir do registro, como o `hash-assets` carimba o id do
build. O Sobre, a FAQ e a tabela do /comparar (textos do `i18n-docs.js`, que
entram por `data-i18n-html`, sem variáveis) ganham marcadores preenchidos
dentro do próprio `t()`, do jeito que o `{game}` já é.
As listas de cache viram glob (`data/*/sets`, com `!data/magic/sets` e
`!data/ygo/sets`), a conferir num run de branch. A guarda do build rápido vira
um laço sobre o registro.

**Resultado esperado.** Depois de todas as fases, um jogo novo passa por uns 10
pontos, todos com trava: o sync (com teste), a entrada no `game.js`, a entrada
no `jogos.mjs`, o rótulo nos 3 idiomas, `MARKETS`, tile e logo no hub, o passo
no `deploy.yml`, um `insert` de migração e a linha do README.

## 7. Como medir

### 7.1 Peso do núcleo (como o CI)

Numa cópia descartável, porque o `split-css --write` reescreve arquivos:

```bash
mkdir -p /tmp/sleevu-medida && git archive HEAD | tar -x -C /tmp/sleevu-medida
cd /tmp/sleevu-medida && node scripts/split-css.mjs --write
npx --yes esbuild --minify --charset=utf8 --outdir=/tmp/ci-min src/*.js
npx --yes esbuild --minify --outfile=/tmp/ci-min/styles.min.css styles.css
node scripts/check-size.mjs /tmp/ci-min
```

O custo de um bloco sai na mesma cópia: esvaziar o bloco (por exemplo
`const JA_SET_EN = {};`, ou tirar as entradas de um jogo), minificar de novo e
subtrair o gzip -9 do resultado (`node -e` com `zlib.gzipSync(buf, { level: 9
})`). Foi assim que saíram os números da 5.4.

### 7.2 Arquivos no deploy

```bash
gh run list --workflow deploy.yml --branch main --limit 1
gh run view <id> --log | grep "Arquivos no deploy"
```

### 7.3 Prefixo de id livre

Na raiz do repositório, trocando `swu` pelo prefixo candidato:

```bash
node -e '
const fs = require("fs"), p = process.argv[1].toLowerCase();
const pk = fs.readdirSync("data/sets").flatMap((l) => fs.readdirSync("data/sets/" + l).map((f) => f.replace(/_?\.json$/, "").toLowerCase()));
const lor = {}; new Function("window", fs.readFileSync("data/lorcana/cards.js", "utf8"))(lor);
const outros = [...fs.readFileSync("src/binders.js", "utf8").matchAll(/\["([a-z0-9-]+)-", "/g)].map((m) => m[1]);
const a = pk.find((s) => (s + "-").startsWith(p + "-"));
const b = lor.TCG_CARDS.find((c) => String(c.id).toLowerCase().startsWith(p + "-"));
console.log(a ? `colide com o set "${a}" do Pokémon` : b ? `colide com o id "${b.id}" do Lorcana` : outros.includes(p) ? "já é prefixo de outro jogo" : "livre");
' swu
```

Exemplos conferidos em 2026-09-30: `swu` e `dc` estão livres; `np`, `sv4a` e
`tk` colidem com sets do Pokémon; `cp` e `dis` colidem com o Lorcana.

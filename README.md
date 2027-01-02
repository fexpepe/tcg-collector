# Sleevu

Colecionador de cartas **multi-TCG**, grátis e local-first: catalogar por variante
e condição, montar decks e binders, acompanhar o valor da coleção no tempo e
sincronizar entre aparelhos — sem plano pago, sem limite de cartas, com export a
qualquer momento.

Online: <https://sleevu.app/>

Este arquivo documenta a **arquitetura** (como o site é feito e como se roda).
O **plano** e as **decisões** ficam no [ROADMAP.md](ROADMAP.md); o backend em
[docs/BACKEND.md](docs/BACKEND.md); os decks em [docs/DECKS.md](docs/DECKS.md); o
portfólio em [docs/PORTFOLIO.md](docs/PORTFOLIO.md); o SQL do Supabase em
[supabase/migrations/README.md](supabase/migrations/README.md); SEO e indexação
(sitemaps, IndexNow, Search Console) em [docs/SEO.md](docs/SEO.md); os idiomas
(quem decide, o que se traduz, idioma novo) em [docs/IDIOMAS.md](docs/IDIOMAS.md); a ficha das
cartas em grade (o que vai em cada posição do tile) em
[docs/CAPSULA.md](docs/CAPSULA.md); quando os preços de cada jogo foram
atualizados, e a regra do preço vintage, em [docs/PRECOS.md](docs/PRECOS.md).

---

## Como abrir

Local (sem build, sem bundler — é HTML estático + JS global):

```bash
npx http-server -p 4173 .
```

Precisa ser servido via HTTP: o catálogo é carregado por `fetch` e o service
worker não roda em `file://`. Localmente o app usa os catálogos **versionados**
(`data/<jogo>/cards.js`, e uma amostra em `data/cards.js` no caso do Pokémon); o
catálogo completo só existe no build de produção.

---

## Os jogos

O registro central é o `GAMES` em [src/game.js](src/game.js): **51 chaves**: o `hub`
(Início, que não é jogo) e 50 jogos, 49 com catálogo e o JUMP em preparação.
Cada jogo tem um `dataDir` próprio — o do Pokémon é a raiz `data/` por motivo
histórico (não movemos nada).

| Slug | Jogo | Fonte do catálogo | Preço |
|---|---|---|---|
| `pokemon` | Pokémon | TCGdex (en, ja, zh-cn, zh-tw, pt) + PokéAPI (tipos/nomes) + TCGCSV (promos EN, sets JP que a TCGdex não tem e sets EN recém-lançados, por pin) + Bulbapedia (enriquece o JA; sets exclusivos do chinês simplificado) + PokemonPriceTracker (graded) | TCGplayer USD **por impressão** (TCGCSV, diário) · Cardmarket EUR (TCGdex) · PPT (graded) · MYP (BR, pendente) |
| `lorcana` | Lorcana | Lorcast | USD/EUR |
| `onepiece` | One Piece | TCGCSV cat. 68 (carta sem foto lá pega a de outra tiragem com a mesma arte, par a par, em `scripts/data/onepiece-foto-de-outra-tiragem.json`) + vintage (Carddass Hyper Battle, OP Card Game 2002) | USD (moderno); vintage sem preço |
| `magic` | Magic: The Gathering | Scryfall (catálogo EN; pt-BR é fase 2) | USD/EUR |
| `fab` | Flesh and Blood | TCGCSV cat. 62 (carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/fab-foto-de-outra-tiragem.json`) | USD |
| `gundam` | Gundam Card Game | TCGCSV cat. 86 (carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/gundam-foto-de-outra-tiragem.json`) | USD |
| `swu` | Star Wars: Unlimited | TCGCSV cat. 79 (FFG; Hyperspace/Showcase = cartas próprias) + logos de set do site oficial (`mirror-swu-set-logos.mjs`) | USD |
| `cyberpunk` | Cyberpunk TCG | TCGCSV cat. 92 (Weird Co.; edições Beta e Retail = sets próprios, setId fixo por groupId) + logo do Welcome to Night City curado do site oficial | USD |
| `weiss` | Weiß Schwarz | TCGCSV cat. 20 (Bushiroad; só a edição inglesa, 2013+; paralelas SP/SSP/OFR = cartas próprias; setId fixo por groupId com o código impresso, `DDD-S118`; sem logo de set publicado; carta sem foto lá usa a do site oficial em inglês, carta a carta, em `scripts/data/weiss-imagens-conferidas.json`) | USD |
| `duelmasters` | Duel Masters | Banco oficial da Takara Tomy (dm.takaratomy.co.jp/card/; o jogo japonês, 2002+; cada impressão = carta própria; setId = código do produto, `DM26-RP3`) ; preço DESLIGADO desde 14/11/2026 (ver a seção do jogo). Fora da TCGCSV: o TCGplayer não vende o jogo | — |
| `vanguard` | Cardfight!! Vanguard | TCGCSV cat. 16 (Bushiroad 2011+; as cinco eras, só a edição inglesa; paralelas SP/FR/SEC = cartas próprias; setId do código impresso que abre o nome do grupo, `DZ-BT16`; sem logo de set) | USD |
| `fftcg` | Final Fantasy TCG | TCGCSV cat. 24 (Square Enix 2016+, os Opus; Full Art = carta própria; setId fixo por groupId, `OP27`, porque a abreviação da fonte erra e repete; sem logo de set publicado; reimpressão sem foto pega a da mesma arte, par a par, em `scripts/data/fftcg-foto-de-outra-tiragem.json`) | USD |
| `hololive` | hololive Official Card Game | TCGCSV cat. 87 (Bushiroad/COVER 2025+, só a edição EN; id do productId porque número e raridade repetem; cada produto é Normal ou Foil; sem logo de set) | USD |
| `shadowverse` | Shadowverse: Evolve | TCGCSV cat. 73 (Bushiroad/Cygames 2023+, só a edição EN; id `shv-<productId>`; Premium, SL e Evolved = cartas próprias, só o subtipo Normal; sem logo de set; carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/shadowverse-foto-de-outra-tiragem.json`) | USD |
| `ikorr` | Rush of Ikorr | TCGCSV cat. 94 (Upper Deck 2025+, EN; id `ikr-<productId>`). O TCGplayer cadastra o Fracture Foil e o Rapture Foil como produtos à parte, sem foto e com o mesmo número: o sync junta os três na carta (versões Normal, Foil, Fracture Foil e Rapture Foil) e grava o preço de cada foil especial no `v`; setId fixo pelo código impresso (ROI, RMB, RLS, REJ); sem logo de set | USD |
| `grandarchive` | Grand Archive TCG | TCGCSV cat. 74 (Weebs of the Shore 2023+; Normal/Foil no mesmo produto; id do productId porque o número repete dentro do set; sem logo de set) | USD |
| `godzilla` | Godzilla Card Game | TCGCSV cat. 88 (Bushiroad/Yuhodo 2025; só a edição inglesa; paralelas +/++/+++ = cartas próprias; setId fixo por groupId com o código impresso, `EBP01`; sem logo de set publicado; carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/godzilla-foto-de-outra-tiragem.json`) | USD |
| `narutomythos` | Naruto Mythos TCG | a galeria oficial do jogo (narutotcgmythos.com, JSON público; Cicaboom, 2026+, EN). Id pelo SKU oficial (`nmy-s1e1-c003fav1`); a 2ª edição do Set 1 vira o set "Konoha Shidō (2nd Edition)" e as cartas de torneio, "<set> Promos"; raridade por extenso; sem logo de set | sem preço |
| `herorush` | Marvel Hero Rush | a API pública do site oficial (marvelherorush.com: lista de cartas e de produtos; 2026+, EN). Id pelo número e pela raridade impressos (`mhr-bp01-001-mr`; a mesma carta sai em várias raridades, cada uma com arte própria); set = produto, com o código na frente dos nomes genéricos ("PB01-A — Promotion Pack"). A URL de imagem da fonte é assinada e vence em um dia: o catálogo guarda a chave e a imagem vem só do espelho (`scripts/lib/herorush-fonte.mjs`); sem logo de set | sem preço |
| `narutokayou` | Naruto Kayou | as páginas de série do site oficial da Kayou (kayouofficial.com/en-US), lidas do payload do HTML; só a edição em inglês (2025+), 8 séries pinadas no sync. Id com a série e o código impresso (`nky-hs1-nrsa01-se-001l5`; a paralela ◇ vira `-par`); raridade pela sigla; imagem com a marca KAYOU da fabricante. A linha chinesa de 2021 fica de fora (só tem lista de fã, ofuscada) | sem preço |
| `palworld` | Palworld Official Card Game | TCGCSV cat. 91 (Bushiroad com a Pocketpair, 2026; paralelas SR/OSR/SP/SSP = cartas próprias, com a raridade no número impresso, `EBP01-001OSR`; a 2ª edição do BP01, que o TCGplayer cadastra no grupo da 1ª, vira o set `EBP01-2E`; setId do código impresso, fixo por groupId; sem logo de set publicado) | USD |
| `sorcery` | Sorcery: Contested Realm | TCGCSV cat. 77 (Erik's Curiosa 2023; foil é outro produto no TCGplayer e o sync junta o par, sem número de coleção, setId fixo por groupId; Normal sem foto usa a do Foil; carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/sorcery-foto-de-outra-tiragem.json`) | USD |
| `dbfw` | Dragon Ball Fusion World | TCGCSV cat. 80 (≠ Masters; carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/dbfw-foto-de-outra-tiragem.json`) | USD |
| `dbs` | Dragon Ball Super Card Game Masters | TCGCSV cat. 27 (Bandai 2017+, "Masters" desde 2022; só a edição EN; id do productId, porque o número repete na Pre-Release, na Release Event, na 2nd Edition e nas promos; essas três sem foto pegam a da carta-irmã do set de origem, e a promo que só muda o carimbo usa a de outra tiragem, par a par, em `scripts/data/dbs-foto-de-outra-tiragem.json`; o BT26 das Pre-Release fica fixo como BT26_PR) | USD |
| `ygo` | Yu-Gi-Oh! | TCGCSV cat. 2 (~46k impressões — o maior; reimpressão sem foto lá usa a da mesma carta em outro set, par a par, em `scripts/data/ygo-foto-de-outro-set.json`) | USD |
| `digimon` | Digimon Card Game | TCGCSV cat. 63 (carta com selo de evento sem foto lá pega a da carta do set; Demo Deck e torneio de loja, par a par, em `scripts/data/digimon-foto-de-outra-tiragem.json`) | USD |
| `riftbound` | Riftbound | TCGCSV cat. 89 (Riot; carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/riftbound-foto-de-outra-tiragem.json`) | USD |
| `unionarena` | Union Arena | TCGCSV cat. 81 (Bandai; um anime por set; carta sem foto lá pega a de outra tiragem com o mesmo desenho, par a par, em `scripts/data/unionarena-foto-de-outra-tiragem.json`) | USD |
| `narutocg` | Naruto Card Game (2027) | o NARUTO CARD GAME da Bandai, lançamento mundial em 2027: curadoria das promos de evento (a Chakra Card da Gen Con 2026, scan próprio) + TCGCSV cat. 93, diária (padrão do sync desde 2026-11-22; a variável `NARUTO_TCGCSV_CATEGORY` só troca a categoria ou, com `0`, desliga). Foi a linha `nrt-ncg` do `naruto` até 2026-11-11; ids `nrt-ncg-` mantidos, `src/migra-mbc.js` leva a coleção de quem marcou e o histórico de preço é herdado do acervo do Naruto | USD |
| `narutoboruto` | Naruto Boruto Card Game | vintage Bandai 2019–2020, o primeiro jogo do Chrono Clash System: as Tournament Pack Cards (as versões foil de torneio), da TCGCSV cat. 60, snapshot `data/vintage/naruto-boruto.json`; id `nb-<productId>`; as caixas NB01–NB04 não têm lista carta a carta | sem preço |
| `narutotc` | Naruto Trading Cards | vintage Amada/Ensky 2004–2005, as cartas de coleção japonesas (não é jogo de mesa): Etching Card Collection 1–3 e 忍術大全, uma seção por produto; número, nome e raridade pela lista do 火の国庵 (site de fã), snapshot `data/vintage/naruto-trading-cards.json`; id `ntc-<produto>-<número>`; imagem em 195, foto de anúncio do Suruga-ya em `assets/cards/narutotc/` (procedência em `data/vintage/imagens-lojas.json`) | sem preço |
| `naruto` | Naruto Card Game | vintage Bandai 2002–2006 (tcg-db + TV Tokyo + cardcheckbox), Data Carddass (Card Battle, Mission, Formation e Cross), CCG americano (narutocards.ca, com o complemento e as promos do N-CCG-DB) e o 疾風伝 Card Game 2007–2008 (listas oficiais da Bandai pelo Wayback, snapshot `data/vintage/naruto-shippuden.json`, quase sem imagem) | sem preço |
| `hxh` | Hunter × Hunter | Carddass Hyper Battle 1999–2001 (Hunterpedia) | sem preço |
| `dbc` | Dragon Ball Carddass | Carddass Bandai 1988–1997: o 本弾 (Hondan) e o 特別弾; número, raridade e scan do dbzcollection.fr (snapshot `data/vintage/dbc-dbzcollection.json`), nome pelo 80storage (`data/vintage/dbc-carddass.json`) e, onde ele não chega, transcrito dos scans | sem preço |
| `dbsb` | Dragon Ball Super Battle | Carddass Super Battle, Bandai 1991–1997, 20 partes. Mesmo sync e mesmas fontes do `dbc` (foi série dele até 2026-11-13; ids `dbc-sb…` mantidos, `src/migra-mbc.js` leva a coleção de quem marcou) | sem preço |
| `dbva` | Dragon Ball Visual Adventure | Carddass Visual Adventure, Bandai 1991–1995, 8 coleções; idem (`dbc-va…`) | sem preço |
| `dbbw` | Dragon Ball Super Barcode Wars | Carddass Super Barcode Wars, Bandai 1992–1993, 4 partes; idem (`dbc-bw…`) | sem preço |
| `wow` | World of Warcraft TCG | TCGCSV cat. 13 (Upper Deck 2006–2010, Cryptozoic 2010–2013; vintage, só os sets que o TCGplayer lista, sem número de coleção e com scan de ~200 px; setId, nome e data fixos por groupId) | USD |
| `lotr` | The Lord of the Rings TCG | Decipher 2001–2007: banco e scans originais do Player's Council (snapshot `data/vintage/lotr-pc.json`) | sem preço |
| `dbz` | Dragon Ball Z CCG | Score 2000–2006: o CCG das 11 sagas, o GT TCG e o relançamento de 2005, com subsets e promos; galerias do retrodbzccg.com, nomes faltantes do kizmt/dbz-ccg-data e lidos no scan (snapshot `data/vintage/dbz-retro.json`) | sem preço |
| `harrypotter` | Harry Potter TCG | Wizards of the Coast 2001–2002: hpjson (GitHub) + imagens do accio.cards; premium, decks e promos = cartas próprias | sem preço |
| `mbc` | Miracle Battle Carddass | Bandai 2009–2014, o crossover da Jump: sete séries (Dragon Ball Kai, One Piece, Toriko, Hunter × Hunter, Naruto Shippuden, Kuroko, J-Heroes), uma seção por série; tcg-db (snapshot `data/vintage/miracle-battle.json`). Até 2026-10-01 eram linhas do One Piece, do Naruto e do HxH (ids `op-mb-`/`nrt-mb-`/`hxh-mb-` mantidos; `src/migra-mbc.js` leva a coleção de quem marcou) | sem preço |
| `cdm` | Carddass Masters | Bandai 1996–2011, a linha de cartas de coleção de várias IPs, uma seção por IP. HUNTER×HUNTER (2000–2001): número e nome pela lista impressa no verso das cartas (`scripts/data/carddass-masters-hxh.json`), scans da Hunterpedia (snapshot `data/vintage/carddass-masters-hxh.json`). 新世紀エヴァンゲリオン (1996–1997), as três CR de pachinko (2008–2010) e ヱヴァンゲリヲン新劇場版:破 第2章 (2011): listas de um colecionador e, nas CR e no 破, a frente das cartas lida nos scans (`scripts/data/carddass-masters-eva.json`), scans do animecollection.fr (snapshot `data/vintage/carddass-masters-eva.json`), menos a 第弐集, que não está lá e tem foto de anúncio do Suruga-ya nas 172. NARUTO, a coleção do filme de 2005: lista do 火の国庵 (snapshot `data/vintage/carddass-masters-naruto.json`), 33 das 63 com foto de anúncio do Suruga-ya. As fotos ficam em `assets/cards/cdm/`. 鋼の錬金術師 (2004–2005: PART 1–3, FINAL PART e a do filme de 2005): scans do animecollection.fr (snapshot `data/vintage/carddass-masters-fma.json`) e o nome pelo rótulo do subset e quem aparece, lido nos scans (`scripts/data/carddass-masters-fma.json`) | sem preço |
| `gcd` | Gundam Carddass | Bandai 1988–1997: SD Gundam World, Gaiden, Sengokuden, Seiden e G Gundam, uma seção por série, e os prêmios de sorteio da Comic BomBom do 本弾; número, raridade e scan do animecollection.fr, sets do 80storage, nome transcrito dos scans (snapshot `data/vintage/gundam-carddass.json`). Foi linha do `gundam` por um dia (2026-11-10); `src/migra-mbc.js` leva a coleção de quem marcou | sem preço |
| `gw` | Gundam War | Bandai 1999–2011, o TCG japonês do Gundam (vendido sob a marca Carddass Masters): número, nome, cor, tipo e raridade pelas listas do site oficial da Bandai, ainda no ar (snapshot `data/vintage/gundam-war.json`); foto de anúncio do Suruga-ya em parte das cartas (de-para `data/vintage/gundam-war-imagens.json`) | sem preço |
| `seiya` | Saint Seiya Carddass | Bandai 1988–2023: Carddass Part 1–3 (1988–89), Saint Paradise (1991–92) e Reborn Saint Paradise (2022–23), uma seção por série; número, raridade e scan do animecollection.fr (a Part 1, do saint-seiya.it), nome transcrito dos scans | sem preço |
| `seiyatc` | Saint Seiya Trading Collection | Amada 2000–2003: as cinco coleções de cenas do anime e dos filmes, com as promos; mesma fonte e mesmo sync do `seiya` | sem preço |
| `seiyacr` | Saint Seiya Crusade | Bandai 2012–2014, o TCG do sistema Crusade: sete boosters (clássico e Ω) e as promos; mesma fonte e mesmo sync, cor da carta medida no scan | sem preço |
| `fma` | Fullmetal Alchemist Carddass | Bandai 2004–2005, o Carddass do anime de 2003: o card game ALCHEMIC CARD BATTLE (FILE.1–4) e as placas da Jumbo Carddass (Alchemist Plate Collection 1–3), uma seção por produto. Número, raridade e scan do animecollection.fr (snapshot `data/vintage/fma-carddass.json`); nome do card game transcrito dos scans e o das placas por quem aparece (`scripts/data/fma-nomes.json`); datas do Card Check Box | sem preço |
| `pcd` | Pokémon Carddass | Bandai 1996–1997: as Partes 1–4 das máquinas Carddass, com os 151 de Red e Green (Partes 1–2 em verde e vermelho); lista e nome japonês transcritos dos checklists impressos; scan das Partes 1–2 do PokeBoon e as 12 prismas pelo Carddass Census (PSA); número, raridade e scan das Partes 3–4 do animecollection.fr | sem preço |
| `pcda` | Pokémon Carddass Anime Collection | Bandai 1998–1999: as Partes 1–8 da série do anime, cenas da TV e dos filmes (360 cartas, numeração 1–293 mais MOVIE1–54 e EX-1–13); fotos das cartas recortadas das grades do blog ひみつつうしんのカードダス自販機, título, fala e prisma transcritos das cartas | sem preço |
| `jump` | JUMP | curadoria versionada em `data/jump/curated/` | — |

**Linhas** (`GAME_LINES` em [src/shared.js](src/shared.js)): um jogo pode ter
sublinhas selecionadas por `?line=` — hoje `opcd`, `op2002`, `nrt-dc`, `nrt-ccg` e
`nrt-scg`, todas vintage. O escopo é por prefixo de `setId`: sem `?line=` a
página mostra o jogo principal e **exclui** as linhas. Uma linha pode ter vários
prefixos (`prefixes`): a `nrt-dc` junta os quatro títulos do arcade Data Carddass
(`nrt-dc-`, `nrt-nf-`, `nrt-nx-`), um por seção na página de Sets. Linha que vira
seção de outra ganha um apelido em `LINE_ALIASES`, pro `?line=` antigo seguir abrindo;
linha que vira jogo próprio (o Miracle Battle, que virou o `mbc`; o Gundam
Carddass, `gcd`; o NARUTO CARD GAME de 2027, `narutocg`) entra em
`LINHAS_VIRARAM_JOGO` (functions/_lib/jogos.js) e `LINHA_VIROU_JOGO` (src/game.js).

### Godzilla Card Game (`godzilla`)

[scripts/sync-godzilla.mjs](scripts/sync-godzilla.mjs), TCGCSV categoria 88,
no padrão do Cyberpunk. O GODZILLA CARD GAME da Bushiroad (desenvolvido pela
Yuhodo), edição inglesa desde 05/07/2025; a japonesa não tem categoria na
TCGCSV e fica fora, como nos modernos da Bandai. Não é o "Godzilla Card Game"
da Bandai de 2019 (Chrono Clash), que é outro jogo.

- **setId é o código impresso** (EBP01–04, ESD01/02, ESC01, EPR), fixo por
  groupId: a fonte deixou a abreviação vazia em dois grupos e chama as promos
  de "PR". Grupo novo sem pin cai no código que a maioria das cartas dele
  imprime (o Booster Set #5, "Overlord Zero", e os starters ESD03–05 saem em
  dezembro de 2026); o log avisa pra pinar.
- **Paralelas** (o "+", "++" e "+++" depois do número, SP/SSP/SSSP) são
  produtos próprios no TCGplayer e viram cartas próprias. O import de CSV
  compara o "+" à parte, senão a paralela virava a carta base.
- **Nome sem o número**: o TCGplayer repete o número entre parênteses no fim
  ("Godzilla (1954) (EBP01-001+)"); o ano do filme e o produto ficam.
- **Rage**: as cartas de Rage numeram fora do set (EGZ07, E09) e se repetem
  entre boosters. No Booster Set 1 o TCGplayer grava o número com o tipo na
  frente ("Rage-EGZ01+"), e ele fica assim (é por ele que o CSV casa).
- Sets no formato dos modernos da Bandai (`SECOES_BANDAI`): boosters,
  starters e promos; o Sleeve & Card Set (ESC01) vai pras promos.

### Palworld Official Card Game (`palworld`)

[scripts/sync-palworld.mjs](scripts/sync-palworld.mjs), TCGCSV categoria 91, no
padrão do Cyberpunk. O Palworld OFFICIAL CARD GAME da
Bushiroad com a Pocketpair, lançado no mundo todo em 30/07/2026; só a edição
inglesa está na TCGCSV. O que é só dele:

- **setId é o código impresso** (EBP01, ETD01, ESS01, EPR), como no Godzilla,
  fixo por groupId. A fonte abrevia sem o "E" (BP01), mas o Godzilla imprime o
  MESMO "EBP01-001" e o scanner procura o código lido no índice de sets: com o
  setId sem o E, a carta do Palworld ia só pro Godzilla. Os dois jogos dividem
  o formato `EBP`/`EPR` no scanner, e quem decide é a pista impressa
  (©PALWORLD × TOHO). Grupo novo sem pin cai no código que a maioria das
  cartas imprime.

- **A 2ª edição do Dawn of Palpagos é um set à parte.** A reimpressão do BP01
  (a que leva um "II" ao lado do ©PALWORLD) foi cadastrada pelo TCGplayer
  dentro do grupo da 1ª, com "(2nd Edition)" no nome e o mesmo número. O sync
  a separa no set `EBP01-2E`, "BP01: Dawn of Palpagos (2nd Edition)", que a
  página de Sets mostra como chip no cartão do BP01. Enquanto a 2ª não tem
  preço, a carta herda o acabamento (Normal ou Foil) da de mesmo número da 1ª.
- **A raridade paralela é parte do número.** A carta imprime
  "<OSR> EBP01-001OSR", e o `number` guarda isso; o scanner lê o código com o
  sufixo e, depois, sem ele.
- **Carta sem número**: as Prototype Cards (o deck de demonstração de antes do
  lançamento) e o "Soul (SSS)". Carta é o produto com algum campo de carta, e
  a ordem no set é pelo nome.
- O nome das promos fica com o código ("… - EPR-002S"): a versão S é a full
  art, e sem o código as duas teriam o mesmo nome.
- Sets no formato dos modernos da Bandai (`SECOES_BANDAI`), como o Godzilla:
  boosters, trial decks e promos; o Sleeve and Card Set vai pras promos.
- A 2ª edição do BP01 (EBP01-2E) é **edição** do set (docs/CATALOGO.md, 3.4):
  sem cartão na lista de Sets, aparece no seletor "Edição" da página do BP01.

### Duel Masters (`duelmasters`)

[scripts/sync-duelmasters.mjs](scripts/sync-duelmasters.mjs). O único jogo em
atividade que **não vem da TCGCSV**: o TCGplayer não vende Duel Masters
(conferidas as 94 categorias em 13/11/2026). É o jogo japonês da Takara Tomy,
de 2002 até hoje: 396 produtos e 24.039 cartas no lançamento do
catálogo.

- **Catálogo = banco oficial** (dm.takaratomy.co.jp/card/): a lista de cada
  produto por POST e uma ficha por carta. Ficha já conhecida não é pedida de
  novo (o `cards.js` anterior é o cache). Nome, tipo, civilização (no
  `color`), raridade, custo, poder, raça e ilustrador; tudo em japonês, sem
  nome oficial em inglês.
- **Preço DESLIGADO desde 14/11/2026** (`PRECO_LIGADO` no sync): os termos da
  Yuyu-tei proíbem republicar conteúdo do site sem autorização, e ela barra o
  servidor do GitHub. O pedido de permissão à loja está pendente; os preços
  lidos em 13/11 ficam em `scripts/data/duelmasters-precos-yuyutei.json`, fora
  do deploy. Ligado, era o preço de venda da Yuyu-tei
  (yuyu-tei.jp), em iene, casado pelo número impresso dentro do set
  (`chaveDoNumero`) e gravado no slot `u` em dólar pela cotação do dia. A
  loja mostra preço mesmo esgotada. Na tela, a fonte aparece como "Japão ·
  Yuyu-tei" (`market.jp`), não como TCGplayer. 20.814 (86,6%) cartas com preço
  na carga de 13/11; as temporadas de promo e os decks da CoroCoro não têm página
  de set na loja.
- **id = `dm-<id oficial>`** (`dm-dm26rp3-s001`): cada impressão (secreta,
  alternativa) é ficha própria na fonte e carta própria aqui.
- **setId = o código do produto** (`DM26-RP3`, `DMR-01`); produto sem código
  (promos, CoroCoro) fica com o valor do filtro oficial (`PROMOY5`). O kanji
  de edição vai por extenso (`DMR-16KIWAMI`). Nome do set em japonês.
- **Data do set**: a página do produto só traz 発売日 nos recentes. Os antigos
  vêm do snapshot [scripts/data/duelmasters-datas.json](scripts/data/duelmasters-datas.json),
  montado da wiki do Fandom por
  [scripts/duelmasters-datas.mjs](scripts/duelmasters-datas.mjs); 48
  produtos ficam sem data.
- **Imagem** 650×908 do site oficial, pedida pelo wsrv.nl (sem host novo na
  CSP) e guardada pelo espelho R2.
- **Rodadas**: o build diário revisita os produtos novos, o topo do filtro e
  as promos, e na loja os sets dos últimos dois anos mais um sétimo dos
  antigos; no domingo roda inteiro (`--full`).
- Sets no formato do `SECOES_BANDAI`: as expansões numeradas (DM, DMR, DMRP,
  DMnn-RP) como principais, os extras, os decks e as promos, pelo código.

### Cardfight!! Vanguard (`vanguard`)

[scripts/sync-vanguard.mjs](scripts/sync-vanguard.mjs), TCGCSV categoria 16, no
padrão do Weiß Schwarz. O jogo da Bushiroad na edição inglesa, com as cinco
eras: a série original (2011–2014), G, V, D e DZ. São 268 sets e 26,4 mil
cartas (13/11/2026), o segundo maior catálogo da família TCGCSV.

- **setId = o código impresso**, que abre o nome do grupo (`DZ-BT16: Parallactic
  Dawn` → `DZ-BT16`) e vale mais que a abreviação da fonte, que perde o
  prefixo da era em 6 grupos. Grupo sem código no nome (promos, trial decks
  antigos) fica com a abreviação.
- **Nome do set sem o código**, menos onde o título repete (o booster e o
  trial deck de uma colaboração, os dois Revival Collection): esses guardam o
  nome inteiro da fonte, porque o nome é chave no índice.
- **Paralela = carta própria**: cada SP/FR/FFR/SEC é um produto do TCGplayer
  com número e preço próprios. O preço só tem o subtipo Normal.
- **Campos limpos no sync**: a fonte grafa o tipo de mais de 90 jeitos
  ("Nornal", "Set Order/Research") e o gatilho de 38; ficam o tipo e o
  gatilho que a carta imprime. Nação no `color`, clã no `clan` (só as eras
  antigas), grau no `grade`.
- **Imagem pequena nas eras antigas**: 200 px de largura em muita carta da
  série original e da G (o que o TCGplayer tem). O site oficial não serve
  de fonte: a regra de uso da Bushiroad só libera uso sem fim comercial, conta
  receita de anúncio como comercial e proíbe converter o arquivo.
- **Promo sem foto**: a D-PR "(Foil)" usa a foto da comum, que tem o número
  anterior e a mesma arte; dez promos soltas vêm par a par de
  `scripts/data/vanguard-foto-de-outra-tiragem.json`.
- **Fora do catálogo**: 45 produtos com raridade e sem número (Energy,
  Fighter's Counter, marcadores).
- Sets no formato dos modernos da Bandai (`SECOES_BANDAI`): os Booster Sets
  de todas as eras, os extras, os decks e as promos, pelo código.

### Final Fantasy TCG (`fftcg`)

[scripts/sync-fftcg.mjs](scripts/sync-fftcg.mjs), TCGCSV categoria 24, no
padrão do Godzilla. O FINAL FANTASY TRADING CARD GAME da Square Enix, os Opus
da edição ocidental desde 2016. Não é o set "Final Fantasy" do Magic
(Universes Beyond), que mora no catálogo do Magic.

- **setId fixo por groupId**: a abreviação da TCGCSV erra (o Journey of
  Discovery vem "28" e imprime 27-xxx) e repete (dois "28", dois "30"). Os
  boosters são `OP<n>`, o número que a carta imprime antes do hífen; starters
  `ST<n>`, Boss Decks `BDC`/`BD7`, Legacy Collection `RE`. Grupo novo sem pin
  cai no número que a maioria das cartas imprime; o log avisa pra pinar.
- **Full Art** é produto próprio com o MESMO número da carta comum e vira
  carta própria, como o Hyperspace do Star Wars.
- **Nome sem o número**: o TCGplayer enfia o número no nome de quatro jeitos
  ("- 1-010C", "(2-033C)", "(PR-171)(JP)", só uma parte do número duplo da
  promo); o sync tira quando é o desta carta. Qualificador fica ("(Full
  Art)", "(Hero)", "(JP)").
- **Imagem 429×600** na maioria dos sets, abaixo dos 440 px da ficha: o CDN
  oficial da Square Enix tem o mesmo tamanho, então não há fonte melhor.
- Elemento no `color`, custo no `cost` e a série (de qual Final Fantasy é a
  carta) no `series`, que vira faceta da página do set.
- Sets no formato dos modernos da Bandai (`SECOES_BANDAI`): os Opus,
  o Legacy Collection como booster extra, starters e Boss Decks, promos.

### hololive Official Card Game (`hololive`)

[scripts/sync-hololive.mjs](scripts/sync-hololive.mjs), TCGCSV categoria 87,
no padrão do Grand Archive. O jogo da Bushiroad com a COVER, **só a edição em
inglês** (2025+): a japonesa não está no TCGplayer.

- **id = `holo-<productId>`**, nunca o número: 341 cartas dividem número e
  raridade com outra (a reimpressão num produto seguinte, a arte alternativa,
  as de torneio), e o prefixo do número não é o set — um booster traz cartas
  `hSD` e as Cheer `hY` de outros produtos. Cada produto é uma carta, e o
  qualificador do nome ("(SR)", "(Alternate Art)") fica.
- **Cada produto é Normal ou Foil**, nunca os dois; o preço base é o do
  acabamento que existe.
- **setId = o código oficial** (`HBP01`, `HSD12`, `HEB01`), tirado por regra da
  abreviação do TCGplayer, que muda de grafia a cada grupo (`BP01E`,
  `HBP03E`, `hBP08e`, `SD012E`). O Start Cheer Set (`HYS01`) e as promos
  (`HPR`) ficam fixos no `SET_FIXO`.
- **Imagem** de 500–699 px de largura em 81% das cartas (amostra de 219); o
  site oficial serve só 400×559, então não há fonte maior.
- Cor no `color`, degrau do holomem no `bloom`, tipo do Support no `subtype`;
  cor, tipo e Bloom viram facetas da página do set.
- Sets no formato dos modernos da Bandai (`SECOES_BANDAI`): Booster Pack,
  Extra Booster, Start Decks, promos.
- **Sem ilustrador**: a TCGCSV não publica.
- **Scanner**: lê o código impresso (`hBP01-001`); a reimpressão e a arte
  alternativa imprimem o mesmo código, e quem separa é a arte.

### Shadowverse: Evolve (`shadowverse`)

[scripts/sync-shadowverse.mjs](scripts/sync-shadowverse.mjs), TCGCSV categoria
73, no padrão do Vanguard. O jogo da Bushiroad com a Cygames, **só a edição em
inglês** (desde 30/06/2023): a japonesa não está no TCGplayer.

- **id = `shv-<productId>`**. O prefixo não é `sve-`: esse é do set "sve" do
  Pokémon (Scarlet & Violet Energies). O número impresso é único no jogo
  inteiro hoje, mas o id segue o productId como nos outros da TCGCSV.
- **Cada versão é um produto próprio**, com número e preço próprios: a
  Premium (foil, `BP19-P10EN`), a Super Legendary (`-SL01EN`), a Ultimate,
  a Special e a face Evolved do seguidor. O preço só tem o subtipo Normal.
- **setId = a abreviação do TCGplayer**, que é o código impresso (`BP01`,
  `CP01`, `SD01`, `SDD01`…) e não falta nem repete; promos = `SVPR`.
- **Nome do set sem o código** ("Advent of Genesis"); onde o título repete (os
  dois boosters de uma colaboração), os dois guardam o nome inteiro.
- **Nome da carta sem o número** que o TCGplayer cola ("Cannon Volley - P10EN
  (Foil)" vira "Cannon Volley (Foil)"); os qualificadores de versão ficam.
- **Imagem** de 459 a 716 px de largura (três por set, medidas em
  13/11/2026); o site oficial serve 459×641 em tudo, então não há fonte maior.
- Classe no `color`, traço no `trait`, custo, ataque e defesa; classe e tipo
  viram facetas da página do set.
- Sets no formato dos modernos da Bandai (`SECOES_BANDAI`): Booster Sets,
  colaborações e extras, decks, promos.
- **Sem ilustrador**: a TCGCSV não publica.
- **Scanner**: lê o código impresso (`BP01-001EN`, `BP19-SL16EN`) com um
  padrão próprio; 99,1 % do catálogo vira candidato certo.

### Grand Archive TCG (`grandarchive`)

[scripts/sync-grandarchive.mjs](scripts/sync-grandarchive.mjs), TCGCSV
categoria 74, no padrão do Riftbound. O jogo da Weebs of the Shore, desde o
Dawn of Ashes (2023).

- **id = `ga-<productId>`**, nunca o número: dentro do mesmo set a versão de
  colecionador repete o número da comum ("Lorraine, Blademaster" e a "(CUR)"
  são as duas 005), a "(Curio Foil)" também, e o grupo "Promotional Cards"
  junta as promos de todos os anos (149 números repetidos). Cada produto é
  uma carta, e o qualificador do nome fica.
- **Normal e Foil no mesmo produto** (`u`/`uf`), como o Riftbound.
- **setId** = a abreviação do TCGplayer em maiúscula, com hífen no lugar de
  espaço e pontuação (`DOA-1ST`, `ALC-ALTER`, `REC-MSD`).
- **Imagem 500×700** em quase tudo; o Index oficial (api.gatcg.com) tem o
  mesmo tamanho. A regra da foto da carta-irmã fica desligada: as poucas sem
  foto são Alter Edition e CSR, de arte própria.
- Elemento no `color`, classe no `cardClass`, custo (reserva ou memória) no
  `cost`; elemento, tipo e classe viram facetas da página do set.
- Sets no formato dos modernos da Bandai (`SECOES_BANDAI`): os boosters, a
  Alter Edition e os packs avulsos como extra, Starter Decks e Re:Collection,
  promos.
- **Sem ilustrador**: a TCGCSV não publica. O Index oficial tem, mas os
  códigos de set dele não batem um a um com os do TCGplayer.
- **Scanner**: o número é solto ("069") e repete; o jogo fica sem leitura de
  código, como o Sorcery.

### Sorcery: Contested Realm (`sorcery`)

[scripts/sync-sorcery.mjs](scripts/sync-sorcery.mjs), TCGCSV categoria 77, no
padrão do Cyberpunk. Três coisas que os outros jogos da família não têm:

- **O foil é outro produto.** O TCGplayer cadastra "Sea Raider" e "Sea Raider
  (Foil)" com productIds próprios. O sync junta o par numa carta com as
  versões Normal e Foil (u/uf), pelo nome sem o "(Foil)" e sem o
  "(Corrected)". Os outros sufixos (deck pronto do Alpha, box topper, promo
  de loja, "(Misprint)") são impressões próprias e viram cartas separadas.
- **Id pegajoso entre os dois produtos**: `sor-<productId do Normal>` (ou do
  Foil, na carta que só existe em foil), mas, se o catálogo anterior já tem a
  carta com o id do outro produto do par, esse fica.
- **Sem número de coleção**: o jogo não imprime, e nem a TCGCSV nem a API
  oficial têm o campo. Dentro do set a ordem é pelo nome (o `dotJoin` das
  telas pula o número vazio).

As cartas de Site são deitadas, e o TCGplayer as fotografa giradas em pé:
cabem na moldura de sempre. A API oficial (`api.sorcerytcg.com`) não é usada:
ela proíbe servir imagem da CDN deles, e a TCGCSV já dá tudo menos o artista.

### The Lord of the Rings TCG (`lotr`)

O Senhor dos Anéis da Decipher (nov/2001 – jun/2007), em
[scripts/sync-lotr.mjs](scripts/sync-lotr.mjs). O jogo acabou, então o CI só
monta `data/lotr/` do snapshot `data/vintage/lotr-pc.json`, sem rede; o
`--importar` baixa de novo o export do banco do Player's Council
(lotrtcgpc.net) e regrava o snapshot se não regredir.

- **Id = código impresso**: `1R284` vira `lotr-1r284`; Tengwar `lotr-1r1t`,
  Legends `lotr-11rf1`, Masterworks `lotr-12o195`, e o `+` do Reflections
  vira `plus` (`lotr-9rplus32`), porque o banco só aceita `[A-Za-z0-9._-]`.
- **Número** é só a parte numérica (`284`, `1T`, `F1`): a ordenação por
  número olha a primeira sequência de dígitos, e o `1` do set ordenaria
  tudo junto.
- **Variantes**: foil nas cartas de booster dos sets 1–8 e 10; o Reflections é
  todo foil; Legends e Masterworks são as foils do Shadows em diante e são
  cartas próprias, como as Tengwar (nome com `(T)`, como o MYP escreve).
- **Promos**: `lotr-00` (os 0P) e quatro sets à parte, cada um com numeração
  própria: Megasized, promos digitais do LOTR Online, série W e cartas de
  piada (os três últimos nunca foram impressos).
- **Imagens**: os scans da Decipher em `i.lotrtcgpc.net/decipher/` (357×497),
  via wsrv.nl. As pastas `double/` e `huge/` do mesmo host são cartas
  REDESENHADAS pelo PC, não scans: não usar. Os Sites são cartas deitadas; o
  popup já troca a moldura (`is-landscape`).

### Dragon Ball Z CCG (`dbz`)

O CCG da Score (abr/2000 – jun/2006), em [scripts/sync-dbz.mjs](scripts/sync-dbz.mjs).
Três títulos da mesma editora e do mesmo motor, uma seção cada na página de
Sets (`groupDbzSets`): o Dragon Ball Z CCG das 11 sagas, o Dragon Ball GT TCG
(fev/2004) e o Dragon Ball Z TCG do relançamento de jul/2005. Não confundir
com o DBZ TCG da Panini (2014–2019, a categoria 23 da TCGCSV). O CI só monta
`data/dbz/` do snapshot `data/vintage/dbz-retro.json`, sem rede; o
`--importar` relê as galerias e regrava o snapshot se não regredir.

- **Fonte**: as galerias do retrodbzccg.com (uma por set e raridade), pela API
  REST do WordPress; o título de cada imagem é `<número> <nome>`. Em oito
  sagas a galeria só tem o número, e o nome vem do kizmt/dbz-ccg-data (cópia
  do banco do dragonballzocg, commit pinado), menos no Kid Buu, onde ele
  mistura a numeração do Bojack Unbound. O que nenhuma das duas nomeia, e os
  erros de digitação da galeria, foram lidos no scan (`NOMES_LIDOS`, que vence
  as duas). O ccgtrader ficou de fora: o robots.txt dele barra agentes de IA.
- **Id = set + número**: `dbz-s3-40` (o "040" do Trunks Saga),
  `dbz-p1-p3` (o P3 dos promos do Saiyan); carta sem número leva o nome
  (`dbz-gpr-earth-dragon-ball-1-alt-art`).
- **Promos por saga**: cada saga tem um set `<Saga> Promos` (P, os previews
  PR que saíram antes dela e os resgates), que a página de Sets mostra como
  chip no cartão da saga.
- **Sem data por set**: com fonte só há o mês de 5 sets, e data pela metade
  punha o Arrival como "Último set" no topo. A ordem vem do `groupDbzSets`.
- **Sem variantes**: Limited/Unlimited/Foil existem, mas nenhuma fonte diz
  quais cartas saíram em quais; só a Silver dos 7 promos de revista do Saiyan.
- **Imagens**: os scans do retrodbzccg via wsrv.nl — 400×550 nas sagas do
  DBZ, 312×440 no GT, 250×350 no TCG de 2005.
- **Logo**: `assets/games/game_dbz-v2.webp`, recortado do sell sheet de 2000
  (procedência no README de lá). Nenhuma saga tem logo próprio, então todo set
  leva o logo do jogo, como no LOTR, no WoW e no Naruto (regra 3 do
  `docs/CATALOGO.md`).

### Gundam Carddass (`gcd`)

A linha que inaugurou o Carddass: o SDガンダムワールド 第1弾 saiu em julho de
1988 na "Carddass 20", quatro meses antes do Dragon Ball. É **jogo próprio**
(`gcd`, em `data/gcd/`), como os outros vintages: chip, cor e contagem dele, sem
misturar com o Gundam Card Game de 2025 na Coleção. Entrou em 2026-11-10 como
linha do `gundam` e virou jogo no mesmo dia (decisão do Fernando), com os
mesmos ids e o mesmo endereço; quem marcou carta nesse intervalo é levado pro
`gcd` pelo `src/migra-mbc.js`, e o `sync-gundam.mjs` não preserva mais as
`gcd-`. Em [scripts/sync-gundam-carddass.mjs](scripts/sync-gundam-carddass.mjs).

| Série | Código | Partes | Anos | No catálogo |
|---|---|---|---|---|
| SDガンダムワールド (本弾) | `wd` | 第1弾–第13弾, No.1–537 | 1988–1992 | as 13 (536 cartas: o No.124 não é de pacote) |
| 本弾: prêmios da Comic BomBom | `wdp` | No.0, No.124 e o da edição 100 | — | os 3, com foto curada |
| SDガンダム外伝 | `gd` | 第1弾–第16弾, No.1–704 | 1989–1993 | as 16 (706 cartas) |
| SD戦国伝 | `sg` | 第1弾–第4弾, 一–八十四 | 1990–1991 | as 4 (83 cartas; falta o 六十) |
| 新SD戦国伝 | `ns` | 第1弾–第4弾 | 1992–1996 | só o 第1弾 (20 cartas; falta o 十九) |
| SDガンダム聖伝 | `sd` | クエストワン e ツー | 1996–1997 | as 2 (88 cartas) |
| 機動武闘伝Gガンダム | `gg` | parte única | 1994 | 41 cartas (falta o No.031) |
| 新SDガンダム外伝, ネオバトル, SDコマンド戦記, ガンドランダー, スーパーバトル, バトル・オブ・ナイツ | — | 39 partes | 1990–1996 | — (sem fonte carta a carta) |

- **Sets** (série, 弾, ano, subtítulo): a tabela do
  [80storage](https://80storage.com/archive/sd-gundam-carddass-series/), a mesma
  fonte do `dbc`. Só o ano: a tela mostra só o ano, sem mês inventado.
- **Cartas**: o [animecollection.fr](http://www.animecollection.fr/cartes.php?idl=6)
  (catálogo de um colecionador francês) dá, por parte, o número impresso, a
  raridade (Prism/Regular) e o scan de cada carta, ~1000 px, com a marca
  d'água do site no canto. Snapshot em `data/vintage/gundam-carddass.json`
  (nunca regride). O site só responde em HTTP; a imagem sai pelo `wsrv.nl`.
- **Id = série + parte + número impresso**: `gcd-wd01-1`, `gcd-gd08-345`. O id
  fica gravado no snapshot junto do id da carta na fonte (`src`), e o refresh
  o reaproveita. Número com duas versões na mesma parte ganha sufixo:
  `gcd-gd08-345`/`-345b` e `-347`/`-347b` (dois padrões de prisma, duas
  cartas na mão).
- **Carta de duas camadas**: a No.500 do 本弾 第13弾 é a メモリアルカード em W
  prism, a camada "MEMORIAL CARD No.500" sobre o 謎の最強武者. É UMA carta (a
  parte tem 42), e a fonte lista as duas faces. A 2ª fica no snapshot com
  `face: 2` e o mesmo id, como no Dragon Ball Carddass, e não vira carta. Até
  2026-11-15 ela era a `gcd-wd13-500b`, juntada na `gcd-wd13-500` pelo
  `data/card-id-merges.json` (quem marcou fica com a 500).
- **Erros da fonte** (`CORRECOES` no sync, achados lendo o número impresso em
  cada scan): em três partes a página repete o scan de uma carta no lugar da
  seguinte — a repetida sai, e a carta de verdade fica faltando (戦国伝 六十,
  新戦国伝 十九, Gガンダム No.031); o Gガンダム numerava "31" a carta que
  imprime No.032; e a ガンマスター (No.502 do 本弾 第13弾) vinha como comum,
  sendo prisma (achada em 2026-11-15 pela contagem: a parte fecha 6 prismas,
  como o 11〜13弾 inteiro). O set mostra o total oficial (20/21, 41/42).
- **Partes de 41 e de 42** (auditoria de 2026-11-15, com o checklist do
  [dream.uijin](https://dream.uijin.com/cardlist.html) e a ficha do
  [manganokura](https://manganokura.com/carddass-kaitori-price/gundam-031)):
  o 本弾 tem 41 cartas do 第1弾 ao 第10弾 e 42 do 第11弾 em diante. O 80storage
  dá 42 pro 第3弾 porque conta o No.124, que fica entre ele e o 第4弾 e é
  prêmio de sorteio. Até essa data o 第3弾 dizia 42 e "faltava o No.124"; os
  41 endereços de carta dele trocaram "-42" por "-41", e a borda leva o
  antigo pro novo (`cartaParecida`). O mesmo 80storage dá 44 pro 外伝 第2弾,
  que tem 42 (No.43–84, o 第3弾 começa no 85): fica o que a numeração diz.
- **Prêmios da Comic BomBom** (`gcd-wdp`, as `PROMOS` do sync): o No.0
  (武者ガンダムMK-II／武者ZG／武者ガンダム) e o No.124 (ガンダムチーム), que
  imprimem o número da linha, e o da edição 100 da revista (武者五人衆), que
  não tem número. Cada uma imprime a tiragem: LIMITED 3000, 6000 e 10000. O
  No.124 manda acessar `www.carddas.com/no124`, então é bem posterior a 1988.
  Nenhuma fonte dá o ano do sorteio, e o set fica sem. Nenhuma fonte tem scan:
  a imagem e o nome lido na frente vêm das fotos das cartas que o Fernando
  mandou em 2026-11-16, em `assets/cards/gcd/` (procedência no README de lá).
  Até essa data os nomes eram os do checklist do dream.uijin ("武者3人",
  "武者5人衆"); o endereço antigo da BB100 está no `data/cartas-movidas.json`.
  Ficaram de fora: a carta de cinema 武者ガンダム＆パトレイバー ("GOLDEN PRISM
  CARD", 1989, 非売品, já com segunda fonte num anúncio do Yahoo! Auctions), a
  パラスアテネ com erro de impressão e as reedições (o 真124 do 20º aniversário
  e o 0番 復刻版 do box de DVD).
- **Número sem total**: a numeração é corrida entre as partes (o 第3弾 vai
  do No.83 ao 123) e a carta não imprime total, então a tela mostra só o
  número ("83"), não "83/41". Vale pras cartas `gcd-` no `cardCode` (navegador
  e borda). O endereço da carta segue com o total
  (`functions/_lib/slug-carta.js`).
- **Nome da carta**: nenhuma fonte acessível lista (o Suruga-ya barra robô).
  Foi **transcrito dos scans**, do japonês impresso na frente, em
  `scripts/data/gundam-carddass-nomes.json` (o cabeçalho de lá diz como foi
  lido e conferido). Correção de nome é uma linha nesse arquivo. Inglês só
  onde há nome oficial consagrado (`gundam-carddass-nomes-en.json`); o resto
  fica em japonês — meia tradução confunde mais que ajuda.
- **Nome do set** no padrão do `dbc`: `本弾 第1弾`, `外伝 第8弾「円卓の騎士」`, sem o
  "SDガンダム" da frente (é a marca da linha). Tem motivo de endereço também:
  do japonês só sobra no slug o que é latim, e "SDガンダムワールド 第1弾",
  "SDガンダム外伝 第1弾" e "SD戦国伝 第1弾" davam os três `sd-1`. O nome em
  inglês (`src/nomes-sets.js`) leva a série ("SD Gundam Gaiden Part 1 — …"), e
  o `groupGundamCarddassSets` a tira dentro da seção.
- **SD戦国伝**: a carta numera em kanji (一 a 八十四); o catálogo guarda em
  arábico, pra ordenar e buscar.
- **Cartas deitadas**: quase todas. O popup troca a moldura (`is-landscape`); o
  tile corta as pontas, como nas Climax do Weiß.
- **Lojas**: só eBay e PriceCharting, com "gundam carddass" na busca. LigaGundam,
  MYP e TCGplayer só têm o Gundam Card Game.

### Gundam War (`gw`)

ガンダムウォー, o card game japonês do Gundam da Bandai (fev/1999–mai/2011), em
[scripts/sync-gundam-war.mjs](scripts/sync-gundam-war.mjs). Foi vendido sob a
marca Carddass Masters (o pacote de loja), mas é um JOGO, com cores, regras e
decks, e não cartas de coleção de uma IP: por isso é jogo próprio, e não
seção do `cdm`, nem linha do `gundam` ou do `gcd` (regra 4.1 do
`docs/CATALOGO.md`, 2026-11-11). Só a versão japonesa: a inglesa de 2005,
o Gundam M.S. War americano e o NEX-A (2012) ficam de fora.

- **Fonte**: o site oficial (`carddass.com/cdmasters/gundamwar/`), que segue
  no ar. A lista ANTIGA (`/outdated/products/card.php?team=<facção>`, uma
  página por facção) cobre do 第1弾 ao 第23弾 e os produtos à parte até a
  EXTENSION BOOSTER3 (2009); a ATUAL (`/cardlist/`, por categoria), o 第26弾
  ao 第28弾 e as reedições de 2010–2011. Datas (mês) da Wikipédia japonesa.
  Snapshot em `data/vintage/gundam-war.json` (nunca regride).
- **Cor**: na lista antiga é o fundo da linha da carta (dois tons por cor), a
  régua do próprio site; o cruzamento com as reedições da lista atual, que
  dizem a cor por extenso, bateu em 159 de 162 cartas (as 3 restantes são
  outra carta com o mesmo número em outro produto).
- **Id = set + cor + número impresso**: `gw-s01-b-u-1` (第1弾, azul, U-1). Cada
  cor numera do 1, então a cor entra no id (`b`, `g`, `k`, `r`, `n`, `w`, `p`;
  `d` pras duais, que têm numeração própria; `x` pras 7 promos sem cor na
  fonte).
- **Reimpressão** mantém o número. A lista antiga mostra cada número uma vez,
  no produto em que estreou: os produtos de 1999–2009 que misturam reedição
  (ベースドブースター, EXTENSION BOOSTER) mostram só as cartas novas, e por isso
  nenhum set grava `setTotal`.
- **Raridade**: a da fonte (C, U, R, AR, GR, SR, IR). A lista antiga deixa
  vazia a carta sem marca, e ela fica vazia (sem chute de "comum").
- **Imagem**: a foto do anúncio da carta avulsa no Suruga-ya (o scan da frente,
  já cortado, de 273 a 730 px), liberada pelo Fernando pra este jogo em
  2027-01-01. O de-para carta → código do anúncio está em
  `data/vintage/gundam-war-imagens.json`, casado por set + cor + número com o
  nome conferido. A URL sai pelo wsrv.nl e o job do espelho copia pro R2: são
  milhares de fotos, e em `assets/` passariam da trava de arquivos do Pages. As
  miniaturas do site oficial (100–129 px) não servem. Scan curado em
  `assets/cards/gw/<id>.webp` vence a foto.
- **Faltam** (sem lista carta a carta no site): o 第24弾 e o 第25弾 (2010), a
  セレクテッドブースター「赤い彗星 シャア編」, o 入門用スターター, o
  乱世に生きる漢たち, a コラボレーションブースター2, a DXウイナーズスターター e
  o 拡張シート do 覇王の紋章.
- **Lojas**: só eBay e PriceCharting, com "gundam war" na busca.

### Saint Seiya: Carddass (`seiya`), Trading Collection (`seiyatc`) e Crusade (`seiyacr`)

聖闘士星矢 (Os Cavaleiros do Zodíaco), as cartas japonesas da marca de 1988 a
2023, em TRÊS jogos vintage, um por produto (a regra de 13/11/2026: jogo antigo
diferente = jogo próprio; ver 4.1 do `docs/CATALOGO.md`), todos pelo mesmo
[scripts/sync-saint-seiya.mjs](scripts/sync-saint-seiya.mjs): a fonte, o
snapshot (`data/vintage/saint-seiya.json`) e os nomes são os mesmos, e cada
família vai pro catálogo do jogo dela (`SERIES[…].jogo`).

| Jogo | Família (código) | Fabricante | Sets | Anos | Cartas |
|---|---|---|---|---|---|
| Saint Seiya Carddass (`seiya`, `ss-`) | カードダス (`cd`) | Bandai | Part 1 (Asgard), Part 2 「バトルメモリアル」, Part 3 「海皇の野望」 | 1988–1989 | 127 |
| | セイントパラダイス (`sp`) | Bandai | ACT.1–3 (nº 1–126 corridos) e a jumbo do Tokyo Toy Show | 1991–1992 | 127 |
| | 新生セイントパラダイス, o Reborn (`rb`) | Bandai (Premium Bandai) | três caixas com fichário | 2022–2023 | 147 |
| Saint Seiya Trading Collection (`seiyatc`, `sstc-`) | トレーディングコレクション (`tc`) | Amada | a de 2000, os dois 劇場版, TVシリーズ＆冥王ハーデス十二宮編 e o 冥王ハーデス十二宮編［完全版］, com as promos | 2000–2003 | 849 |
| Saint Seiya Crusade (`seiyacr`, `sscr-`) | クルセイド (`cr`) | Bandai | sete boosters (o clássico e o 聖闘士星矢Ω) e as promos | 2012–2014 | 474 |

O Carddass tem uma seção por série na página de Sets (`groupSeiyaSets`); o
Trading Collection e o Crusade vão pelo padrão (por ano). Os três ficam juntos
na marca "Saint Seiya" do /vintage.

- **Cartas**: o [animecollection.fr](http://www.animecollection.fr/cartes.php?idl=37)
  (o mesmo catálogo de fã do `gcd`) dá, por parte, o número impresso, a
  raridade e o scan de cada carta (~1000 px, com a marca d'água do site).
  Snapshot nunca regride. A **Part 1 do Carddass** não está lá: vem da
  checklist do [saint-seiya.it](https://www.saint-seiya.it/sito4/power/power.html)
  (scan de 350×510, também com marca d'água), que fica no próprio sync
  (`CARDDASS_P1`). Ela não imprime número; vale o rótulo do site (S1–S7 as
  prismas, 1–36 as normais). As imagens saem pelo `wsrv.nl` (o
  animecollection só tem HTTP).
- **Nome da carta**: nenhuma fonte acessível lista. Foi **transcrito dos
  scans** em `scripts/data/saint-seiya-nomes.json` (o cabeçalho de lá diz a
  convenção de cada família). Nas cenas das Trading Collection que não
  imprimem nada próprio, o nome é uma descrição NOSSA em inglês (campo
  `descricoes`), como as CR do `cdm`.
- **Nome do set** sem a marca e sem o jogo (contrato 7): "パート2「…」",
  "セイントパラダイス ACT.1", "劇場版 第1弾", "～冥王ハーデス編～". Exceções
  declaradas no `tests/nome-do-set.test.mjs`: a Trading Collection de 2000,
  cujo nome É トレーディングコレクション, e o 聖闘士星矢Ω (título do anime) no
  Crusade.
- **Crusade**: o "Carddass Masters G Crusade" do animecollection é o selo da
  caixa (CARDDASS MASTERS G) somado ao nome da linha; o nome oficial é
  【クルセイド】聖闘士星矢～…編～, do sistema Crusade da Bandai (o site oficial
  no Wayback). O número impresso (U-001, CH-001, C-001) **repete em cada cor**
  da parte, então a cor entra no id: `sscr-01-b-u-001` (azul), `-k-` (preto),
  `-g-` (verde), `-r-` (vermelho), `-p-` (roxo, o de Athena e da 小宇宙レア).
  A cor foi medida na moldura do scan e conferida contra a ordem da fonte
  (`scripts/data/saint-seiya-cores.json`); vira o filtro de cor e o de tipo
  (Unit, Character, Command).
- **Id = prefixo do jogo + parte + número**: `ss-cd02-1`, `ss-sp03-126`,
  `ss-rb01-ex05`, `sstc-m2-iii-001`, `sscr-05-g-u-020`. O id fica gravado no
  snapshot junto do id da carta na fonte (`src`). Promo que a fonte rotula por
  extenso vira sigla (`Promo 01` → `PR-01`, `Box card 1` → `BOX-1`).
- **Erros da fonte** (no sync): o filme IV numerado como continuação do III, e
  com dois blocos trocados (`NUMERO_IMPRESSO`: vale o IV-001…IV-036 da
  carta); a jumbo que imprime SPECIAL; e o C-012 verde do Crusade
  ～アスガルド・海皇ポセイドン編～, que repete o scan do U-012 (`SCAN_ERRADO`: a
  carta fica, sem imagem, com o nome da lista da loja BIGWEB).
- **Logo**: os três usam o 聖闘士星矢 dos displays de 1988, até achar o de cada
  produto (como o `narutotc`).
- **Faltam** (ROADMAP): o PP Card e o Card Game Collection (2004) da Amada, a
  outra metade do Crusade de 2014, e o CCG americano de 2004.
- **Lojas**: só eBay e PriceCharting ("saint seiya carddass", "saint seiya
  amada", "saint seiya crusade" na busca).

### Pokémon Carddass (`pcd`)

ポケモンカードダス, as cartas de máquina Carddass da Bandai com os 151 Pokémon
de Red e Green, de 1996 e 1997, em
[scripts/sync-pokemon-carddass.mjs](scripts/sync-pokemon-carddass.mjs). Não é
o Pokémon TCG (não tem HP nem ataque): a frente é a arte, o verso é a ficha do
Pokémon. Jogo próprio, e não linha do `pokemon`, pela regra de 13/11/2026.

| Set | Data | O que tem | Cartas |
|---|---|---|---|
| パート1 (`pcd-p1`) | 1996-09 | 75 Pokémon, cada um em verde e em vermelho; タイトルカード e カードリスト1–2 (verdes) | 153 |
| パート2 (`pcd-p2`) | 1996-10 | os outros 76, nas duas cores; タイトルカード e カードリスト3–4 (vermelhas) e a タイトルカードEX (azul) | 156 |
| パート3 (`pcd-p3`) | 1997-04 | 74 Pokémon, arte nova, e a SPECIAL CARDDASS FILE No.000 | 75 |
| パート4 (`pcd-p4`) | 1997-06 | os outros 77 e a SPECIAL CARDDASS "CARDDASS" | 78 |

- **Lista e nome**: quais Pokémon cada parte tem e o nome japonês saem dos
  **checklists impressos** (as カードリスト1–4 das Partes 1–2 e o verso das
  duas SPECIAL CARDDASS das 3–4), transcritos em
  `scripts/data/pokemon-carddass.json`. A Bulbapedia tem a mesma lista e
  serviu de conferência (ela troca a 045 e a 046 de parte; vale o impresso),
  mas ela e o Bulbagarden Archives devolvem o desafio do Cloudflare ao Node
  (403 em 16/11/2026), e fonte que recusa acesso automatizado não entra no
  sync (contrato 4). O nome em inglês é o oficial da espécie
  (`data/pokemon-names.js`).
- **Partes 3–4**: número, raridade (Normal, 16 Prism, a Mew Metal e as duas
  especiais Promo) e scan pelo [animecollection.fr](http://www.animecollection.fr/cartes.php?idl=19&idc=59&ids=130)
  (o mesmo catálogo de fã do `gcd`, uma página pras duas partes), snapshot em
  `data/vintage/pokemon-carddass.json`. O número da fonte foi conferido
  contra o impresso nos 153 scans. Imagem pelo `wsrv.nl`.
- **Partes 1–2**: scan das 309 cartas pelo [PokeBoon](https://pokeboon.com/all-of-the-bandai-pokemon-carddass-part-1-and-part-2-its-one-of-oldest-pokemon-card/),
  blog japonês de colecionador, numa página só (verde e vermelha de cada
  Pokémon), snapshot em `data/vintage/pokemon-carddass-pokeboon.json`
  (escolha do Fernando em 29/11/2026). São pequenos (210×300), têm a marca
  "POKEBOON JAPAN" no canto e não têm licença, como os do animecollection. As
  partes da página batem número a número com os checklists impressos. Imagem
  pelo `wsrv.nl` sem largura (não amplia). Raridade: as 12 prismas, 6 por
  parte e nas duas cores, pelo [Carddass Census](https://www.bandaicarddassvending.com/blog/1996-pokemon-carddass-vending-set),
  que usa o relatório de população da PSA (lista em
  `scripts/data/pokemon-carddass.json`); o resto Normal. Scan maior baixado
  À MÃO do Bulbagarden Archives entra por cima como imagem curada
  (`scripts/importa-scans-pcd.mjs` → `assets/cards/pcd/<id>.webp`).
- **Id**: `pcd-p1-g-025` / `pcd-p1-r-025` (a cor entra no id: as duas Pikachu
  da Parte 1 são cartas diferentes, como as cores do Crusade) e `pcd-p3-025`,
  `pcd-p4-carddass`. Sai direto do número impresso, que é fixo.
  Nas Partes 1–2 a cor vai também no nome ("Pikachu (Green)"), no padrão do
  TCGplayer pras variantes: sem ela a grade mostrava dois quadros iguais.
- **Logo**: "POCKET MONSTERS / Carddass", enviado pelo Fernando em
  30/11/2026 (`assets/games/game_pcd.webp`). Nenhuma parte tem logo próprio,
  então ele vale também como `setLogo` dos quatro sets (exceção vintage da
  regra 3 do CATALOGO).
- **A série do anime** (Anime Collection, 1998–99) virou o jogo `pcda`
  em 2026-11-30 (abaixo).
- **Lojas**: só eBay e PriceCharting ("pokemon carddass" na busca).

### Pokémon Carddass Anime Collection (`pcda`)

カードダス ポケットモンスター アニメコレクション, as cartas de máquina Carddass da
Bandai com cenas do anime e dos filmes, de 1998 e 1999, em
[scripts/sync-pokemon-anime-collection.mjs](scripts/sync-pokemon-anime-collection.mjs).
Outro produto da `pcd` (lá, arte de jogo e uma carta por Pokémon; aqui, um
fotograma por carta, com título e fala impressos), então jogo próprio.

| Set | Ano | Numeração | Cartas |
|---|---|---|---|
| パート1 (`pcda-p1`) | 1998 | 1–45 | 45 |
| パート2 ミュウツーの逆襲編 (`pcda-p2`) | 1998 | 46–72, MOVIE1–18 | 45 |
| パート3 グレン島の戦い編 (`pcda-p3`) | 1998 | 73–111, EX-1–6 | 45 |
| パート4 ミュウツー登場編 (`pcda-p4`) | 1998 | 112–149, EX-7–13 | 45 |
| パート5 ポケモンリーグ突入編 (`pcda-p5`) | 1999 | 150–194 | 45 |
| パート6 オレンジ諸島突入編 (`pcda-p6`) | 1999 | 195–233, MOVIE19–24 | 45 |
| パート7 ルギア爆誕編 (`pcda-p7`) | 1999 | 234–248, MOVIE25–54 | 45 |
| パート8 オレンジ諸島完結編 (`pcda-p8`) | 1999 | 249–293 | 45 |

- **Fonte**: o blog [ひみつつうしんのカードダス自販機](https://cotolipiyohiko.hatenablog.com/)
  (colecionador japonês; o domínio próprio cotolipiyohiko.com caiu, o
  endereço do Hatena segue no ar), um post por parte com as 45 cartas em 5
  grades 3×3, na ordem da numeração, e o texto que diz como ela corre. O
  total bate com a Bulbapedia (360) e o "1-293" com o Elite Fourum. Sem
  licença, como o PokeBoon do `pcd`. Snapshot: as URLs das 5 grades de cada
  parte (`data/vintage/pokemon-anime-collection.json`).
- **Curadoria** (`scripts/data/pokemon-anime-collection.json`): o retângulo
  de cada carta na grade, medido nas imagens, e o título, a fala e a prisma,
  lidos nas cartas (2026-11-30). Nome em inglês nosso, com os nomes oficiais
  do anime e da Pokédex. Raridade: 6 prismas por parte; nas Partes 1–6 uma
  delas é a escondida (隠しキラ, `Hidden Prism`, sob um adesivo com outra
  cena): 45, 66, 111, 149, 173 e 200. A imagem é a face que o blog
  fotografou (em algumas, o adesivo já tirado).
- **Imagem**: a carta recortada da grade pelo `wsrv.nl` (`cx/cy/cw/ch` e
  `precrop`), ~215×310, sem largura. Nenhum arquivo no repositório. O
  espelho do R2 guarda cada recorte numa chave própria (o recorte entra na
  chave: `scripts/lib/img-mirror.mjs`, `mirrorImg` no `src/shared.js` e
  `functions/_lib/img-espelho.js`, travados juntos no teste).
- **Id**: `pcda-001`…`pcda-293`, `pcda-movie01`…`pcda-movie54`,
  `pcda-ex01`…`pcda-ex13`: o número impresso, sem a parte (não repete na
  série).
- **Data**: só o ano (1998 e 1999), que é o que as fontes dão.
- **Logo**: o "Pokémon" com "Carddass Anime Series" embaixo, montado a
  pedido do Fernando em 30/11/2026 (`assets/games/game_pcda.webp`). Nenhuma
  parte tem logo próprio, então ele vale também como `setLogo` dos oito sets
  (exceção vintage da regra 3 do CATALOGO), e o nome da parte segue embaixo
  do tile.
- **Faltam** (ROADMAP): o 金・銀編 de 2000 (3 partes de 45, numeração
  própria), sem fonte aceitável.
- **Lojas**: só eBay e PriceCharting ("pokemon carddass anime collection").

### Carddass Masters (`cdm`)

A linha de cartas de coleção da Bandai (1996–2011), em
[scripts/sync-carddass-masters.mjs](scripts/sync-carddass-masters.mjs). Foram
dezenas de IPs (Gundam, Evangelion, Cowboy Bebop, Hunter × Hunter, One Piece,
Inuyasha, Bleach…), então é jogo próprio, no molde do `mbc`, e não seção do
jogo de cada marca (decisão de 2026-11-09): cada edição de uma IP é um set, e
a página de Sets tem uma seção por IP (`groupCdmSets`), as IPs na ordem do
primeiro lançamento. Têm fonte carta a carta o HUNTER×HUNTER, o
新世紀エヴァンゲリオン e a coleção do filme de 2005 do NARUTO.

- **IP nova** entra como mais um bloco no `IPS` do sync (fonte e snapshot
  próprios, `data/vintage/carddass-masters-<ip>.json`), uma chave
  `sets.category.cdm<Ip>` e uma linha no `groupCdmSets`.
- **Id = IP + set + número impresso**: `cdm-hxh-p1-29`, `cdm-hxh-p2-sp4`.
- **Nome do set** abre com a IP ("HUNTER×HUNTER パート2"): dentro do jogo é ela
  que separa as "Parte 2" de séries diferentes (contrato 7). O nome em inglês
  (`src/nomes-sets.js`) também, e o `groupCdmSets` tira a IP dentro da seção.
- **HxH, nome da carta**: a カードリスト que a Bandai imprimiu no verso das
  cartas, transcrita em `scripts/data/carddass-masters-hxh.json` (japonês no
  `nameJp`, inglês das páginas da Hunterpedia; títulos de episódio da Wikipédia
  japonesa, com o inglês da Hunterpedia). A Premium Edition não tem lista: o
  nome é o personagem, como no Hyper Battle do `hxh`.
- **HxH, imagem**: o scan da Hunterpedia é frente e verso na mesma imagem. A
  frente sai pelo `window-crop` da própria Fandom, no CAMINHO da URL: o espelho
  do R2 guarda pela URL de origem sem a query do wsrv.nl, e um recorte por
  parâmetro do wsrv sumiria lá. As cartas de episódio vêm deitadas no scan.
- **Datas só com o ano** ("2000"): a tela mostra só o ano, sem mês inventado.
- **Evangelion (1996–1997), o que entrou**: 第壱集 e 第弐集 (172 cada) e os
  dois Wide dos filmes (シト新生 e Air/まごころを、君に, 132 cada, carta larga
  2:1). Número e nome em japonês das listas de um colecionador de 1998
  (fukumitu, `www2.nsknet.or.jp`), transcritas em
  `scripts/data/carddass-masters-eva.json`; as 10 cartas do Air que ele não
  tinha foram lidas no scan (`"fonte": "scan"`). Mês de lançamento e subsets:
  エヴァンゲリオンカードのすべて (`www2.hp-ez.com/hp/evacard`).
- **Evangelion, 新劇場版:破 第2章 (2011, 72+1)**: sem lista de colecionador
  achada; a lista (`ha2`) foi lida na frente das 73 cartas, nos scans do
  animecollection.fr (2026-11-11). Número = rótulo do site (101–173, o 第1章
  vai até 100). Nome como a carta imprime (personagem, EVA em inglês, a fala
  das cenas, o lugar das paisagens); o resto marcado `"traducao": "nossa"`.
  O set leva o título do filme no lugar do da série (`prefix` no SETS_EVA) e
  tem SSP e SSSP como raridade, acima da SP ("Special").
- **Evangelion, CR (pachinko, 2008–2010, 55 cada)**: ～使徒、再び～,
  ～最後のシ者～ e ～始まりの福音～, brinde de troca nas casas de pachinko.
  Também lidas nos scans (`cr1`–`cr3`), mas a frente é arte da máquina e
  quase nunca imprime nome: vale o impresso (nome do personagem, fala,
  legenda); sem ele, quem aparece ou o subset da ficha do hp-ez e a posição
  ("Premium Reach 3"), marcado `"traducao": "nossa"` (critério da Premium
  Edition do HxH, pedido do Fernando em 2026-11-11). 01–09 são a
  タイトルナインパズル; as SP o site marca "Rare".
- **Evangelion, inglês**: personagem pelo nome corrente (wiki do EvaGeeks);
  EVA, anjo e cena como a Bandai imprimiu na frente da carta ("EVA-01", "First
  Angel Adam", "EVA-Series", "Black Moon"); episódio pelo título oficial em
  inglês. O que é tradução nossa está marcado no arquivo.
- **Fotos de anúncio** (2026-12-25): a 第弐集 (172 de 172) e a coleção do
  filme do Naruto (33 de 63) vêm do Suruga-ya, com a procedência em
  `data/vintage/imagens-lojas.json`. Na 第弐集 a loja fotografa frente e verso
  juntos e só a frente entra, com cerca de 190 px de largura; a foto grande das SP
  ("第2版") não serve, porque mostra a carta sem o dourado e sem o título.
- **Evangelion, imagem**: scan da frente do animecollection.fr (674 cartas; a
  第弐集 não está lá, ver as fotos de anúncio). O site só responde em http, e o
  wsrv.nl busca e serve em https. **Todo scan traz a marca d'água do site**
  (aceito em 2026-11-10 até termos imagem própria): `assets/cards/cdm/<id>.webp`
  substitui o scan carta a carta, sem mexer no sync.
- **Número do Wide** leva o bloco impresso: `DEATH-12`, `REBIRTH-7` e, no
  Air, `26-07` (第26話 7, com dois dígitos: até 2026-11-29 a tela desempatava
  o número por texto, e `26-7` cairia depois de `26-10`; hoje a ordem é
  natural, e os dois dígitos ficam porque estão no id). Ids:
  `cdm-eva-w1-death-12`, `cdm-eva-w2-26-07`.
- **Naruto** (2026-11-13): a coleção do segundo filme (劇場版 NARUTO 大激突!
  幻の地底遺跡だってばよ, 2005), 63 cartas: 001–054 e SP1–SP9. A fonte é uma
  LISTA, e não scan nem transcrição nossa: o 火の国庵 (site de fã, parado
  desde 2006), lido pelo `scripts/lib/hinokunian-lista.mjs`, que só aceita a
  página quando a contagem por raridade bate com o resumo que ela mesma traz.
  O nome sai do snapshot (`nomes` no bloco da IP); o inglês dos personagens
  vem do mapa do Naruto (`scripts/data/naruto-names-en.json`). Data: só o ano,
  porque as duas fontes divergem no mês (02/09 no 火の国庵, fim de agosto no
  Card Check Box). As 30 sem imagem estão no Suruga-ya, mas sem foto.
- **Ordem na tela** (2026-11-29): os blocos saem agrupados, na ordem da
  fonte (TI, OP, GR, CH… no 第壱集 e no 第弐集), pela linha do Evangelion em
  `ORDEM_DOS_TIPOS` (`src/shared.js`). Antes a grade ordenava pelo primeiro
  número e intercalava os blocos (CH1, ED1, EP1…), como nos sets do Naruto e
  do Hyper Battle; a régua de hoje está no CATALOGO, seção 3.2.

### Dragon Ball Carddass (`dbc`)

[scripts/sync-dbc-carddass.mjs](scripts/sync-dbc-carddass.mjs), dois snapshots
que nunca regridem e gravam o id: `data/vintage/dbc-dbzcollection.json` (todas as
séries) e `data/vintage/dbc-carddass.json` (o Hondan do 80storage). Levantamento
de 2026-11-12. Desde 2026-11-13 cada série paralela é um jogo próprio — Super
Battle (`dbsb`), Visual Adventure (`dbva`) e Super Barcode Wars (`dbbw`) —, com
os mesmos ids e setIds; o sync é um só e grava os quatro catálogos, e os
endereços de set que estiveram no ar sob `/games/dragon-ball-carddass` respondem
301 pro jogo novo (`SETS_MUDARAM_DE_JOGO` em `functions/_lib/jogos.js`):

| Série | Partes | Lançamento | Por parte | No catálogo |
|---|---|---|---|---|
| 本弾 Hondan | 第1弾–第30弾 + 特別弾 | nov/1988–set/1997 | 42 (o 特別弾, 81 + 2 de campanha) | todas (1.343 cartas; nome do 80storage até o 第20弾) |
| Super Battle | 1–20 | nov/1991–mai/1997 | 44 (o 19 e o 20, 46) | todas (884) |
| Visual Adventure | 第1集–第5集, Especial, '95, '95EX | jun/1991–out/1995 | 42 (a Especial, 48 com as laser) | todas (342) |
| Super Barcode Wars | パート1–4 | dez/1992–nov/1993 | 42 | todas (168) |

- **Cartas**: o dbzcollection.fr tem uma página por parte de cada série, com o
  número impresso, a raridade e o scan de cada carta, mas não o nome. O nome do
  Hondan vem do 80storage (número, nome JP, BP/DP e símbolos do verso), que
  publica ~1 parte por mês: o sync tenta as 31 e a parte nova herda o id que a
  carta já tem. Onde ele não chega (Hondan 21–30, 特別弾 e as outras séries), o
  nome foi lido no scan (`scripts/data/dbc-nomes-lidos.json`). Nome em inglês
  pelo dicionário `scripts/data/dbc-names-en.json`; sem tradução segura, fica o
  japonês.
- **Carta de duas camadas** (隠れプリズム, Wプリズム, リバース/両面プリズム):
  a Bandai conta uma, e o dbzcollection lista as duas faces com o mesmo número.
  Viram uma carta só, com a raridade pelo tipo (Hidden, Double, Metal Hidden,
  Reverse Prism). Exceção: as duas faces do No.500 do 第12弾 e do No.646/No.0 do
  第16弾 já eram cartas no 80storage e seguem assim.
- **Datas**: o mês de cada parte pela cronologia da vintcollect.com (EUC-JP),
  que bate com a do dbzcollection; os subtítulos do 26–30, conferidos no display.
- **Imagens**: o scan do dbzcollection pelo wsrv.nl (o site só serve HTTP), com
  a marca d'água dele. Scan curado entra por `assets/cards/dbc/<id>.webp` e passa
  na frente.

### Harry Potter TCG (`harrypotter`)

O Harry Potter Trading Card Game da Wizards of the Coast (ago/2001–out/2002;
encerrado em 2003): jogo vintage com slug próprio, todo ele no filtro Vintage.
Sync em [scripts/sync-harrypotter.mjs](scripts/sync-harrypotter.mjs), snapshot em
`data/vintage/hptcg.json` (nunca regride; ids pelo número oficial,
`hp-<set>-<número>`). Levantamento de 2026-09-30:

| Set | Lançamento | Impressas | No catálogo |
|---|---|---|---|
| Base Set | ago/2001 | 116 (as 1–20 só existem premium) | 116 |
| Quidditch Cup | nov/2001 | 80 + 30 premium | 110 |
| Diagon Alley | mar/2002 | 80 + 30 premium | 110 |
| Adventures at Hogwarts | jun/2002 | 80 + 30 premium | 110 |
| Chamber of Secrets | out/2002 | 140 + 55 premium | 195 |
| Decks: Diagon Alley 2-Player, Chamber of Secrets 2-Player e Theme Decks | 2002 | 8 versões exclusivas | 8 |
| Promo Cards e League Promos | 2001–2002 | 21 | 21 |

- **Cartas**: o `cards.json` do [hpjson](https://github.com/Tressley/hpjson)
  (nome, número, tipo, lição, raridade, artista, arquivo da imagem). Ele também
  traz os sets fan-made da comunidade Revival (2020→), que ficam fora. Os 6
  números que ele repete com grafias diferentes ficam com o nome impresso,
  conferido no checklist do nslists.
- **Premium = carta separada** (decisão do Fernando): toda rara das expansões tem
  a versão premium com o mesmo número, Holo no personagem e Foil no resto
  (`hp-qc-7-premium`, "Gold Cauldron (Foil)").
- **Decks e promos = sets próprios**: cada carta aponta pra de origem. A lista é
  a do price guide de promos da Pojo (revisão de 19/12/2002, lida no Wayback). As
  promos da League têm numeração própria (1–8).
- **Imagens**: as do [accio.cards](https://accio.cards) via wsrv. Do Base ao
  Adventures at Hogwarts são recriações da comunidade Revival (745×1040, com
  "PROXY NOT FOR SALE" impresso), com arte, texto, número e raridade iguais aos
  da carta (conferido contra scans reais do MYP). As do Chamber of Secrets são
  scans reais, mas só 250×350. As Lições usam a mesma imagem em todos os sets, e
  promo e foil de deck usam a da carta de origem.
- **Símbolos e logos de set**: os símbolos vêm do accio
  (`data/harrypotter/set-symbols/`). Os logos do Quidditch Cup, do Adventures
  at Hogwarts e do Chamber of Secrets vêm do site oficial da época, lido no
  Wayback (`data/harrypotter/set-logos/`). O Base Set e o Diagon Alley não têm
  logo publicado e o tile mostra o nome.
- **Lojas**: MYP (`/hp`, os cinco sets), eBay e PriceCharting. Não tem Liga,
  TCGplayer (sem categoria na TCGCSV) nem Cardmarket.

---

## Como o multi-jogo funciona

O mesmo HTML serve todos os jogos. [src/game.js](src/game.js) roda **síncrono no
`<head>`**, resolve qual é o jogo e injeta os `<script>` do catálogo daquele
`dataDir` (cada página declara o que precisa em `data-catalog="cards,indexes,…"`;
os consumidores esperam `window.SLEEVU.catalogReady`).

Ordem de decisão do jogo:

1. **página neutra** → `hub` (sem jogo, sem catálogo);
2. **`?game=<slug>`** → usa e grava a sessão;
3. **sessão guardada** (`tcg-collector-game-v1`) → último jogo escolhido;
4. **padrão** → `pokemon`.

Páginas **neutras** são as que não pertencem a um jogo só: Início, HUB, Explorar,
Decks, e todas as pessoais (Coleção, Portfólio, Vendas, Binders, Wishlist,
Graded, Hub pessoal, Badges, Backup). Elas leem os 49 jogos com catálogo de uma
vez e filtram por jogo *dentro* da página — por isso **não** carimbam `?game=`
na URL (link copiado de `/collection` não deve parecer preso ao Pokémon). Nas
demais, o jogo resolvido é carimbado com `replaceState`, senão compartilhar "os sets do Gundam"
entregaria os sets da sessão de quem abre. `/users/<handle>` é exceção: nunca
carimba.

---

## Páginas

Catálogo e navegação: `index` (landing), `hub` (grade dos jogos em atividade),
`vintage` (o acervo dos jogos que saíram de linha, em linha do tempo e por
marca), `sets`,
`detail` (set/artista/Pokémon), `cards`, `explore` (busca global em todos os
jogos), `pokedex`, `artists`, `trainers`. Só no celular (abertas pela tabbar):
`search` (a tela da paleta Ctrl+K como página, sem popup) e `account` (Perfil:
preferências, conta e atalhos — o que era o hambúrguer do header).

### Busca por código de carta

O código como a carta **imprime** ("009/094", "4/102", "OP05-119") acha a carta
em toda busca do site, seja como for que o catálogo guarde o número ("9" +
`setTotal` 94, "009" + 94, "4/102"), sozinho ou junto do nome ("Nymble
009/094", "Charizard #4"). É o padrão de mercado de pesquisa e o que o scanner
lê na borda da carta. Um lugar por camada, todos com a mesma régua (travada em
[tests/card-code.test.mjs](tests/card-code.test.mjs)):

- **cliente** (`matchesCardQuery`, todas as páginas): o haystack da carta leva
  `cardCodeForms` — número e número/total, com e sem zeros à esquerda;
  `cardCode` exibe "009/094" (o total na largura do número zero-preenchido);
- **paleta e scanner** (`cmdkCardsByCode`): fração "número/total" filtra os sets
  pelo `total` do manifest e baixa só esses chunks;
- **borda D1** (`/api/search`): termo numérico casa por **igualdade** nas suas
  escritas (`word IN ('9','009')`), não por prefixo, e o total do set é
  indexado como palavra **extra** (`cardRows`). As extras entram em **réguas**
  (uma leva por vez, sempre no fim): o deploy compara a impressão remota com a
  de cada régua anterior e só insere o que falta a partir da régua em que a
  carta está (`acrescentar` no d1-delta), sem reescrever todas as palavras do
  catálogo; com fração na busca, o **número** da carta ainda é conferido na SQL
  (a EB03-009 de um set de 94 não entra em "009/094");
- **índice estático** (decks/listas): `numberSearchForms` no número;
- **SEO** (tela da carta, decorada na borda com as peças de
  `functions/_lib/pagina-carta.js`): título, description e JSON-LD usam o
  código impresso e listam as outras escritas (`functions/_lib/card-code.js`,
  que o `scripts/lib/card-code.mjs` reexporta pro build).

### Busca completa (Explorar)

O Explorar mostra **todas** as cartas que casam com a busca, em todos os jogos,
com contagem exata e rolagem até a última — sem baixar o catálogo. Quem
responde é o `/api/search?game=all&full=1` (D1): até 10 mil cartas, as mais
relevantes primeiro, já no formato do chunk e com os preços (própria + base),
num pedido só (`mew` = 9 KB comprimidos; `dragon`, 8,3 mil cartas, ~250 KB).
Acima de 10 mil o Explorar avisa quantas existem e pede pra refinar. As regras
(em [functions/api/_search-sql.js](functions/api/_search-sql.js), travadas em
[tests/collection-api.test.mjs](tests/collection-api.test.mjs) e
[tests/search-api.test.mjs](tests/search-api.test.mjs)):

- **Casamento**: cada palavra da busca é um prefixo de palavra da carta (nome,
  set, número, artista, total do set, `nameEn` e, desde 08/10/2026, a espécie
  em inglês `pokemonName` — "charizard" acha a M2-116-ja "メガリザードンXex",
  que não tem `nameEn`); número e termo de **uma letra**
  casam por igualdade ("charizard x" quer a X). A interseção não tem corte por
  palavra abaixo de 50 mil linhas — o corte antigo de 2 mil fazia "blue eyes"
  voltar vazio e "charizard ex" achar metade.
- **Relevância** na borda: `x` = quantas palavras da busca casaram como palavra
  **inteira**; ordem `x`, lançamento mais novo. No cliente, o "Mais relevantes"
  (padrão do Explorar, `searchRelevance`) pontua pelo **nome** — inteira 3,
  começo de palavra 2, meio 1, fora do nome 0 — e desempata pelo valor: "mew"
  traz todas as Mew antes de qualquer Mewtwo. Carta de nome japonês vinda da
  borda (sem `nameEn` na mão) usa o `x`.
- **setTotal**: o D1 não guarda; o Explorar completa pelo manifest de cada jogo
  (`enrichSetTotals`) e o tile volta a "Mewtwo (063/165)".
- **Vazio da borda é a resposta**: "nenhuma carta" na hora, citando o filtro
  de jogo quando há um. Antes o vazio mandava baixar o catálogo inteiro dos 13
  jogos (dezenas de MB) só pra confirmar — um erro de digitação custava o maior
  download do site. Perde-se, de propósito, o pedaço do **meio** de palavra
  ("kachu" achava Pikachu) e os campos que a borda não indexa (raridade,
  variante, idioma). Só a borda **fora do ar** ainda cai no catálogo local.

As facetas da página de set (Raridade, Cor, Tipo, Seleção…) são declaradas **uma
vez por jogo** em `GAME_FACETS` ([src/shared.js](src/shared.js)) e derivadas dos
campos que o sync já grava na carta — então **set novo herda os filtros sem
código novo**. Cada faceta só aparece se as cartas daquele set tiverem o dado, e
uma opção presente em 100% das cartas é descartada (filtro que não filtra nada
é ruído). Vale a mesma regra do card: bloco sem dado não aparece.

Pessoais: `collection`, `portfolio` (visão financeira: patrimônio no tempo, uma
linha por jogo, valor de pastas/binders, vendas realizadas — ver
[docs/PORTFOLIO.md](docs/PORTFOLIO.md)), `wishlist`, `binders`, `sales` (vendas e trocas
organizadas em **pastas de venda** desde 2026-09-27: cada pasta com nome, preço em
lote pela referência e link público próprio, `/users/<handle>/vendas/<slug do nome>`
— o slug sai de `shared.saleFolderSlugs`, o mesmo que o perfil publica),
`pastas` (as antigas Listas, renomeadas em 2026-09-16: pedaços da coleção com
nome, cada um com link compartilhável e export próprios, checklist de set ou
avulsa — ver [docs/LISTAS.md](docs/LISTAS.md); `/listas` redireciona pra cá),
`my-decks` (galeria + editor), `decks`
(galeria pública da comunidade), `dashboard` (hub pessoal), `badges`, `backup`,
`profile`, `settings`, `login`.

"Hoje no Sleevu": `home` (2026-12-29), a página de entrada de **quem já tem conta**
e do app: destaques, faixa da coleção, mercado do dia, próximos sets e os que
saíram, novidades, cartas mais vistas da semana, acervo e blog. É pública (sem
conta, a faixa vira o convite) e é o "Início" do menu e da barra. A landing (`/`)
é a apresentação: aparece na primeira vez de quem não tem conta (digitando o
endereço ou tocando no Início) e no clique do logo; quem já a viu naquele
aparelho, ou tem conta, cai na `/home`. O `src/theme.js` faz a troca antes de a landing
pintar. Os dados vêm do `data/hoje.generated.json`, montado a cada deploy por
`scripts/build-hoje.mjs` (regras em `scripts/lib/hoje.mjs`); as mais vistas, da
função `cartas_da_semana` do Supabase; os posts, da tabela `posts`.

Conteúdo/institucional: `about`, `help`, `faq`, `privacy`, `terms`, `delete-account`
(exigida pelas lojas de app: não mudar o endereço), `parents` (para pais e
responsáveis; muda junto com o [docs/RISCOS-MENORES.md](docs/RISCOS-MENORES.md) e explica
o controle dos pais: `src/responsavel.js` guarda os jogos liberados no aparelho, com PIN, e
`src/escondidos.js` some com os outros; tela nova que liste jogo ou carta consulta
`window.TCGEscondidos?.fora(jogo)`), `whats-new`
(as Novidades; renderiza `data/changelog.json`, e toda nota nova acerta também a
data do `data/changelog-ultima.json`, que acende a bolinha do menu), `admin` (só o dono).

Blog: `blog` (lista) e `/blog/<endereço>` (post), montados na borda por
`functions/blog/` a partir da tabela `posts` do Supabase, e `blog-editor`
(onde se escreve — só quem está em `blog_editores`, papel separado do admin).
Publicar é instantâneo, sem deploy. Ver [docs/BLOG.md](docs/BLOG.md).

Catálogo público, sempre em inglês e aninhado (2026-09-30): `/games` (todos os
jogos), `/games/<jogo>` (a tela de Sets), `/games/<jogo>/<set>` (a tela do set)
e `/games/<jogo>/<set>/<carta>` (a tela do set com o popup da carta aberto).
Desde 2026-10-01 cada endereço é a tela do APP, servida pela borda
(`functions/games/`) com título, JSON-LD e o texto que o robô sem JS lê já no
HTML; `/detail?type=set&…` segue funcionando e a barra passa pro endereço do
set. Os endereços antigos (`/set/…`, `/card/…`, `/sets?game=…`) respondem 301
pro novo. Registro dos jogos em `functions/_lib/jogos.js`; regras e armadilhas
em [docs/SEO.md](docs/SEO.md).

Pré-renderizadas no build: `games.html`, `artist/<slug>.html` e
`deck/<slug>.html` — HTML estático em inglês com título, meta, Open Graph,
JSON-LD e a lista já dentro, pra o Google indexar conteúdo em vez da casca da
SPA. A variante `games/<jogo>/<set>-en.html` deixou de ser escrita em
2026-12-04: a raiz de todo jogo já é em inglês, e o `-en` leva 301 pra ela
([docs/IDIOMAS.md](docs/IDIOMAS.md)).

---

## Estrutura

```
src/        app shell (JS global, sem bundler). shared.js é o núcleo (~9,4k linhas):
            stores, i18n, render, preview, busca, imagens, sync, service worker.
            game.js resolve o jogo; theme.js carrega tema e traduções.
data/       catálogos por jogo (data/ = Pokémon; data/<jogo>/ pros demais),
            índices, preços, logos de set espelhados e snapshots vintage.
scripts/    sync de cada fonte + build (merge, split, prerender, hash, lint, D1).
functions/  Cloudflare Pages Functions (API na borda).
supabase/   migrações SQL versionadas + templates de e-mail.
tests/      node:test (sem framework externo).
docs/       BACKEND.md, COPIA-BANCO.md, DECKS.md, LISTAS.md, PORTFOLIO.md, PRECOS.md, COMMUNITY-PRICES.md e BLOG.md.
```

Não há `package.json`: as ferramentas do build (esbuild, wrangler) são chamadas
via `npx --yes` no CI, e o cron do push usa `npm install --no-save web-push@3`.
**Pegadinha ao instalar algo localmente:** sem `package.json`, um `npm install
<pacote>` na raiz PODA o que já estava em `node_modules` — instale sempre com
`--no-save` e reinstale o que sumir.

Ferramentas que rodam à mão (não estão em workflow nenhum):

| Script | Para quê | Pré-requisito |
|---|---|---|
| `scripts/smoke-pages.mjs` | abre 24 páginas em navegador real e acusa erro de console/página vazia | `npm install playwright --no-save` + servidor local |
| `scripts/diff-computed-style.mjs` | confere que o `split-css.mjs` não mudou nenhum estilo computado (antes × depois, em duas portas) | idem |
| `scripts/test-d1-search.mjs` | prova a busca da borda contra um SQLite real | `node scripts/build-d1.mjs` (gera `out/d1-cards.sql`); com o dump desatualizado ele acusa falhas que não são do código |
| `scripts/seo-meta.mjs` | codemod de `<head>` do rebrand — **destrutivo, reescreve todos os HTML** | commit limpo e revisar o diff depois |
| `scripts/build-og-image.mjs` | regera o `og-image.png` e o `og-image-pt.png` (a imagem que aparece quando alguém compartilha um link) a partir dos templates `scripts/og/og-image.html` e `og-image-pt.html` | Chrome/Chromium instalado (ou `CHROME_PATH=/caminho/do/chrome`) |
| `scripts/decodifica-erro.mjs` | traduz a fonte de um erro de JS do `/admin` (`shared.<hash>.js:linha:coluna`, minificado) pro arquivo e a linha do repositório, pelo `.map` que o deploy publica; leva que saiu do ar vai com `--origem` do deploy daquele dia (ver [docs/PLANO-TECNICO.md](docs/PLANO-TECNICO.md)) | nada (o `fetch` do Node 22) |

### Imagem de compartilhamento (og-image)

O que o WhatsApp, o X e o Facebook mostram ao colar um link do site é o
`/og-image.png` (1200x630), apontado pelo `og:image`/`twitter:image` das
páginas da raiz e pelo `scripts/seo-meta.mjs`. Ela é em **inglês** desde
2026-12-04, como o resto da raiz; o blog, que segue em pt-BR, aponta a cópia em
português, `/og-image-pt.png` (o `tests/html-en.test.mjs` cobra os dois lados).
Três exceções sobrescrevem essa imagem
genérica: as páginas de set pré-renderizadas usam o logo do set
(`prerender-catalog.mjs`), a `detail` na borda usa a arte da carta
(`functions/detail.js`) e o perfil público usa a carta mais valiosa — no
perfil (`functions/users/[handle].js`) e no link de cada pasta de venda
(`functions/users/[handle]/vendas/[pasta].js`, que também troca título e
descrição pelos da pasta). As duas rotas de `/users/` dividem a consulta do
perfil em `functions/users/_perfil.js`.

O PNG é **gerado**, não desenhado à mão: o conteúdo mora no
`scripts/og/og-image.html` (e no `og-image-pt.html`, o do blog; os dois com o
mesmo `og-image.css`: HTML+CSS comum, com a Outfit e a paleta do site) e o
`build-og-image.mjs` fotografa os dois num Chrome headless. Mudar a chamada é
editar texto e rodar o script — antes disso era um bitmap solto no repo, sem
fonte, e por isso a arte ficou anos anunciando "Pokémon · Lorcana · One Piece ·
Naruto" enquanto o site já tinha 13 jogos.

Fora do CI de propósito: comparar bytes de renderização entre versões do
Chromium daria falso positivo em todo bump. O PNG é versionado; regere e
commite quando mudar.

**Depois de trocar a arte:** as redes guardam a prévia pela URL DA PÁGINA, não
pela da imagem — renomear o PNG não adianta. Force o re-scrape no
[Sharing Debugger](https://developers.facebook.com/tools/debug/) do Facebook e
no [Card Validator](https://cards-dev.twitter.com/validator) do X; o WhatsApp
solta sozinho em algumas semanas.

### Fotos do scanner (`/scanner-fotos`)

Tela interna em que o dono fotografa cartas de verdade pro teste do scanner novo
(docs/PLANO-SCANNER-2.md, Fase 1): escolhe a versão exata, tira cinco fotos em
condições diferentes e baixa um ZIP. As fotos ficam no IndexedDB do aparelho e
não vão pra servidor. No computador, `node scripts/scanner-fotos.mjs <zip>`
confere e junta em `data/.cache/scan-fotos/`. Tudo em `src/scanner-fotos.js`.

### Painel `/admin` (2.0)

A entrada é um painel leve: acessos em 3, 7 e 30 dias, mapa dos países, o que
precisa de atenção e um cartão por categoria. Cada categoria tem endereço próprio
(`/admin/precos`, `/admin/saude/robos`), de dois tipos: o uso (Acessos,
Divulgação, Usuários, Engajamento, Jogos e procura) e o site (Catálogo, Preços,
Lojas, App, Saúde técnica). O [docs/ADMIN.md](docs/ADMIN.md) diz o que cada tela
mostra, de onde vem e como uma IA lê os mesmos dados. A análise da medição, o
que cada gráfico quer dizer e o plano do app estão em
[docs/PLANO-ANALYTICS-3.md](docs/PLANO-ANALYTICS-3.md). Área nova do site =
uma linha no `AREAS` do `src/admin.js`.

#### Registros de qualidade

O cartão do Resumo e a linha diária usam registros por mil páginas. O
total histórico de `admin_pulso` inclui eventos externos e recuperações.
O quadro de Qualidade carrega depois do Resumo e usa a mesma consulta
`admin_erros` de Saúde técnica › Erros. São dias corridos com filtros próprios.
A lista de até 200 assinaturas pode cobrir só parte do total. O painel
mostra quantos registros ficaram fora. Não é preciso migrar o banco.

A origem é estimada pela mensagem e pela fonte. Abrir uma página no
Instagram não transforma uma falha do site em erro do aplicativo. O
`_AutofillCallbackHandler` do preenchimento automático do Instagram e do
Facebook no iPhone conta como app externo pela mensagem, porque a pilha
aponta para a própria página. Uma
folha de estilo local, um script ou uma fatia do catálogo têm uma nova
tentativa em caso de erro. O site registra um único desfecho por recurso
e resultado na página, respeitando os limites de envio. `recuperado`
indica sucesso na segunda tentativa e `persistente` indica nova falha.
Os lotes de cartas usam a segunda tentativa que já tinham. Recursos
antigos sem resultado ficam em “Sem conclusão”. O detalhe por aparelho
e os filtros ficam em Saúde técnica › Erros.

### Kit para parceiros (PDF)

O material que vai pra loja, anunciante e investidor sai do `/admin` ›
Divulgação › Para parceiros: um documento A4 de 4 páginas (capa com o wordmark e o
que é o Sleevu, público, intenção de compra, como trabalhar junto, metodologia
e contato), com os números do período escolhido. A aba mostra a prévia fiel e
o botão abre a impressão ("Salvar como PDF"). Tudo em `src/admin.js`
(`tabParceiros`) e na seção `.adm-kit` do `styles.css`:

- **Paleta fixa**: o `.adm-kit` redefine as variáveis do tema, então o PDF sai
  igual em qualquer tema; `print-color-adjust: exact` é o que faz fundo e
  barra saírem no papel.
- **Página**: o `@page { size: A4; margin: 0 }` é injetado pelo `admin.js` só
  enquanto a aba está aberta (no `styles.css` valeria pra impressão de
  qualquer página). Sem margem, o navegador também não carimba título e URL
  do painel no papel; o nome sugerido do arquivo vem do `<title>`, trocado na
  hora de imprimir.
- **Números do catálogo** (`KIT_CATALOGO`): os mesmos da `.lp-stats` da home e
  do og-image — o `tests/admin-charts.test.mjs` cobra os três.

---

## Dados: modo local × modo manifest

- **Local (`MANIFEST = false`)**: as páginas carregam os `cards.js`/`indexes.js`
  versionados do jogo. Funciona sem rede e é o que se vê ao rodar o http-server.
- **Produção (`MANIFEST = true`)**: o deploy flipa a flag por `sed` e as páginas
  passam a usar os `*.generated.js` mesclados + **chunks por set**
  (`data/<jogo>/sets/<setId>.json`), baixados sob demanda com concorrência
  limitada. A página de detalhe baixa só os sets das cartas exibidas; a Pokédex
  não baixa carta nenhuma (roda só com os índices + a coleção do `localStorage`).
  Os crus do modo local (`cards.js`, `indexes.js`, `pricing.js`,
  `indexes-<chave>.json`) **não sobem**: a poda do deploy
  (`scripts/poda-deploy.mjs`, 2026-11-14) tira cada um que tem o par gerado do
  lado, junto com os logos de set que nenhum arquivo cita. Probe de produção
  confere o `manifest.generated.js`, nunca o cru.

Também são fatiados no build, pela mesma lógica de "não baixe o que não usa":
os índices (`indexes-sets.json`, `indexes-pokedex.json`, …), os preços por set
(`split-pricing.mjs`, flag `pc` no manifest), as traduções por idioma
(`split-i18n.mjs`) e o CSS por área (`split-css.mjs`). A tabela de áreas
(prefixo de classe → páginas que recebem a folha) mora em
`scripts/lib/css-areas.mjs`, e o `check.mjs` barra a página que desenha uma
classe de área sem estar na lista dela — em produção ela chegaria sem estilo.

**Durabilidade**: o catálogo validado é versionado de volta no repo pelo próprio
build (commit `[skip ci]`), e o sync faz união preservadora — carta que some da
API é mantida. API morta = catálogo congela, nenhum item de portfólio some.

---

## Sincronizar catálogos

Pra adicionar carta, set, linha ou jogo, o passo a passo e os contratos estão
em [docs/CATALOGO.md](docs/CATALOGO.md).

Cada jogo tem seu script e roda sozinho:

```bash
node scripts/sync-tcgdex.mjs pt          # Pokémon (idioma por vez)
node scripts/sync-lorcana.mjs            # Lorcast
node scripts/sync-onepiece.mjs           # TCGCSV
node scripts/sync-magic.mjs              # Scryfall
node scripts/sync-ygo.mjs                # TCGCSV (o maior)
```

O `sync-tcgdex.mjs` aceita `--sets base1`, `--force`, `--concurrency N` e
`--include-digital` (o Pokémon TCG Pocket, digital, é excluído por padrão).
Todos guardam cache em `data/.cache/` e refazem tentativas com backoff — se a
execução for interrompida, rodar de novo só busca o que falta.

Depois do sync do Pokémon, o `merge-catalogs.mjs` funde os cinco idiomas num
catálogo só (ids com sufixo de idioma, espécies canonizadas pelo `dexId`).

### Preço do Pokémon: por impressão, de três fontes

A tabela `data/pricing.generated.js` guarda, por carta, `{ u, e, v?, b?, g? }`:
`u` = USD da impressão principal, `e` = EUR do Cardmarket, **`v` = USD de cada
impressão** (`Normal`, `Holo`, `Reverse`, `1st Edition`), `b` = BR (MYP), `g` =
graded PSA (PPT). O cliente (`cardValue`) e o manifest (`setValueBuckets`)
escolhem a impressão da variante do tile em `v` e caem em `u` — a régua vive em
[scripts/lib/pricing.mjs](scripts/lib/pricing.mjs) e é espelhada no `shared.js`
(teste cruzado em `tests/pricing-variants.test.mjs`). Entre a entrada da carta
localizada (-pt/-ja) e a da carta base vale a de melhor fonte, pra mesma
impressão não mostrar dois valores conforme a bandeira.

**A ordem das fontes segue a moeda de quem lê** (decisão D2, 28/11/2026): em
real vale BR (MYP) > USD > EUR; em dólar e euro vale USD > EUR > BR, e o MYP
convertido fica de reserva — assim o valor é o do mercado que a pessoa lê, o
mesmo dólar do TCGplayer que a borda escreve na página da carta. A régua é uma
só no `cardValue`, no `pickPricingRef` (cliente e `scripts/lib/pricing.mjs`) e na
soma do set: o manifest guarda `vb/vu/ve` na ordem do real e, **só no set em que
a soma de dólar/euro difere**, o `vx` (`{ vb?, vu?, ve? }`) com a outra. Sem `vx`
(manifest de antes dele, ou set igual nas duas réguas) o `src/app.js` usa
`vb/vu/ve`. O `enrich-manifest` zera os campos de valor a cada passada, porque o
manifest do cache do build rápido traz os do build anterior.

**Quem manda em quê (decisão de 19/09/2026).** A pergunta volta sempre que a
TCGCSV chega na frente num lançamento, então fica escrita: a **TCGdex é o
CATÁLOGO** (o que a carta é) e a **TCGCSV é o PREÇO** (quanto ela vale), e o
inglês NÃO sai da TCGdex. O motivo é medível — a TCGCSV espelha o TCGplayer,
que não publica artista, tipo, estágio nem texto de carta:

| idioma | cartas | só-TCGCSV | com artista | com tipo |
|---|---|---|---|---|
| EN | 21.751 | 0,5% | **95,6%** | 84,3% |
| JA | 21.662 | **48,7%** | **48,8%** | 47,5% |
| PT | 14.339 | 0,2% | 96,6% | 84,1% |

O japonês é o experimento que já rodou: onde a TCGCSV domina, **metade do
catálogo fica sem artista e sem tipo** — e é disso que vivem a página de
Artistas, os filtros por tipo e a Pokédex. Trocar o EN pela TCGCSV faria o EN
virar o JA. Some-se que o TCGplayer só vende EN e JP (sem TCGdex, PT e ZH
deixam de existir), que a carta PT sem arte herda a imagem da EN pelo mesmo id
base (`30th-001-pt` → `30th-001`) e que o de-para do pokemontcg.io é indexado
por id da TCGdex. A vantagem da TCGCSV num lançamento é de **1 a 2 dias** (o
30th Celebration saiu 16/09 e a TCGdex publicou em 17–18/09) — e essa janela é
coberta pelo import automático abaixo, sem custar o resto.

As fontes, da pior pra melhor (a última a escrever vence no merge):

1. **TCGdex** — vem embutida no card (`compactTcgdexPrice`); pra muita carta EN é
   só o piso do Cardmarket, promos vêm sem preço, e o cache por set segura até 7 dias.
2. **PPT** (`sync-ppt.mjs`) — por crédito, 3x/semana, com teto de tempo; hoje
   vale pelo **graded** (`g`) e pelo que a TCGCSV não cobrir.
3. **TCGCSV** (`sync-tcgcsv-pokemon.mjs`) — TCGplayer por `subTypeName`, grátis,
   **todo dia**, EN e JP. Casa set ↔ grupo pelo nome normalizado (+ pins em
   `data/tcgcsv-set-map.json`, que aceitam groupId **ou o nome do grupo**) e
   **confirma pelo conteúdo** (metade dos números batem, senão o set fica com a
   TCGdex). Número que não bate ainda tenta pelo **nome das cartas**
   (`matchGroupByName`): é o que salva a **Classic Collection**, que a TCGdex
   numera em sequência (001–030) e o TCGplayer pelo número original da carta
   reimpressa ("Blastoise - 2/102"). Só casa nome inequívoco e **nunca**
   sintetiza carta — o número de lá não serve de id. Nos sets japoneses de
   1996–2001 o TCGplayer nem numera as cartas, e o par carta ↔ produto fica
   gravado, conferido na foto, em `data/tcgcsv-ja-produtos.json`
   (`matchGroupByProduct`). Seis deles (Base, Fossil, Rocket, Neo 1, 2 e 4) têm
   marca d'água na foto de lá e usam a imagem curada de `assets/cards/pokemon/`,
   que o merge põe só em carta sem imagem, ou com a do TCGplayer (é o caso do
   `SVM` e das caixas `smB`, `smK` e `SVN`, importados sem foto); o par deles
   vale só pro preço (`semFoto`). Em EN o mesmo vale, em `data/tcgcsv-en-produtos.json`,
   pros sets que o nome não acha (McDonald's, energias, promos soltas) e pros
   Trainer Kits, em que um grupo do TCGplayer vale pelas duas metades. Em JP o código do grupo ("SV4a: …",
   "S-P Promotional Cards") é o `setId`; código sem chunk nosso = set que a TCGdex
   não tem e é **importado inteiro** (ids `<CODE>-<número impresso>-ja`, como a
   TCGdex escreve, pinados pelo chunk versionado, série pelo prefixo do código);
   código repetido em vários grupos sem chunk ("SV: …" nos decks iniciais) é
   ambíguo e fica de fora até ganhar apelido por nome de grupo em `ja.alias`. Em EN, set inteiro só entra por
   **pin** (`enImport` no mesmo JSON): o TCGplayer cria o grupo na pré-venda e
   lista os singles no lançamento, e a TCGdex leva dias — foi assim que o
   "30th Celebration" (16/09/2026) chegou no dia, como no Collectr e no Dex,
   que montam o catálogo em cima do grupo do TCGplayer. O pin escolhe o `setId`
   — uma APOSTA no id que a TCGdex vai usar, pra as cartas casarem em vez de
   duplicar (quando a aposta erra, ver "Aposentadoria" abaixo) —, nome, série
   e data; ids levam o número como impresso (`cel30-001`, convenção SV/ME) e o
   mesmo numerador com denominadores diferentes (Classic Collection: "2/102" e
   "2/132") vira duas cartas. Desde 19/09/2026 o pin é só a exceção: grupo EN de
   era moderna ("ME: …", "SV##: …"), publicado nos últimos **90 dias**, sem set
   nosso e com pelo menos **20 singles numerados** entra SOZINHO, com setId
   provisório tirado do nome ("ME: Delta Reign" → `delta-reign`). O que segura
   a mão é a aposentadoria automática (abaixo): quando a TCGdex publicar com o
   id dela, o provisório morre e a conta de quem marcou migra. A janela de 90
   dias é o que impede o primeiro build de importar a lista histórica inteira.
   O que não for elegível continua saindo no log como candidato a pin. Roda com
   `--dry-run`, `--en`/`--ja`, `--set a,b`, `--no-import`, `--no-auto`.

**Aposentadoria do set importado.** A aposta do `setId` do pin ERRA: o "30th
Celebration" entrou em 16/09/2026 como `cel30`/`cel30cc` (modelados no
`cel25`/`cel25cc` de 2021) e dois dias depois a TCGdex publicou o mesmo par
como `30th`/`30th-c`. A única guarda do pin era o id EXATO, então os chunks
dela nasceram AO LADO dos nossos — 4 coleções de 30 anos na tela de Sets onde
existem 2. Quem resolve é o `retire-imported-sets.mjs`, em todo build, depois do
`sync-tcgdex` e antes da TCGCSV e do merge:

- **Quem é duplicata**: chunk de set importado que tem um irmão da TCGdex com
  metade dos nomes de carta EM MÃO DUPLA (metade dos nomes de A em B *e* dos de
  B em A — ver `lib/set-supersede.mjs`). A mão dupla é o que impede uma Classic
  Collection de casar com o set original que ela reimprime. Nome de set e data
  não entram na conta: a TCGdex escreve "30th Classic Collection" e o TCGplayer
  "ME: 30th Celebration Classic Collection". Empate entre dois candidatos vira
  aviso no log, nunca exclusão.
- **Import japonês com id nosso** (25/12/2026): o nome não serve de régua, porque
  a PPT escreve em inglês e a TCGdex em japonês. O par sai da **foto**: o mesmo
  produto do TCGplayer dos dois lados, também em mão dupla. Carta sem foto casa
  pelo número, se a numeração se preservou. Foto de produtos diferentes no mesmo
  número é outra carta: ou tem exceção escrita em `ja.produtos`, ou fica
  congelada. Só entra na conta o set com id escolhido por nós, no pin `jaImport`
  do `tcgcsv-set-map.json`; o que entra pelo código da embalagem cai no mesmo
  chunk quando a TCGdex publica (nove sets têm código diferente lá: ver
  [docs/CATALOGO.md](docs/CATALOGO.md), 3.3). Foi o caso do `svpj`, importado da
  PPT em 30/06/2026 e publicado pela TCGdex como `SV-P` em 25/08: as 217 cartas
  dele apareceram em dobro por quatro meses. Depois de aposentado, o grupo da PPT
  passa a dar preço e nota PSA ao set que ficou.
- **Quem vence**: sempre a TCGdex. O id dela é o canônico (as edições PT/ZH
  nascem com ele, o de-para do pokemontcg.io é indexado por ele) e o dado é
  melhor (artista, tipo, estágio).
- **Ninguém perde carta**: o de-para de `cardId` vai pro
  `data/card-id-merges.json` (VERSIONADO — o chunk velho some nesta rodada e
  nenhum build futuro recalcularia o par) e é carimbado no `src/shared.js`
  (marcador `SLEEVU_ID_MERGES`, como o `apply-img-mirror`). O app migra a
  coleção, wishlist, decks, binders, custos e preço-alvo de cada navegador uma
  vez, e reescreve também o blob que vem da nuvem de um aparelho ainda não
  migrado. Troca de prefixo (`cel30-001` -> `30th-001`) é uma linha; numeração
  diferente (a Classic Collection é sequencial na TCGdex e pelo número original
  no TCGplayer) é par a par. O `lint-catalog` conhece o arquivo: id que sumiu
  mas tem destino vivo não é perda, é aposentadoria.
- **O set não fica em branco**: a TCGdex publica antes da arte de parte das
  cartas (o "30th Classic Collection" chegou com as 30 sem imagem), então a
  imagem que só o chunk aposentado tinha viaja no mesmo arquivo e o
  `merge-catalogs` a carimba em todo build, só onde a imagem está VAZIA — se
  apaga sozinha quando a TCGdex publicar a dela. Do import japonês viajam do
  mesmo jeito o nome em inglês (`names`, também só no vazio) e a versão
  (`variants`, que vence a fonte: a TCGdex lista toda promo japonesa como Normal,
  e 65 das 217 só existem em Holo). A cópia guardada como Normal muda de versão
  junto com o id.
- **Quem marcou a mesma carta nos dois sets** fica com a **maior quantidade** de
  cada condição, sem somar, quando a aposentadoria é `repetido` (a do set
  japonês). Os dois conviveram no site, e a segunda marca costuma ser da mesma
  carta. A remoção feita num id só não apaga a carta que está no outro. Nas
  demais aposentadorias a quantidade soma, como sempre.
- **Link antigo com o id** (`/games/<jogo>/_id/<id>` do compartilhar e
  `/detail?type=set&setId=…`): a borda lê o de-para e responde 301 na carta ou no
  set de hoje ([functions/_lib/aposentados.js](functions/_lib/aposentados.js)). O
  endereço com o nome da carta é do registro `data/cartas-movidas.json`.
- **Carta sem par nunca some** (20/09/2026): o de-para tenta pelo nome e, quando
  a numeração se preservou entre as fontes, pelo **número** (nome que a régua
  não previu, "Team Rocket's Mewtwo ex" × "Mewtwo ex"). O que ainda sobrar fica
  **congelado** no chunk aposentado, cada carta com `retired: <setId novo>`: o
  merge marca a entrada do manifest, a tela de Sets, a contagem, o detalhe e o
  pré-render a escondem, e o id segue resolvendo na coleção, no popup e na
  busca. Antes a carta ia pro log como "id perdido" e sumia da conta — e o lint
  travava o deploy até alguém aceitar a perda à mão.
- **O carimbo viaja com o snapshot**: o `retire-imported-sets` injeta o de-para
  no `src/shared.js` (`SLEEVU_ID_MERGES`) e o passo "Versiona snapshot" commita
  o arquivo junto com `data/` — antes só o JSON voltava pro repo e o
  `tests/id-merges.test.mjs` quebrava o CI no push seguinte. O link
  `?card=<id velho>` também é reescrito pro novo antes de a página olhar a URL,
  como o link de set já era.

**Guarda do add-on-miss.** Carta que a fonte de preço tem e a TCGdex não só entra
no set se o número segue o **padrão de numeração** do chunk (`missAllowed`):
promo JP "227/S-P" que o TCGplayer lista dentro do "SWSH Promo" não vira mais
`swshp-227` com bandeira dos EUA. A guarda vale no sync e no merge (o artefato
pode vir do cache). O `report-price-coverage.mjs` imprime no deploy a cobertura
por idioma, as cartas sintetizadas e toda cotação acima de US$ 5.000.

Sets JAPONESES não têm logo na TCGdex — o payload de `/v2/ja/sets/<id>` vem sem
o campo e o CDN dá 404. O `mirror-ja-set-logos.mjs` traz esses logos do
Bulbagarden Archives (de-para de arquivo CURADO dentro do script), guarda em
`data/set-logos/ja/` e carimba o `setLogo` dos chunks. O carimbo roda em todo
build (`--no-fetch`, sem rede); baixar logo novo é passo local. O nome do set em
inglês é assunto separado, do `JA_SET_EN` no `shared.js`.

Utilitários: `lint-catalog.mjs` (falha em corrupção dura — ids duplicados,
catálogo zerado), `report-catalog-coverage.mjs` (cobertura por idioma e era,
informativo), `enrich-ja.mjs` + `sync-bulbapedia-ja.mjs` (v2 japonês, ver
"v2 — japonês"), `mirror-*-set-logos.mjs` (espelha logos de set localmente), `mirror-r2.mjs` (espelha as imagens de carta no R2, ver docs/BACKEND.md),
`build-set-id-map.mjs` (de-para TCGdex→pokemontcg.io pras imagens EN que faltam),
`sync-price-history.mjs` (histórico de preços sem servidor: lê o acervo — R2,
produção e cache do runner, fica a cópia mais adiantada —, anexa o snapshot de
hoje, republica e grava a cópia durável no R2; emite também os deltas, os
"maiores altas e quedas" e o **índice de mercado** de cada jogo, que é o
benchmark do gráfico do Portfólio; o acervo segue o de-para de id do
`card-id-merges.json`, então carta aposentada não perde a série).

---

## Modelo de carregamento do Pokémon EN — v1

Fixado em 20/09/2026 como a **v1**: é a régua contra a qual os outros idiomas
(JA, PT, ZH) vão ser trazidos, e não se reabre sem motivo medido. Um jogo
inteiro, ponta a ponta, em cinco camadas:

| camada | quem manda | onde vive | cadência |
|---|---|---|---|
| **catálogo** (o que a carta é) | TCGdex, e o inglês NÃO sai dela | `data/sets/en/*.json`, versionado a cada build | diário 06:20 UTC + sexta 21:00 |
| **lançamento** (1–2 dias antes da TCGdex) | TCGCSV, por pin `enImport` ou janela automática (era moderna, 90 dias, 20+ singles) | chunk provisório, aposentado quando a TCGdex publica | mesma rodada |
| **preço** (quanto vale, por impressão) | TCGCSV > PPT > TCGdex; BR (MYP) por cima quando existir | `pricing.generated.js`, fatiado por set no build | diário; PPT/MYP 3×/semana |
| **histórico** (o que não se compra depois) | `sync-price-history`: diário 60d, semanal 1 ano, mensal depois | acervo no **R2** (`_history/`), cópia estática em produção, cache do runner | 1 ponto por dia |
| **imagem** | TCGdex; pokemontcg.io onde ela não tem scan | espelho no R2 (`img.sleevu.app`) pros hosts completos, origem atrás na cadeia | job diário 14:00 UTC |

O **id é o contrato**: `<setId TCGdex>-<número impresso>` em EN, com sufixo de
idioma nos demais. Coleção, wishlist, decks, binders, custos, histórico de
preço, D1 e páginas pré-renderizadas são indexados por ele. Por isso as
garantias de durabilidade são todas sobre o id:

1. **Carta indexada nunca some.** `preserveMissingCards` no sync (API removeu =
   congela), chunk versionado no git, lint que **falha o deploy** se um id
   publicado sumir ou passar a apontar pra outra carta.
2. **Id que muda tem de-para.** `data/card-id-merges.json` (append-only,
   versionado) + carimbo no `shared.js` commitado junto: localStorage migra uma
   vez por navegador, o blob do Supabase é reescrito no pull, o histórico de
   preço muda de chave, e os links `?setId=`/`?card=` velhos são reescritos.
   Carta sem par fica **congelada** no chunk (`retired`), fora da lista de sets
   e viva na conta.
3. **Fonte fora do ar congela, não esvazia.** TCGdex caiu = catálogo do build
   anterior; TCGCSV caiu = preço do artefato anterior (cache do Actions);
   produção fora do ar no build = acervo do R2; espelho fora do ar no build =
   site aponta pras CDNs de origem.
4. **O que é nosso está no nosso servidor.** Chunks, logos e de-paras no git;
   imagens de carta e acervo de preço no R2; catálogo e preço do dia no D1
   como projeção. O que segue remoto é só o que não vale copiar: a PokéAPI da
   Pokédex e o fallback da pokemontcg.io das cartas que a TCGdex já tem.

O que a v1 **não** cobre, de propósito (fica pro próximo passo do inglês):
texto da carta (HP, ataques, habilidade — o sync descarta), Shadowless e
Unlimited como impressões, e a cobertura de preço só aparece no log do deploy
(`report-price-coverage.mjs`), não num teste.

### v2 — japonês

A mesma régua aplicada ao catálogo `ja` (20/09/2026). O que muda em relação ao
inglês é a **fonte**: a TCGdex só tem ~116 dos 246 sets japoneses, e os outros
150 entram inteiros pela TCGCSV, que não publica artista, categoria, tipo,
estágio, nome japonês nem série. Medido antes da v2: artista 49%, categoria
59%, série em 86% dos sets, nome em inglês 0% nos sets da TCGdex, e 34 sets
caindo em "Outros". Três fontes fecham o buraco, nesta precedência e SÓ em
campo vazio (`scripts/enrich-ja.mjs`, todo build completo, sem rede, depois
dos dois syncs e antes do merge; regra pura em `scripts/lib/enrich-ja.mjs`):

1. **Série pelo código do set** (`jpSerieOfCode`): a tabela cobre todas as
   eras — onde a TCGdex tem nome canônico (PMCG, neo, e, PCG, XY, SM, S, SV,
   M) é o dela; nas que ela não tem (ADV, DP, DPt, Pt, LEGEND, BW) o id é o
   código da era. Decks e promos sem código de era (Battle Strength Decks,
   PLAY, PPP, Worlds) são datados à mão na mesma tabela.
2. **Bulbapedia** (`data/ja-enrich/<setId>.json`, cache versionado): nome
   japonês, nome inglês, tipo, raridade, ilustrador e scan do Archives,
   casados pelo **número** impresso. O download é passo LOCAL
   (`scripts/sync-bulbapedia-ja.mjs`: API do MediaWiki, uma requisição por
   segundo, resumível, `--probe` pra conferir o parser); o CI só aplica o
   cache. Texto vai pro git; imagem vai pro R2 pelo `mirror-r2` (host
   `archives.bulbagarden.net` nas `FONTES`). O cliente nunca toca o wiki.
   Crédito na página Sobre (CC BY-NC-SA).
3. **Irmão inglês**: a carta importada tem o nome em inglês do TCGplayer, que
   é o nome da carta EN. Quando todos os homônimos EN concordam, herda
   categoria, tipo, estágio, tipo de treinador e de energia. Artista nunca —
   a arte japonesa pode ser outra.

A exceção ao "só campo vazio" é o nome dos sets de 1996 a 2001 (PMCG e neo), que
a TCGdex traduziu por máquina: `scripts/data/pokemon-ja-nomes.json` guarda o
nome impresso de cada carta e **vence** a fonte (`scripts/lib/nomes-ja.mjs`,
aplicado no começo do `enrich-ja.mjs`). A linha só vale enquanto a Pokédex da
carta bate; se a TCGdex trocar a carta daquele id, o log do build avisa e o nome
fica como veio.

`nameEn` é o campo novo: o nome em inglês de toda carta japonesa (o `name`
delas é o japonês). Entra na busca do cliente, nas palavras extras do D1 e no
popup ("Nome em inglês"). Resultado só com os itens 1 e 3 (sem cache da
Bulbapedia ainda): categoria 59% → 99%, série 86% → 99% dos sets, 9.287
cartas com nome em inglês pesquisável.

A régua é o `scripts/report-catalog-coverage.mjs` (CI e deploy, informativo):
por idioma e, no japonês, por era — imagem, artista, categoria, raridade,
nome em inglês, série, logo e quantos sets são só-TCGCSV.

Fica de fora da v2 até a primeira rodada local da Bulbapedia: nome japonês e
ilustrador dos importados, raridade dos 61 sets sem ela, scans dos 31 sets sem
nenhuma imagem (1996–2006 e os SM*p), logos (41 de 246 curados em
`mirror-ja-set-logos.mjs`) e nomes traduzidos (72 de 246 em `JA_SET_EN`; o
`--names` do sync emite `_set-names.json` pra copiar de lá). Os decks
iniciais com código ambíguo ("SV: …", "sA: …") seguem fora até ganhar apelido
em `ja.alias` — o log do sync da TCGCSV lista quais.

### v3 — chinês simplificado

A linha exclusiva da **China continental** (27/09/2026): Gem Pack, Collection
151, Storming Emergence, Terastal Gathering, os subsets, decks, caixas e as
promos SM-P/S-P/SV-P/30th-P/M-P — é o chinês mais comercializado, e nenhuma
fonte com API tinha as cartas. A TCGdex lista 57 desses sets em zh-cn, todos
com **zero** cartas (o sync-tcgdex pula set vazio); a TCGCSV não tem categoria
chinesa (o TCGplayer só vende EN e JP). A fonte é a **Bulbapedia**, na mesma
régua do japonês: ingestão LOCAL, cache versionado, build sem rede.

1. **`scripts/sync-bulbapedia-zh.mjs`** (LOCAL, ~11 min, API do MediaWiki com
   50 páginas por requisição): lê o `Template:Simplified Chinese Releases`, o
   wikitext de cada página de set e o de cada página de carta, e grava
   `data/zh-import/<setId>.json` (uma carta por linha). O **código do set**
   sai do símbolo de cada lista (`SetSymbolCSM1a.png` → `CSM1aC`, o id que a
   TCGdex usa; `CS15` → `CS1.5C`), com `CODIGOS_FIXOS` pras listas sem
   símbolo. Resultado da 1ª rodada: 115 sets, 12,2 mil cartas; da 2ª
   (28/12/2026): 118 sets, 12,9 mil. Duas regras vieram dela: **set que ainda
   não saiu fica de fora** (`aindaNaoSaiu`: o wiki abre a página meses antes,
   com um pedaço da lista) e página de carta que faltava na rodada passada é
   **relida sempre** — antes o "não existe" ficava no cache pra sempre, e foi
   relendo que 1,4 mil cartas ganharam imagem.
   **Lista trocada na fonte**: o Kitakami Theme Pack (`CSVNC`) foi ao ar em
   27/09/2026 com as 147 cartas do Travel Theme Pack (`CSVL2C`), erro da
   página do wiki. A lista certa tem 44 e repete os números com outra carta, e
   nem o sync nem o merge tiram carta publicada. Em 28/12/2026 o `CSVNC` foi
   aposentado à mão no `card-id-merges.json`, apontando pro Travel (quem marcou
   segue com a carta que marcou), e a lista certa entrou como `CSVN`
   (`SETID_FIXO`). Id que já saiu com uma carta nunca passa pra outra.
2. **`scripts/import-zh.mjs`** (build, sem rede, depois do `enrich-ja` e antes
   do merge): monta as cartas e grava `data/zh-newcards.generated.json`, que o
   merge injeta como as da TCGCSV (`prov: "bulbapedia"`, id
   `<código>-<número>-zh-cn`). Set que a TCGdex já publica com cartas fica
   de fora inteiro (hoje só o `CSMPiC`).
3. **Imagem**: a página de uma carta chinesa na Bulbapedia é quase sempre um
   redirect pra impressão ocidental/japonesa, e o scan de lá é o inglês. Em vez
   de guardar esse scan do Archives — que o CSP não libera, o wsrv.nl leva 403
   e o espelho R2 só serve host completo (10 mil URLs novas derrubariam os
   scans japoneses até o espelho alcançar) —, o cache guarda as **impressões**
   da página (set, raridade, número, EN e JP) e o build escolhe a da carta
   chinesa pela raridade (`escolherImpressao`: raridade japonesa igual;
   senão, pra raridade regular ou vazia, a primeira impressão regular; senão
   nada). A imagem é a que essa impressão **já tem no nosso catálogo** (EN
   primeiro, JA depois) — mesma regra do fallback da edição PT: arte igual,
   texto em outra língua. Medido na 1ª rodada: imagem em 81% das cartas
   (9,7 mil pela EN, 120 pela JA); a amostra conferida bateu SAR→SIR,
   SR→Ultra Rare, HR→Rainbow, UR→Hyper/Secret, S→Shiny, K→Radiant. Na 2ª
   rodada, 92% (11,8 mil pela EN, 154 pela JA).
   **Gem Pack** tem regra própria, porque lá a raridade diz o brilho e não a
   arte: C, U, R e RR são a carta comum com outro padrão no fundo; a RRR é o
   VMAX comum ou a Illustration Rare, e fica **sem imagem** quando a página não
   tem uma (é full art que só a China imprimiu, como o Ponyta do Vol. 4).
   Quando a lista não traz raridade e a foto da carta mostra outra arte, a
   impressão é fixada à mão em `IMPRESSOES_FIXAS` (as quatro especiais e a 028
   do Kitakami, conferidas no anúncio oficial).

**Tela de Sets** (contagem da 1ª rodada): das 114 edições, 27 são as
expansões de booster (18 principais — contando Radiant/Verdant/Abundant e afins como sets separados,
porque cada versão tem código e lista próprios — e 9 subsets ".5"). Os 55
decks, kits e caixas (`tipoDoSet` pelo título da página: starter deck, Battle
Party, Happy Set, Master Strategy, Start Deck 100, "Gift Box") levam
`setKind: "deck"`, que o manifest carrega como `kind`; a lista por série não
os mostra e eles vão pra seção **Decks e caixas** no fim
(`sets.category.decksBoxes`). Expansões, subsets, Gem Pack, 151, pacotes
especiais e promos ficam nas séries.

**Carta já gravada é atualizada**: o merge troca a carta `prov: "bulbapedia"`
que já está no chunk pela versão do artefato de hoje (nunca uma carta
oficial). Sem isso, o 1º build congelava a carta e nenhuma melhoria do cache
chegava nela.

Nome da carta e do set em **inglês** (os da Bulbapedia, como o TCG Collector
mostra); série com o id/nome da TCGdex (`SM`/`太阳&月亮`, `S`/`剑&盾`,
`SV`/`朱&紫`). O Collection 151 é **um** set (`151C`): o código impresso é o
mesmo nas quatro versões (Journey/Hope/Surprise/Gathering), que só mudam a
chance dos padrões.

Fica de fora: **scan chinês** (a foto é da impressão EN/JA, sem o padrão do
fundo dos Gem Packs, e as full arts exclusivas ficam sem imagem; o Archives tem
scans chineses esparsos, listáveis só da rede local), nome em chinês (a
52poke tem, mesma licença), variantes espelhada/Poké Ball/Master Ball (C/U saem Normal, o resto
Holo) e **preço** — nenhuma fonte grátis cota esses sets (o PriceCharting tem
os Gem Packs, mas só com licença comercial).

---

## Dados do usuário

Ficam no `localStorage`, **namespaced por jogo** (`tcg-collector-<jogo>-…`) ou
globais quando o dado é cross-game:

| Por jogo | Global |
|---|---|
| `collection-v3`, `collection-meta-v1` | `binders-all-v1`, `decks-all-v1`, `lists-all-v1` |
| `wishlist-v1`, `wishlist-meta-v1` | `collection-folders-v1`, `collection-tags-v1` |
| `prices-v1`, `history-v2` | `collection-sales-v1`, `collection-sold-v1`, `collection-costs-v1` |
| | `collection-graded-v1`, `wishlist-targets-v1`, `favorites-v1`, `favorites-meta-v1` |
| | `dex-owned-v1`, `dex-owned-meta-v1` (Pokédex "já tenho", por dexId) |

Fotos dos binders ficam no **IndexedDB** (WebP comprimido, com teto) e nunca
sobem a servidor — nem para a nuvem, nem para o perfil público.

Export/import em JSON e CSV pela página `backup.html`, incluindo importação de
CSV do TCGplayer/Collectr com prévia. A importação do JSON valida o arquivo
inteiro antes de gravar (versão, estrutura, tipos), mostra um resumo e mescla
por padrão (carta do arquivo vence a mesma carta local; o que só existe aqui
fica) ou substitui, se pedido; ids que o catálogo não conhece são preservados.
Antes de gravar guarda uma cópia do estado anterior
(`tcg-collector-pre-import-v1`) — "Desfazer a última importação" na mesma
página —, e a gravação é tudo-ou-nada (`validateBackupPayload` /
`planBackupImport` / `applyBackupImport` no shared.js). Tudo isso sincroniza entre aparelhos (ver
[docs/BACKEND.md](docs/BACKEND.md)). As páginas pessoais **exigem login** desde
2026-07-14 (`enforceLoginGate` no shared.js) — o dado continua vivendo no
aparelho (local-first), mas o cadastro não existe mais "sem conta". Aberto sem
login: catálogo, busca, sets, decks públicos, perfis (`/users/<handle>`) e os
links compartilhados (`?s=`).

---

## Idiomas

Dois eixos independentes:

- **Idioma do site**: português, inglês e espanhol. Chave nova exige os três — o
  `check.mjs` quebra o CI se faltar. As páginas de conteúdo (Sobre/Ajuda/FAQ/
  Privacidade/Termos) usam o `i18n-docs.js`, carregado só por elas. Desde
  2026-12-04 o **inglês é o idioma do HTML** (o que o robô lê) em todo o site
  menos o blog: o texto marcado das páginas da raiz sai do i18n por
  `node scripts/html-en.mjs` (rode depois de mexer num texto em inglês), e pt e
  es são tradução de interface no mesmo endereço ([docs/IDIOMAS.md](docs/IDIOMAS.md)).
- **Idioma das cartas** (`tcg-collector-card-lang-v1`): Todas / PT / EN / JA /
  ZH. É o eixo das listas e do progresso, e faz as páginas baixarem só os chunks
  daquele idioma. **"ZH" é um chinês único**: cobre zh-cn (simplificado, o
  padrão) com o zh-tw (tradicional) fundido dentro.

As moedas disponíveis são BRL (padrão), USD e EUR. O site e o app consultam
`/api/fx`. A borda tenta primeiro a [AwesomeAPI](https://docs.awesomeapi.com.br/api-de-moedas)
e usa a chave `AWESOMEAPI_KEY` se configurada na Function. Se faltar uma
cotação válida, tenta a [Coinbase](https://docs.cdp.coinbase.com/coinbase-app/track-apis/exchange-rates)
sem chave. A segunda fonte fornece reais e euros por dólar na mesma resposta.
Dividir os reais pelos euros fornece o preço de um euro em reais.

O campo `fonte` identifica o provedor. O campo `t` indica quando a borda
obteve as taxas. Os resultados são armazenados por cinco minutos e o site
atualiza a cotação em segundo plano ao abrir uma tela com cache mais antigo.
Se nenhuma fonte responder com taxas válidas, a rota retorna 204 por um
minuto. Os cabeçalhos `X-FX-Awesome` e `X-FX-Coinbase` identificam as falhas
sem incluir credenciais ou o corpo da resposta do provedor.

O build gera a reserva `/data/fx.generated.json` com a AwesomeAPI (se
houver chave), o Banco Central, o BCE ou uma cópia recente de produção.
O HTML do site traz o carimbo e as duas taxas validadas na meta
`sleevu-fx`. A tela abre com a mais nova entre a guardada no aparelho e a
da página, se ela tiver até 24 horas, e a consulta ao vivo corre por trás
para a próxima tela. Até 26/12/2026 a da página só valia quando a rede
falhava, e a primeira visita esperava a consulta para desenhar. A ficha da
carta usa a cotação que a tela já usou, para o preço do topo e a tabela de
mercado baterem.

A tela só espera a consulta quando não há cotação guardada de até 48 horas
nem página do dia. Se ela falhar, tenta o JSON da raiz, inclusive pelo
cache offline. A consulta ao vivo tem prazo de 2,5 s e a do arquivo, de
1,2 s. As duas incluem a leitura do corpo. A cotação mais nova disponível
é preservada com o carimbo original. A ficha aberta logo depois da grade
reaproveita a resposta por cinco segundos.

Se faltarem as duas fontes e a reserva da página, o cliente repete a
consulta uma vez após 1,5 s, sem bloquear a grade. Se faltava câmbio,
o Admin recebe o desfecho dessa tentativa como recuperado ou persistente.
Uma falha de atualização com taxas válidas em cache mantém a conversão.
Os registros históricos com a origem `awesomeapi` continuam visíveis.

---

## Deploy

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) publica no
Cloudflare Pages (`main` = produção, outras branches = preview). O agendamento é
**diário às 06:20 UTC** (03:20 de Brasília), mais um extra na sexta 21:00 UTC —
dia de lançamento de set do Pokémon, pra pegar o set novo sem esperar a manhã
seguinte. As fontes têm custos diferentes:

- **grátis** (TCGdex, TCGCSV — inclusive o preço por impressão do Pokémon EN/JP —,
  Scryfall, Lorcast e os vintage): **todo dia**. Cobrem os 49 jogos com
  catálogo e não custam nada.
- **por crédito** (PPT e MYP): 3x/semana — segunda e quarta pelo cron diário,
  sexta pelo da noite. Cabem na cota diária (o plano da PPT dá 20.000 créditos
  por dia e um run gasta no máximo 8.000); a PPT hoje responde pelo graded.
  Preview de branch nunca paga (o cache dele não chega na main); pra testar o
  `sync-ppt` num preview, **Run workflow** na branch. Cota esgotada não derruba
  o build: a PPT sai do cache por set e o run ganha um aviso no resumo.

O cron do GitHub é **best-effort**: atrasos de algumas horas são normais, então
06:20 é alvo, não garantia.

**Push é só build**: reaproveita os artefatos do último build completo (cache do
Actions), porque sincronizar uma dúzia de APIs custa ~10 min e não faz sentido a
cada push de CSS. Uma guarda confere as peças essenciais e cai pro build completo
se o cache expirou. O que roda **sempre**: lint, prerender, fatias de índice,
metadados do manifest, chunks de preço, split de i18n/CSS, minificação (esbuild),
hash do app shell e deploy.

Na Pokédex, o [Early Hints da Cloudflare](https://developers.cloudflare.com/cache/advanced-configuration/early-hints/)
antecipa a fonte. O CSS com hash entra no início do HTML, antes dos scripts,
para acompanhar cada versão mesmo quando a borda guarda o 103 anterior.
A varredura compara a dica recebida, o preload da página e a folha aplicada.

Depois do deploy da `main`, o job `varredura` (mesmo workflow, job à parte)
abre as telas principais **no ar** num Chromium de verdade, em desktop 1366 e
celular 412/390, e fica vermelho com erro de JS, 4xx/5xx de arquivo do site,
a saída de emergência do boot, CLS acima de 0,25 nas telas que pulavam ou o
Early Hints (103) com o CSS de outra leva — `scripts/varredura-producao.mjs`,
item D8 do [docs/PLANO-TECNICO.md](docs/PLANO-TECNICO.md). A medição do site e
a rede de anúncio são seguradas no próprio navegador (robô não vira número no
`/admin` nem impressão de anúncio); falha só conta se repetir numa 2ª passada.
Roda à mão também: `node scripts/varredura-producao.mjs` (produção) ou
`--base http://127.0.0.1:8899 --local` contra o `npx http-server`.

Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `PPT_API_TOKEN`,
`MYP_API_TOKEN`, `PUSH_SENDER_KEY`, `VAPID_PRIVATE_KEY`. Todos os passos que
dependem de secret são no-op sem ele — o build sai igual, só sem aquela fonte.

Outros workflows: `ci.yml` (portão rápido em todo push/PR — testes, smoke de
i18n e ordem de scripts, guardas de mobile, sintaxe dos scripts, padrão dos
logos que mudaram (`docs/LOGOS.md`), minificação compila), `healthcheck.yml`, `uptime.yml` (probe de 30 em 30 min),
`push-wishlist.yml` (notificação de queda de preço, segunda 09:00 UTC),
`cacar-logos-set.yml` (segunda 10:40 UTC: acha logo de set que falta e
**propõe numa PR** a branch `bot/logos-de-set`, nunca publica; ver
`docs/CATALOGO.md` 3.2) e `app-nativo.yml` (compila o app Android/iOS e o testa
num Android de verdade quando `mobile/` ou a cola do app muda).

---

## App (Android e iOS)

O app nativo mora em [mobile/](mobile/) (Capacitor 9, id `app.sleevu`) e é uma
**casca que abre o `sleevu.app`**. Tudo que se publica aqui chega no app no mesmo
deploy: carta, preço, jogo e tela. Loja só quando muda algo nativo (Codemagic,
`codemagic.yaml`, tag `vX.Y.Z`).

O site sabe que está no app por `html[data-iab="app"]` (theme.js). A cola com o
nativo (login, compartilhar, salvar arquivo, botão "voltar") é o
`src/app-casca.js`, que também se atualiza com o site. Tudo está em
[mobile/README.md](mobile/README.md).

---

## PWA e resiliência

O service worker ([sw.js](sw.js)) trata imagens como **cache-first** (imutáveis
por URL; sobrevivem a um outage do CDN da TCGdex, que é comunitário), os assets
com hash como **cache-first** (a URL é a versão) e o catálogo como
**stale-while-revalidate**. Depois da primeira visita o app abre offline e a
coleção já vista funciona sem internet.

As **páginas** (navegação) têm noção de versão. No deploy, o
`scripts/hash-assets.mjs` calcula um id do build a partir do JS, do CSS **e do
HTML** do shell, põe esse id no nome do cache do SW e o carimba em
`<meta name="sleevu-build">` de toda página. Com isso:

- dentro de uma sessão ativa (navegação nos últimos 10 min) a página vem do
  cache na hora e a rede atualiza por trás; na primeira navegação depois de
  um tempo parado, a rede vem **primeiro** (com teto de 2,5 s, senão a cópia
  local) — é quase sempre a primeira abertura do dia, quando pode haver
  versão nova;
- se o HTML que chega da rede é de outro build, o SW **confere** antes de
  entregar: pede de novo direto ao servidor (`cache: "reload"`), porque numa
  navegação de histórico (voltar, avançar, o PWA restaurado pelo sistema) o
  navegador devolve a cópia que guardou daquela URL sem revalidar — de uma
  leva cujos arquivos já não existem. Se a conferida ainda for de outro
  build, é deploy novo de verdade: o SW a entrega, não a guarda no cache dele
  e pede a própria atualização na hora; quando o SW novo assume, a página
  aberta compara o build dela com o dele e **recarrega sozinha** se for outro
  (espera se alguém está digitando ou há modal aberto, com o aviso na tela
  até poder);
- recarregar, ou tocar num link pra própria tela, vai à rede primeiro mesmo
  dentro da sessão ativa;
- cada página tem **uma** entrada no cache (`/portfolio`, `/portfolio?x` e
  `/portfolio.html` são a mesma), e ao ativar o SW novo apaga todo cache que
  não é da leva dele;
- o install só assume o comando com **todos** os arquivos com hash no cache
  (um que falhe, mesmo depois de uma 2ª tentativa, derruba a instalação e o
  SW atual segue); HTML, fonte e ícone continuam opcionais.

Era isso que faltava quando o Portfólio abria numa versão antiga e quebrada
antes da nova, e quando um set "não abria" no PWA do iPhone (2026-09-29): a
página velha pedia arquivos com hash que já não existiam — sem o `boot.js`
nada roda, e a tela ficava em "Carregando", sem menu nem barra de baixo.

**Saída de emergência.** Toda página do app traz um cartão escondido
(`.falha-boot`) com "Tentar de novo" e "Ir para o início". Quem o mostra é o
CSS, porque o que falhou é o JS: na hora quando o `boot.js` não rodou (o
`<html>` fica sem `data-game`) e depois de 15 s quando o `shared.js` não montou
a navegação (sem `data-app`). Numa carga normal ele nunca aparece.

Imagens EN do Pokémon têm cadeia de fallback: `low.webp` → `high.png` (TCGdex) →
`images.pokemontcg.io`. Cartas sem imagem em nenhuma fonte vão pro fim da lista
pra não furar o layout.

### Imagem de carta: contrato pra jogo novo

**A moldura manda, não a imagem.** Onde a carta é exibida grande (o preview do
card) a moldura é fixa em **63/88** — a proporção física da carta, a mesma dos
tiles — e a imagem preenche com `object-fit: cover`. Isso vale pra qualquer jogo
que entre depois, **sem CSS novo**.

Por que existe essa regra: cada fonte entrega numa proporção própria (Pokémon
0,727 · Magic 0,7176 · Lorcana 0,7170 · Naruto 0,7018 · HxH 0,6801) e o preview
antes dimensionava pela imagem — a mesma coluna de 400px abria cartas de 550px a
588px de altura, e cada jogo parecia ter um tamanho diferente. Com a moldura
fixa, fonte "alta" escala pra baixo, fonte "baixa" escala pra cima e o recorte
fica em fração de por cento.

O que isso pede de quem adiciona um jogo:

- **não** tente casar a proporção na fonte nem recortar a imagem no sync — a
  moldura resolve na exibição;
- prefira a variante de **maior resolução** que a fonte oferecer (a moldura
  escala pra baixo sem custo; pra cima, borra);
- largura útil mínima ~**440px**, que é o que as fontes vintage entregam via
  proxy de resize (`wsrv.nl`) e o que a moldura de 385px de largura consome;
- proporção muito fora de 63/88 (um scan quadrado, com borda branca sobrando)
  perde as pontas no `cover` — nesse caso o recorte é no **sync**, uma vez, e não
  no CSS.

Segurança: CSP e demais cabeçalhos vivem no [_headers](_headers) (via header, não
`<meta>`, pra cobrir também as páginas pré-renderizadas e valer dentro do service
worker).

---

## Scanner de carta (câmera)

Ícone de câmera em toda busca de página (`.page-search`) e na paleta de busca
(aba **Busca** da bottom-bar). Abre [src/scan.js](src/scan.js), injetado sob
demanda no primeiro toque — o shared.js está no teto do orçamento de peso.

**Desde 2026-12-23 ele reconhece a carta pela imagem**
([src/scan-motor.js](src/scan-motor.js), num worker): duas redes pequenas acham a
carta no quadro e comparam a arte com o índice de todas as cartas do jogo, que o job
`scan-indice` publica em `img.sleevu.app/scan/`. A arte se repete entre idiomas e
reimpressões, então depois ele compara a foto com a imagem de cada edição
([src/scan-edicao.js](src/scan-edicao.js)) e, se só o número muda, lê o número
([src/scan-numero.js](src/scan-numero.js)); sem certeza, pergunta. A pessoa escolhe o jogo
antes (vale o da página ou o último), e a primeira vez baixa de 13 a 16 MB, guardados no
cache `tcg-scan-v1`. Medidas, regras e o que falta em
[docs/PLANO-SCANNER-2.md](docs/PLANO-SCANNER-2.md). Jogo novo entra sozinho com o
índice.

O que vem abaixo é o **leitor de código**, que virou a reserva: entra no jogo sem
índice, no navegador que não roda o motor novo e em quem abrir com `?scanimg=0`. A
tela, o set travado, a lista e os sons são os mesmos nos dois.

Fase 1: câmera ao vivo com moldura-guia 63/88, OCR **no aparelho** (Tesseract.js
7 em WASM, auto-hospedado em `assets/vendor/tesseract-7.0.0/` porque a CSP é
`'self'`), leitura do **código impresso** (OP05-119, BT1-001, 4/102, MH3 123…)
e busca em duas camadas: set + número exatos pelo manifest (`cmdkCardsByCode`,
a mesma da paleta) e `/api/search?game=all` (D1) com hidratação dos hits. A
foto não sai do navegador; só o código lido vai pra busca. Plano, limites e as
fases seguintes (hash perceptual pra vintage) em
[docs/PLANO-SCANNER.md](docs/PLANO-SCANNER.md).

Desde 2026-11-10 (fase 1.8 do plano): o resultado tem de **casar com o
código** e o set tem de existir (índice de sets, montado dos manifests); a
**foto confere toda leitura** — a que ela não confirma entra marcada
"Conferir", e antes disso tenta os vizinhos do código (um dígito, uma letra do
set); as passadas do OCR variam polaridade e escala e param quando a foto
confirma; a carta é **achada no quadro** (`acharCarta`) e endireitada pra
comparação; e, com o **set travado**, o scanner aprende as artes dele e
reconhece a carta sem código nenhum (o cadeado sem carta lida abre um seletor
de set). Jogo novo no catálogo tem de declarar o formato do código no
`tests/scan-cobertura.test.mjs`, senão o CI quebra.

Quando o código casa com mais de uma carta — o One Piece imprime o mesmo
`EB01-006` na comum, na Alternate Art e na Manga; é assim em 30–54 % do
catálogo de One Piece, Digimon, Gundam, DBFW, Union Arena e Yu-Gi-Oh —, a
foto desempata antes de o resultado aparecer: uma assinatura de cor e luz da
carta (grade 16×22) é comparada com a das miniaturas dos candidatos, e a
ordem só muda com diferença clara (`conferirPelaFoto`). O resumo `scan_done`
leva a precisão (leituras ambíguas, as que a foto reordenou, trocas do 1º
resultado e buscas digitadas), somada no `/admin` pela migração `20260928b`.

O cadeado da barra trava no set da carta lida (ou a folha "+N opções", no set
da escolhida; três seguidas do mesmo set sugerem): a busca passa a rodar nas
cartas do set, sem ida à borda, e o número basta — "4/102" deixa de voltar
vários sets e o prefixo ou o total lidos errado ainda acham a carta.

Cada leitura avisa por som e vibração a faixa de preço da carta (barata,
média, boa — faixas na moeda do site, R$ 5 e R$ 50 por padrão, mudáveis no
alto-falante da barra), com um som próprio pra carta da wishlist: dá pra
triar sem olhar a tela.

A leitura é automática (desliga ao lado da galeria): a carta parada entre as
molduras é lida sozinha, também na mão e com pouca luz, e só se lê de novo
quando ela sai do quadro. Sem carta na frente, o último resultado fica na tela
(ver a Fase 4 do [PLANO-SCANNER-2](docs/PLANO-SCANNER-2.md)). Toda carta
lida entra na lista da sessão (o botão da direita, com contagem e total), com
quantidade, condição e variante, a ambígua marcada pra conferir, e "Adicionar
N à coleção" grava tudo de uma vez; a lista fica no aparelho por 24 h.

O que isso mudou na infra: `script-src` ganhou `'wasm-unsafe-eval'` e a
`Permissions-Policy` liberou `camera=(self)` (ver [_headers](_headers)); o
worker do OCR nasce por URL (`workerBlobURL: false`) pra `worker-src 'self'`
continuar sem `blob:`. Os ~3,5 MB gz do motor só descem pra quem escaneia e
ficam no cache HTTP (`/assets/*` é immutable), no service worker e, o modelo,
no IndexedDB do Tesseract.

---

## Vitrine (espaço de anúncio)

Plano, números e decisões em [docs/PLANO-ADS.md](docs/PLANO-ADS.md). Fase 0
no ar desde 2026-09-27: o espaço existe e é medido, mas só mostra conteúdo do
próprio Sleevu ("casa": apoie, crie sua conta, anuncie) e de lojas parceiras
servidas daqui. A fase 1 (2026-09-28) ligou o AdSense no mesmo espaço: a
conta (`ca-pub-0808280324005030`) e os três blocos estão no `data/ads.json`.
Só quem aceita o aviso recebe o script do Google; quem recusa ou não responde
continua vendo só a casa e os parceiros.

- **Quem tem vitrine é o HTML.** Só as páginas de catálogo carregam
  `<script defer src="src/ads.js" data-grade="#grade">` (o último script da
  página). Coleção, portfólio, binders, decks, configurações, login, a landing
  e as institucionais **não podem**: a guarda 9 do `check.mjs` quebra o CI.
  Popup e modal nunca recebem espaço.
- **Faixa no feed.** Um `MutationObserver` na grade recoloca as mesmas faixas a
  cada render, no mesmo quadro (nada salta — medido: o CLS com e sem vitrine é
  igual). A posição é medida em ALTURAS DE TELA, só em começo de linha e nunca
  logo depois de um cabeçalho; 1ª depois de ~1,6 tela (2 no celular), teto de
  3 por página.
- **Trilho** só em tela ≥ 1888 px, fixo na margem que o conteúdo de 1440 px
  deixa vazia. Nasce quando a grade (ou o `data-conteudo`, na galeria de
  decks) tem itens e nenhum popup está aberto; se a janela estreita, o anúncio
  vira casa (2026-10-13).
- **Rede só em `sleevu.app`**: em preview (`*.pages.dev`) e localhost o espaço
  fica com a casa, sem aviso e sem script do Google.
- **Config** em `data/ads.json`: `"ativo": false` desliga tudo; regras de
  densidade por aparelho, teto por dia de cada criativo da casa, criativos de
  parceiro (imagem em `/assets/partners/`, segmentação por jogo, idioma e
  data). Formato errado é descartado, nunca quebra a página.
- **Medição**: um `ad_view` por página (servidos e vistos — metade na tela por
  1 s) e `ad_click`, em Lojas e parceiros › Vitrine do `/admin` (migração
  `20260927a`).
- **CSS** na folha por área `vitrine` (prefixo `vtr-`, não "vitrine": essa
  palavra já é a aba de coleções em cards da Coleção).
- **Consentimento**: o aviso só aparece quando a cadeia do JSON tiver um
  fornecedor com cookie de terceiro (hoje, o `adsense`). A escolha também vive
  em Configurações → Privacidade (`ads`, opt-in, e `adsDecidido`).
- **AdSense (fase 1)**: o fornecedor `adsense` só existe com
  `adsense.cliente` (`ca-pub-` + 16 dígitos) e pelo menos um bloco em
  `adsense.blocos` (`faixa` 728×90, `quadrado` 300×250, `trilho` 160×600) —
  esvaziar os blocos volta ao estado dormente, sem aviso e sem script, sem
  mexer em código. O script do Google só desce com consentimento dado, sem
  economia de dados e fora da UE/UK/CH (`<html data-pais>`, posto pela borda).
  Bloco sem anúncio, bloqueado ou lento vira a vitrine da casa na mesma caixa;
  faixa com anúncio pedido que um filtro reposiciona também — nunca há pedido
  novo sem ação da pessoa. O `ca-pub` da config, a linha do `ads.txt` e a
  `<meta name="google-adsense-account">` do `index.html` (verificação do site,
  não carrega script) são o mesmo pub — o teste cobra; trocar de conta é
  trocar os três.
- **CSP com nonce** só nas páginas com vitrine: cada uma tem uma Function de
  3 linhas em `functions/` que chama o `functions/_vitrine-csp.js` (o
  `/detail` embrulha a resposta que já montava). Lá o `script-src` vira
  `'nonce-…' 'strict-dynamic'` (o que o AdSense suporta), a borda carimba o
  nonce em todo `<script>` e nos preloads de scripts, e a resposta sai sem
  ETag/`Last-Modified` e `no-cache` (304 juntaria nonce velho com cabeçalho
  novo). O login, a conta e a coleção preservam a CSP do `_headers`. Na home,
  no hub, em condição, ajuda e novidades, `functions/_lib/csp-borda.js`
  acrescenta apenas um nonce por resposta para a detecção de robôs da
  Cloudflare. A política para anúncios continua exclusiva das vitrines.
  O teste de vitrine exige uma Function nas páginas com `ads.js`.
- **Sem período pago sem anúncio** (2026-11-09). O "apoiador sem anúncio"
  (R$ 10+ = 30 dias sem nenhum espaço, migração `20260928c`) saiu: o Sleevu é
  grátis pra todos e se paga só com anúncio, então a vitrine monta igual pra
  qualquer conta e o `ads.js` não consulta o banco. A `20261109b` apaga a
  tabela `apoiadores` e as RPCs; o `adminRpc` do `shared.js` só aceita
  `admin_*` (e os dois `*_summary`). Pix e Ko-fi seguem como ajuda
  voluntária, sem nada em troca.

Afiliados moram no `shared.js` (`AFILIADOS` + `linkDeLoja`): vazios, os links
de loja saem idênticos; preenchidos, TCGplayer vira deep link do Impact
(`?u=`), eBay ganha o `campid`, os dois com `rel="sponsored"`, e a nota de
comissão aparece embaixo dos chips. Loja BR segue só com o `utm_source`.

---

## Testes

```bash
node --test tests/*.test.mjs
node scripts/check.mjs          # smoke estático: sintaxe, i18n pt/en/es, ordem de scripts
node scripts/check-mobile.mjs   # guardas de layout mobile
node scripts/check-logos.mjs --base origin/main   # logos que mudaram no padrão (docs/LOGOS.md)
```

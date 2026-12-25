# Imagens curadas de cartas — Naruto (vintage)

Um arquivo `<id-da-carta>.(webp|jpg|png)` nesta pasta **substitui** a imagem
vinda das fontes (tcg-db / TV Tokyo) no build do catálogo
(`scripts/sync-naruto-vintage.mjs`). Sem arquivo, a fonte manda — nada muda.

Uso: correções pontuais de curadoria, tipo a **忍-2 うちはサスケ** (`nrt-N-002`),
em que o tcg-db só tem o scan do reprint 2003 (fundo de cenário) e a impressão
original 2002 (fundo laranja) é a que deve aparecer.

- O `<id>` é o id do catálogo (ex.: `nrt-N-002`, `nrt-nin-20`, `nrt-PRN-001`) —
  confira em `data/naruto/cards.js`.
- Prefira `.webp` ~440px de largura (`ffmpeg -i foto.jpg -vf scale=440:-1 out.webp`);
  `.jpg`/`.png` também funcionam.
- Depois de salvar, rode `node scripts/sync-naruto-vintage.mjs --no-fetch` (o CI
  também aplica em todo deploy).
- **Trocar a imagem de uma carta que já tem arquivo aqui não é sobrescrever.**
  `/assets/*` sai com um ano de `immutable` (ver o `_headers`) e o service
  worker serve do cache sem perguntar: com o mesmo nome, quem já viu a carta
  segue vendo a imagem velha. A nova entra como `<id>-v2.webp` (depois `-v3`…)
  e a anterior sai do repositório; o sync do Card Game 2002 pega a versão mais
  alta (`indiceDeCuradas`, em `scripts/lib/naruto-vintage-fontes.mjs`). Quem
  aponta pro arquivo à mão também muda: hoje, só a vitrine do `index.html`.
  Os syncs das outras linhas (Data Carddass, CCG, 疾風伝) ainda só leem
  `<id>.<ext>`: na primeira troca de uma carta deles, passam a usar o mesmo
  índice.

Scans do dono no Card Game 2002~2006:

- **COIN-8 うちはイタチ (`nrt-COIN-008`)** (2026-11-23): a lista oficial da
  Bandai dá número e nome das 16 cartas COIN+, mas nenhuma fonte tem a imagem.
  Scan de 1086 px recortado na borda da carta e reduzido a 640 px (q80). O
  fundo do scanner que sobrava fora dos cantos arredondados ficou
  transparente (webp com alfa): na ampliação o raio da tela é menor que o da
  carta, e o canto claro apareceria.
- **忍-365 うちはイタチ (`nrt-nin-365`, 巻ノ十五, UR)** (2026-11-23): o tcg-db
  só tem 3 scans do vol. 15 (作-294, 術-313 e 忍-362) e a TV Tokyo só lista
  até o 13. Mesma receita,
  640×916 em q72: a trama prateada do holo pesa (q80 dava 209 KB, q72 171 KB)
  e o texto segue nítido. A carta sai mais estreita que a COIN-8 no scan
  (0,699 contra 0,711); não foi esticada.
- **忍-367 うちはイタチ＆干柿鬼鮫 (`nrt-nin-367`, 巻ノ十五, R)** (2026-11-23):
  este veio já recortado, 1075×1463 com os cantos em PRETO (sem alfa) e uma
  lasca escura de 1–2 px em volta. Aparado 2 px de cada lado antes da mesma
  receita, com o preto dos cantos em transparente; 640×875, q80. Proporção
  0,732, também sem esticar.
- **PR忍-18 はたけカカシ (`nrt-PRN-018`, promo NOT FOR SALE, 2006)**
  (2026-11-23): das promos curadas sem scan. Mesma receita da COIN-8,
  640×887 em q80. Junto com a `nrt-PRN-001`/`-001R` do dono, é uma das 10
  das 68 promos com imagem.
- **PR忍-7 うずまきナルト (`nrt-PRN-007`, promo NOT FOR SALE, 2003)**
  (2026-11-23): mesma receita, com 1 px aparado em volta (a borda esquerda
  do scan tinha 1 px do fundo numa parte da altura); 640×884, q80.
- **術-211 千鳥 (`nrt-jutsu-211`, 巻ノ十, UR)** (2026-11-23): carta do starter
  巻ノ十 烈火の書, fora da lista de booster da TV Tokyo, então nenhuma fonte
  tinha imagem. A que o Fernando mandou é pequena (350×512), já recortada
  rente à carta, de cantos retos, e achatada como a NXP-002 (0,684). Lado a
  lado com a PR忍-7 escaneada, ela tem a carta inteira; levada a 63:88 na
  largura que veio (350×489, sem ampliar), com cantos arredondados no raio
  relativo dos scans (13,9 px). q90, porque a 350 px a compressão aparece.
- **PR忍-1-R うずまきナルト（箔押し）(`nrt-PRN-001R`, promo, 2002)**
  (2026-11-23): tinha uma foto de 313×453 (`nrt-PRN-001R.webp`); o scan do
  dono de 1086×1448 entra no lugar como **`nrt-PRN-001R-v2.webp`**, pela regra
  de cima. Mesma receita: caixa da carta em x 42–1042, y 15–1432 (a coluna 41
  e a 1043 são meio fundo, e a borda direita anda 2 px da ponta de cima à de
  baixo, então ficaram de fora), fundo dos quatro cantos em transparente com
  1 px comido ao longo do arco; 640×907, q80, 116 KB. No mesmo dia a carta
  passou de `Normal` pra `Foil` (`variants` em
  `data/vintage/naruto-promos-curated.json`): é a versão com estampa em foil
  da PR忍-1 e só existe assim.
- **PR忍-1 うずまきナルト (`nrt-PRN-001`, promo, 2002)** (2026-11-23): a
  normal da mesma carta. Tinha uma foto de 628×917 (`nrt-PRN-001.webp`); o
  scan do dono, 1086×1448, entra como **`nrt-PRN-001-v2.webp`**. Mesma
  receita, caixa em x 54–1031, y 28–1400 (as colunas 53 e 1032 e a linha
  1401 são meio fundo); a carta ocupa menos do scan que a da `-001R`, então
  sai de 978 px de largura em vez de 1001. 640×898, q80, 137 KB. Segue
  `Normal`.
- **忍-19 うずまきナルト (`nrt-nin-19`, 巻ノ壱, UR)** (2026-11-24): a
  impressão original, de fundo holo roxo (não a alternativa do 極意忍法帖,
  de céu azul, que é o `nrt-nin-19-alt`). A imagem era a miniatura da TV
  Tokyo (`cardimg/n19.jpg`, 80×117, sem o holo). Sem arquivo anterior
  aqui, entra como `nrt-nin-19.webp` (o endereço
  já muda, de wsrv.nl pra `/assets/`). Mesma receita, caixa em x 31–1052,
  y 13–1430 (as colunas 30 e 1053 e as linhas 12 e 1431 são meio fundo);
  640×888, q80, 137 KB. Proporção 0,721, sem esticar.
- **忍-343 うずまきナルト (`nrt-nin-343`, 拡張ファイリングシート2, N)**
  (2026-11-24): só a lista oficial da Bandai tinha a carta, sem imagem.
  Este scan tem a sombra da carta no fundo, embaixo e à direita (cinza
  neutro, nw ~100–230), que o limiar de sempre (nw > 150) pegava como
  carta: a caixa saiu pela cor, em x 43–1042, y 14–1422 (a linha 1423 já é
  sombra). Nas bordas retas, o que sobra claro é da própria carta (a caixa
  de texto laranja, o metal do shuriken), não do fundo. 640×902, q80,
  147 KB. Proporção 0,710, sem esticar.
- **忍-1 うずまきナルト (`nrt-N-001`, 巻ノ壱, N)** (2026-11-24): a
  impressão original (moldura escura, BANDAI 2002); a do 雪姫忍法帖 é o
  `nrt-N-001-alt` e segue com o scan dela. A imagem era o scan N-001 do
  tcg-db. Esta veio como a NXP-002: já recortada rente à carta (1000×1466,
  cantos em branco) e fora da proporção, 0,682 contra 0,706–0,724 dos scans
  de verdade do jogo; na tela (cover em 63:88) ela perderia o rodapé com o
  número. Levada a 640×894 (63:88): na mesma largura, a barra do nome e a
  faixa vermelha ficam a ~5 px das da PR忍-1 escaneada, com a mesma altura
  (50 e 24 px contra 49 e 23). O canto branco da origem não é um arco (desce
  mais pela borda direita), então o alfa é o arco dos scans (25,5 px a 640)
  E o contorno da carta na origem, com 2 px de folga sobre o fundo: sem
  isso sobrava uma franja clara no canto de cima à direita. q80, 81 KB.
- **忍-333 はたけカカシ (`nrt-nin-333`, 巻ノ十四)** (2026-11-25): a carta
  estava sem imagem. Veio uma FOTO (600×801), a carta sobre um tapete
  escuro com textura e em leve perspectiva (a borda esquerda vai de x 51 a
  38, a direita de 563 a 571; 512 px de largura em cima, 532 embaixo). Pelo
  brilho, a moldura laranja quase não se separa do tapete; pela croma (R−B:
  tapete ~0, moldura 50–170) a borda fica nítida. Cada borda medida no
  cruzamento da croma 50, com subpixel, a cada 4 px longe dos cantos, e uma
  reta por borda com descarte de ponto fora (resíduo 0,16–0,41 px). A de
  baixo só vale em x 90–162 e 222–402: no resto, a perna do Kakashi e o
  kunai escurecem a moldura. Cantos = cruzamento das retas, recuados 1 px
  pra dentro (sem meio pixel de tapete na borda). Perspectiva corrigida pra
  63:88 na largura medida, sem ampliar (a foto dava 0,690), com supersample
  4× e cantos transparentes no raio relativo dos scans (20,7 px a 520).
  520×726, q90, 149 KB. Lado a lado com o 忍-343 (mesma moldura), as faixas
  do layout batem. Um scan de verdade substitui pela regra do `-v2`.
- **忍-176 ガマブン太 (`nrt-nin-176`, 巻ノ八, UR)** (2026-11-25): a carta
  estava sem imagem. Veio já recortada (845×1217) e com os cantos
  transparentes, mas com franja clara nas bordas retas: 1 px em cima e dos
  lados e ~5 px embaixo (o brilho médio da linha só estabiliza na 6ª).
  Aparada pra 843×1211 e reduzida a 640×919, sem esticar: proporção 0,696,
  como o 忍-365 (0,699); na tela o rodapé aparece inteiro. Alfa = o da
  origem fechado em 1 px (o recorte dela tinha um halo claro no arco) E o
  arco dos scans (25,5 px a 640). q80, 84 KB.
- **忍-177 砂の守鶴 (`nrt-nin-177`, 巻ノ八, UR)** (2026-11-25): a mesma
  origem do 忍-176 (817×1176, recortada, cantos transparentes) e a mesma
  receita: franja aparada (2 px dos lados, 3 em cima e embaixo, pra
  813×1170), 640×921 sem esticar (0,695). A origem tinha um furo
  transparente de 6×3 px DENTRO da carta, sobre o "B" do "BANDAI" do
  rodapé, que na tela mostraria o fundo da página: fechado, com a cor dos
  vizinhos. q80, 74 KB.
- **忍-354 綱手姫 (`nrt-nin-354`, 巻ノ十五, UR)** (2026-11-25): a carta
  estava sem imagem. Origem 781×1133, recortada e com cantos transparentes,
  mas tirada de uma foto: a borda física da carta aparece como um filete
  dourado-escuro em cima (3–4 linhas) e nas laterais (1–2 colunas) e claro
  embaixo (2 linhas), e a carta está levemente girada no recorte, então a
  espessura varia. Aparada pelo maior valor (2, 1, 4, 2 px), ficou com
  0,690: em 63:88 com cover, a tela cortaria 17 px embaixo, e o texto
  "BANDAI 2006" do rodapé termina a 16 px da borda. Levada a 640×894
  (63:88), como o 忍-1; a faixa verde fica a 1–5 px da do 忍-343 escaneado
  (mesmo layout). Alfa como no 忍-176. q80, 119 KB.
- **忍-254 君麻呂 (`nrt-nin-254`, 巻ノ十一, UR)** (2026-12-09): a imagem era
  a miniatura da TV Tokyo (`cardimg/n254.jpg`, 80×117). Sem arquivo
  anterior aqui, entra como `nrt-nin-254.webp`. Origem 996×1462, já
  recortada sobre um pano escuro e achatada como a do 忍-1 (0,681), com a
  carta girada ~0,3° no recorte: ela encosta na borda da imagem em cima, à
  esquerda e na metade de baixo da direita, e embaixo sobram de 0 a 6 px
  do pano. Borda medida pela cor (moldura laranja × pano: brilho > 70 ou
  R−B > 35), uma reta por borda pelo lado de dentro; cantos em (0, 3),
  (991, 0), (996, 1455) e (3, 1461). Perspectiva corrigida pra 640×894
  (63:88) com supersample 4×, cantos transparentes no arco dos scans
  (25,5 px a 640). Lado a lado com o 忍-19 escaneado, o kanji 忍 e o
  losango do elemento caem no mesmo lugar e no mesmo tamanho. q80, 140 KB.

- **忍-19/20/21 do 拡張シート 極意忍法帖 (`nrt-nin-19-alt`, `nrt-nin-20-alt`,
  `nrt-N-021-alt`)** (2026-11-24): as artes alternativas (fundo de céu azul,
  rodapé BANDAI 2003) da うずまきナルト, うちはサスケ e 春野サクラ do 巻ノ壱 —
  cartas à parte desde esse dia (`data/vintage/naruto-arte-alternativa.json`).
  O tcg-db não tem scan; veio uma FOTO das três lado a lado, 826×425, sobre
  tapete cinza e um pouco de lado. Borda de cada carta medida no cruzamento
  do brilho 120 (moldura vermelha × tapete), com precisão de subpixel, em
  linhas e colunas fixas, uma reta por borda (a base só até ~55% da largura e
  a direita até ~55% da altura: depois vêm o kunai preto e o selo verde); os
  cantos são os cruzamentos das retas. Perspectiva corrigida pra 63:88 na
  largura medida, sem ampliar (a foto dava 0,68–0,70, achatada pelo ângulo),
  com supersample 4× e cantos transparentes no raio relativo dos scans (13,9
  px a 350). q90, como o 術-211: 273×381 e 264×369, ~33 KB cada. Um scan de
  verdade substitui pela regra do `-v2`.

### Fotos do Suruga-ya no Card Game 2002~2006 (2026-12-01)

Das 1.264 cartas do Card Game, 446 estavam sem imagem nenhuma: o tcg-db tem
397 scans, a TV Tokyo só lista até o 巻ノ十三 e a lista oficial da Bandai não
tem imagem. Os quatro últimos volumes estavam quase vazios (47 de 57 no
巻ノ十四, 58 de 64 no 十五, 61 de 66 no 十六 e 55 de 57 no 十七). O Fernando
estendeu a esta linha a decisão que já valia para o Data Carddass (seção
"Fotos do Suruga-ya", mais abaixo): foto do anúncio da loja, sem licença nem
marca d'água, e só em carta que não tinha imagem. Um scan de verdade
substitui a foto pela regra do `-v2`.

- **De onde**: o jogo não tem categoria própria no suruga-ya.jp. A busca de
  venda por "NARUTO-ナルト- カードゲーム" na categoria `501080200`
  (アニメ・ゲーム) devolve 822 anúncios, 728 deles do jogo (o resto é
  冒険王ビィト e um da 疾風伝). Foi lida inteira no navegador, uma página a
  cada 30 s (o Crawl-delay do robots.txt). A foto é a mesma do Data Carddass:
  `cdn.suruga-ya.jp/database/pics/game/<código>.jpg`.
- **A busca de venda não lista tudo.** A de compra de usados
  (`/kaitori/search_buy`, mesma palavra, 1.552 produtos, 20 por página) tem
  cartas que a de venda não mostra (a 忍-339 砂瀑の我愛羅, a 忍-278, a
  COIN-1…). Ela foi lida em duas levas, e nas duas a loja parou a leitura com
  a verificação do Cloudflare: na primeira, depois de 7 páginas e da consulta
  "巻ノ十四"; na segunda, com a verificação passada pelo Fernando no
  navegador, depois das páginas 8 a 31. Ficaram 31 de 78 páginas lidas. As
  outras 47 continuam por ler, e a loja não deixa ler tudo de uma vez nem a
  uma página a cada 30 s.
- **Qual anúncio**: a régua do Data Carddass (número e nome, com `nomeChave`
  e `mesmoNome`; mesma carta com raridades diferentes só vale com a do
  catálogo; prefere o anúncio sem "（Bランク）/（Cランク）"). A mais, nesta
  linha:
  - anúncio marcado `(絵違い)`, `(背景違い)` ou `(20xx年度版)` não entra: é a
    arte de uma reimpressão. Entre `(パック版)` e `(自販機版)`, que são a
    mesma arte, vale a de pacote; a de máquina só quando é a única.
  - a moldura confere a edição. Até o 巻ノ十三 o símbolo do tipo é o kanji
    caligráfico sobre a faixa; do 十四 em diante é o quadro novo, com o custo
    em losangos. A 忍-182 冬熊ミゾレ da loja é a reimpressão de 2006 (starter
    暗躍の書), de moldura nova, e ficou de fora. A 忍-64 はたけカカシ ficou
    de fora na primeira leva (a busca de venda só a tem como ノーマル, num
    lote de reimpressões) e entrou na segunda: a busca de compra tem a
    スーパーレア do 巻ノ参, que é a do catálogo.
  - carta que só aparece no starter do volume (忍-178, 忍-363) entra: mesmo
    número, mesmo nome e a moldura da época.
  - **promo com `-R` no número é OUTRA carta.** A loja vende "PR作-2" (2005,
    do booster 忍兵法札絵巻 弐) e "PR作-2-R" (2003, brinde da Jump, NOT FOR
    SALE), com desenhos diferentes; o mesmo vale para PR作-1, PR作-3, PR忍-5
    e PR忍-6. O número do catálogo é o impresso sem `-R`, como nos scans do
    tcg-db (PR作-3, PR忍-6). Por isso a "PR作-1-R" 火影岩 não entrou na
    PR作-1. As cinco `-R` não estavam no catálogo (só a PR忍-1-R estava) e
    entraram logo depois, como cartas próprias: ver "As cinco promos `-R`",
    no fim desta seção.
  - a OP忍-2 também são duas cartas na loja (escritas "OP忍2"): a de 2004 e a
    de 2005 com o tipo em foil dourado, de desenho diferente. A do catálogo é
    a "（金箔押し）", e foi essa que entrou.
  - a 忍-391 四代目火影＆ガマブン太 só aparece como `(赤箔押し)`, a paralela
    com o nome em foil vermelho, e ficou de fora. **Leitura errada,
    corrigida em 2026-12-10**: no 巻ノ十六 toda SR sai em 赤箔 e 青箔 (a cor
    do foil no tipo e no elemento), e a 忍-391 só existe em 赤箔. Ela entrou
    pelo Mercari; ver "巻ノ十六".
  - "MEMORIAL" impresso no lugar da raridade (作-321) é da própria carta, não
    marca de reimpressão.
  - três nomes da loja têm erro de digitação e foram conferidos na foto:
    作-64 (サバイバル練習), 作-113 (巧みな連j系) e 術-314 (雷竜の竜巻).
- **Receita**: a do 術-211, igual à do Data Carddass. 117 fotos de ~350×512
  saem em ~350×489, q90 (~59 KB); 54 de ~700×1024 saem em 640×894, q80
  (~119 KB).
- Conferidas carta a carta numa folha de contato contra o nome impresso.
- **Entraram 171** (123 na primeira leva, 48 na segunda): 巻ノ五 6, 八 6,
  十 9, 十一 10, 十二 17, 十三 5, 十四 24, 十五 19, 十六 23, 十七 3,
  promos 14 e 35 das expansões (COIN+, folhas e filmes). Três anúncios
  casados não têm foto na loja: 作-284, 作-285 e 術-286.
- **Ficam sem imagem 275**: 23 no 巻ノ十四, 39 no 十五, 38 no 十六, 52 no
  十七, 43 promos, 60 das expansões e 20 espalhadas do 五 ao 十三.
- O `data/naruto/cards.js` vai junto, só com o campo `image` das 171: o sync
  do Card Game roda apenas no build completo, e sem isso as fotos só
  apareceriam depois dele.
- **As cinco promos `-R` (2026-12-01, pedido do Fernando)**: PR作-1-R 火影岩,
  PR作-2-R 伝説の三忍, PR作-3-R 受け継ぐ者たち, PR忍-5-R 初代火影 e PR忍-6-R
  二代目火影 viraram cartas do catálogo (`nrt-PRS-001R`, `-002R`, `-003R`,
  `nrt-PRN-005R`, `-006R`, na lista curada de promos), no molde da PR忍-1-R:
  nome com "（箔押し）", raridade Promo e só a versão Foil. O que as fotos da
  loja mostram nas cinco: número impresso com `-R`, NOT FOR SALE, BANDAI 2003
  e o nome em foil prateado (na de 2005 ele é tinta preta). A foto de cada uma
  é a do anúncio (GL124605 a GL124609, ~350×512), pela mesma receita. A
  PR作-1 sem `-R` segue sem imagem: a loja não a mostrou nas páginas lidas.
  Desde 2026-12-02 as cinco são o set 巻ノ零 (`nrt-vol0`), o 全員サービス do
  週刊少年ジャンプ 2003.

### 巻ノ壱: as raras na impressão de 2002 (2026-12-09)

Pedido do Fernando: ver quais cartas do 巻ノ壱 (`nrt-s01`, 70 cartas)
estavam ruins e trocar por versões melhores. Havia dois problemas:

- **22 cartas com a miniatura da TV Tokyo** (`cardimg/*.jpg`, 80×117),
  ampliada para 440 px na tela. Quase todas são R, SR ou UR: é justamente
  o que o tcg-db não tem do volume.
  - São elas: 作-5, 8, 9, 10, 14, 15, 18, 21; 術-1, 6, 10, 13, 14, 17,
    22, 24; 忍-3, 17, 20, 22, 23, 24.
- **6 cartas com o scan de uma reimpressão.** O tcg-db só tinha o scan de
  reimpressões de 2003–2006 (os grupos "※確認中"). Elas têm moldura
  holográfica clara e o ano do lado esquerdo do rodapé; a de 2002 tem
  moldura escura e "BANDAI 2002 MADE IN JAPAN" do lado direito.
  - 作-3 e 術-7 são de 2004, 術-3 e 術-19 de 2003.
  - O 忍-13 三代目火影 é de 2006, feito na China, com **outro desenho**: o
    Hokage em combate, com o bastão. O de 2002 é ele de pé, de túnica
    branca e chapéu.
  - O 作-13 ガトーカンパニー tinha o scan de 2002 no tcg-db (`S-013_2`,
    grupo 巻ノ壱), mas o sync preferia o `S-013` (reimpressão de 2005) por
    ser o código base. O sync agora não deixa um scan de grupo ※確認中
    tomar o lugar do scan do volume. Conferido no snapshot inteiro: só o
    作-13 muda. O 作-22 já era tratado como arte alternativa.

As 39 cartas restantes têm o scan do tcg-db da impressão de 2002
(340×500, reto e limpo) e ficaram. Os três que já eram curados (忍-1,
忍-2, 忍-19) também.

- **De onde**: fotos de anúncios do Mercari (1080 px) e um scan de loja do
  Mercari Shops (術-22). A busca e o recorte são os do 巻ノ十四 (seção
  abaixo), uma consulta por carta.
- **Impressão**: o Vol. 1 foi muito reimpresso, e boa parte dos anúncios é
  das reimpressões de 2003–2006, que têm a moldura holográfica. Para cada
  recorte li o ano no rodapé ampliado. Só entrou foto com "BANDAI 2002"
  do lado direito.
  - Em 作-5, 作-18 e 術-6, as primeiras cinco fotos eram todas de 2004.
    Foi preciso ir mais fundo na lista, dando preferência aos títulos com
    初期, 2002 ou 初版.
- **Escolha**: a foto mais nítida e maior, sem reflexo no rosto ou no
  texto.
  - SR e UR de 2002 têm o desenho holográfico, e o brilho aparece na foto.
  - A 忍-20 UR tem o fundo arco-íris, como na miniatura da TV Tokyo.
- **Cantos à mão**:
  - 作-8: o detector parava na linha do rodapé.
  - 術-19: o tapete cinza confundia o detector. Os lados esquerdo e direito
    vieram da máscara de saturação, e o topo e a base do zoom.
- **Tamanho**: 20 cartas saem com 640 px de largura. As outras sete ficam
  com a largura que a carta tem na foto:
  - 作-18 (623), 術-3 e 忍-23 (631), 作-8 (632) e 忍-24 (639);
  - 忍-3 (591) e 忍-17 (505).
- **Troca**: nenhuma tinha arquivo curado, então todas entram como
  `<id>.webp`. O `cards.js` vai só com o campo `image` das 27, e é o mesmo
  que o sync gera. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-1`).

### 巻ノ弐: o volume na impressão de 2003 (2026-12-09)

Pedido do Fernando, logo depois do 巻ノ壱: fazer o mesmo no 巻ノ弐
(`nrt-s02`, 57 cartas). O volume estava pior que o primeiro:

- **37 cartas com a miniatura da TV Tokyo** (80×117):
  - 作-24, 27, 28, 30, 31, 33, 34, 35, 37, 38, 39, 41, 42;
  - 術-26, 29, 30, 31, 33, 34, 35, 36, 38, 40, 41, 42;
  - 忍-25, 30, 31, 32, 33, 35, 36, 37, 38, 39, 40, 43.
- **10 cartas com o scan de uma reimpressão** do tcg-db. A impressão de
  2003 tem moldura escura e "BANDAI 2003 MADE IN JAPAN" do lado direito do
  rodapé. As reimpressões têm moldura holográfica clara e o ano do lado
  esquerdo, às vezes com as caixas de elemento e de signo.
  - 作-23 e 作-40 são de 2005; 作-26, 忍-27, 忍-28, 忍-41 e 忍-42 de 2004.
  - 作-29, 術-25 e 忍-34 são de 2003 também, mas da reimpressão de
    moldura clara.
  - O desenho muda em seis delas. Nos cinco 忍, o fundo vermelho da
    impressão de 2003 vira céu claro, mas a pose é a mesma. O 作-26
    意外性No.1 de 2004 tem outra cena, do filme (©劇場版NARUTO製作委員会
    2004). A de 2003 é o Sasuke com o Naruto e a seta vermelha.

As outras 10 (作-25, 32, 36; 術-27, 28, 32, 37, 39; 忍-26, 29) têm o scan
do tcg-db da impressão de 2003 e ficaram.

- **De onde**: fotos de anúncios do Mercari, com a busca e o recorte do
  巻ノ壱 (seção acima).
  - A lista de candidatas descarta título com outro ano (2002, 2004–2006)
    ou com palavra de reimpressão (絵違い, 背景違い, 復刻, 再販...). Põe na
    frente os títulos com 2003, 初期, 初版, パック版 ou 当時.
  - Onde a primeira busca só trouxe reimpressão, uma segunda rodada pôs
    初期 e 2003 na consulta.
  - No 術-34 SR, as 12 primeiras fotos eram todas de 2004. No 術-41, os
    três anúncios de moldura azul clara também.
- **Impressão**: li o ano no rodapé ampliado de cada recorte. Só entrou
  foto com "BANDAI 2003" do lado direito.
- **Fotos recusadas**:
  - Um anúncio do 忍-31 tinha a marca d'água do vendedor ("出品メルカリのみ
    無断転載禁止") por cima da carta.
  - A primeira foto do 忍-34 tinha o topo embaçado e foi trocada.
- **Cantos à mão** (12 cartas). O detector errou por causa do fundo:
  - 作-26, 作-35, 作-39, 術-36 e 忍-31: fundo saturado ou carta encostada
    na borda da foto.
  - 忍-27: o pano por baixo é uma ilustração.
  - 術-31 e 術-41: um playmat estampado. O 術-41 está em perspectiva
    forte, com o topo mais estreito.
  - 術-34 e 忍-28: carta escura sobre fundo preto.
  - 術-38: reflexo estourado no canto de cima à direita. É a única foto
    de 2003 achada, e mesmo com o reflexo é melhor que a miniatura.
  - 作-27: o detector comeu uns 20 px da borda direita. Apareceu
    comparando o rodapé com o do 作-24.
- **Tamanho**: 38 cartas saem com 640 px de largura. As outras nove ficam
  com a largura que a carta tem na foto:
  - 作-26 e 忍-25 (637), 忍-32 (611), 忍-28 (598) e 忍-33 (595);
  - 忍-41 (573), 忍-34 (569), 作-31 (567) e 術-41 (550).
- **Troca**: nenhuma tinha arquivo curado, então todas entram como
  `<id>.webp`. O `cards.js` vai só com o campo `image` das 47, e é o mesmo
  que o sync gera. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-2`).

### 巻ノ参: as raras na impressão de 2003 (2026-12-09)

Terceiro volume do mesmo pedido (`nrt-s03`, 57 cartas). Aqui o problema
era só um:

- **18 cartas com a miniatura da TV Tokyo** (80×117), quase todas R, SR
  ou UR:
  - 依-1 e 依-4;
  - 作-45, 47, 52;
  - 術-43, 48, 54, 55, 57, 60;
  - 忍-44, 45, 55, 56, 58, 59, 60.
- **As outras 39 já tinham o scan certo** do tcg-db. Li o rodapé de cada
  uma, e todas têm moldura escura e "BANDAI 2003" do lado direito, sem
  nenhuma reimpressão. Ficaram como estavam.

O que foi feito:

- **De onde**: fotos de anúncios do Mercari, com a busca do 巻ノ弐 (seção
  acima). Foram duas consultas por carta, uma com 初期 e outra com o
  número e 2003.
- **Impressão**: o ano sozinho não decide. Uma foto do 忍-56 diz
  "BANDAI 2003", mas tem a moldura clara da reimpressão e ficou de fora.
  O 作-52, o 術-55 e o 術-60 trouxeram muita reimpressão de 2004 e 2005.
- **Escolha**: no 術-43 e no 忍-58 troquei a primeira escolha por uma foto
  com menos reflexo. A do 忍-58 é de uma página de fichário.
  - O nome das SR e UR é estampado em folha dourada e sai apagado em
    quase toda foto (術-48, 術-55, 忍-60, 作-47). Não há foto melhor.
- **Cantos à mão** (9 cartas). Para conferir, desenhei o quadrilátero por
  cima da foto e medi a borda em vários pontos de cada lado.
  - 依-1: a carta está sobre um playmat estampado.
  - 作-52 e 忍-45: carta deitada e fotografada de lado, com perspectiva
    forte. O 忍-45 tem ainda a curva da lente.
  - 忍-58: a carta de trás no fichário aparece na borda.
  - 忍-44 e 忍-59: o detector cortou o rodapé.
  - 術-43, 術-48 e 術-55: o mesmo vendedor, com fundo cinza. Nessas fotos
    o detector perdia uns 20 px da borda direita. Apareceu no rodapé: o
    "JAPAN" encostava na borda.
- **Tamanho**: 17 cartas saem com 640 px de largura; o 作-52 fica com 628.
- **Troca**: nenhuma tinha arquivo curado, então todas entram como
  `<id>.webp`. O `cards.js` vai só com o campo `image` das 18, igual ao que
  o sync gera. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-3`).

### 巻ノ四: Suruga-ya primeiro, Mercari no resto (2026-12-09)

Quarto volume do mesmo pedido (`nrt-s04`, 57 cartas). Foi o primeiro com a
regra nova do Fernando: **o Suruga-ya antes do Mercari** ("normalmente o
que tem lá a qualidade ja é o suficiente"). A loja só abre no Chrome dele,
por causa da verificação do Cloudflare.

**Como reconhecer a impressão de 2003.** Aqui a regra é outra que a dos
Vols. 1 a 3. O 巻ノ四 original (agosto de 2003) já sai com a moldura clara,
o "BANDAI 2003 MADE IN JAPAN" do lado esquerdo, a cobra e os selos (印).
As reimpressões mudam assim:

- **2004**: mantêm a cobra e os selos, mas o rodapé diz 2004.
- **2005**: perdem a cobra e os selos. O 作-82 diz até "MADE IN CHINA".

Quem decide é o ano no rodapé.

**O que estava no ar.** Eram 43 cartas a trocar:

- **33 com a miniatura da TV Tokyo** (80×117).
- **10 com scan do tcg-db de reimpressão** (2004 ou 2005).
- **14 scans do tcg-db já eram de 2003** e ficaram como estavam: 作-67, 72,
  75, 81; 術-67, 75, 77, 81, 82; 忍-73, 74, 76, 77, 82.

O que foi feito:

- **Suruga-ya: 19 cartas.** Usei a busca de compra (`/kaitori/search_buy`),
  que traz o volume no título.
  - A foto vem da CDN, rente à carta, com 347–351 px de largura. O
    irai-6 veio com 699 e sai com 640.
  - Recorte na receita do 術-211: 63:88 na largura da foto, sem ampliar.
  - A loja marca a reimpressão no título com `(背景違い)` ou `(20xx年度版)`,
    mas não sempre. Oito fotos (依-7, 作-76, 79, 82, 84; 術-72, 74, 78)
    tinham título limpo e rodapé de 2004 ou 2005, e ficaram de fora.
  - `(パック版)` e `(自販機版)` têm a mesma arte, mas a de máquina pode ter
    raridade menor. O 術-84 é R no pacote e N na máquina; valeu a
    raridade do catálogo (N, a de máquina).
  - O 作-70 (`GL398674`) a loja arquiva no 巻ノ参, com data de 2003/05/22.
    O número é da faixa do 巻ノ四 e o rodapé diz 2003, então entrou.
- **Mercari: 21 cartas.** Usei a busca do 巻ノ弐 (seção acima): duas
  consultas por carta, uma com 初期 e outra com o número e 2003. Li o
  rodapé de 134 candidatas.
  - Cantos à mão em duas:
    - 術-68: o detector pegou o tapete preto em volta.
    - 忍-68: o detector pegou a mesa de fibra de carbono no topo. A foto
      tem curva de lente, e a borda direita sai uns 6 px mais fina no meio.
  - **Tamanho**: 17 saem com 640 px. As outras 4 ficam menores, porque a
    foto é menor (忍-68 503, 忍-69 636, 忍-71 486, 忍-72 584).
  - Os rookies holográficos (忍-67 a 72) têm brilho em quase toda foto. Ficou
    a de menos reflexo.
- **Ficaram como estavam, sem foto de 2003 nas duas lojas:**
  - 依-7: scan de 2004.
  - 作-76: scan de reimpressão.
  - 術-78: miniatura da TV Tokyo. A foto do Suruga-ya é reimpressão, e o
    Mercari não tinha a carta.
- **Troca**: nenhuma das 40 tinha arquivo curado, então todas entram como
  `<id>.webp`. O `cards.js` vai só com o campo `image` das 40, igual ao que o
  sync gera. A procedência está em `data/vintage/imagens-lojas.json` (lista
  `naruto-card-game-vol-4`; loja `suruga-ya` com a página do produto, ou
  `mercari` com o anúncio).

### 巻ノ五: o gato, os selos e as cópias de deck (2026-12-10)

Quinto volume do mesmo pedido (`nrt-s05`, 78 cartas, lançado em 23/10/2003).
Mesma ordem do 巻ノ四: o Suruga-ya primeiro, pelo Chrome do Fernando, e o
Mercari só no que faltou.

**Como reconhecer a impressão original.** O 巻ノ五 de booster tem o rodapé
"BANDAI 2003 MADE IN JAPAN", a marca do volume (a cara de gato preto) e os
selos (印). No 作 e no 術 os selos ficam à direita do rodapé; no 忍, na linha
do número. Quem decide é o ano, mas o ano sozinho não basta, por causa das
cópias que saíram nos decks:

- **Deck do próprio volume** (巻ノ五 雷鳴の書 / 風雲の書): gato e 2003, mas
  **sem selos**. A loja vende como a mesma carta. O 作-100 do Suruga-ya
  (`GL636944`) é essa cópia; a miniatura da TV Tokyo tem selos, então ele
  saiu do Suruga-ya e entrou pelo Mercari.
- **Decks de volumes depois**: mantêm o ano de 2003, mas trocam a marca pela
  do volume do deck. O redemoinho é do 巻ノ十 (烈火の書 / 迅雷の書), a folha é
  do 巻ノ八 e o 人 é do 巻ノ十二 (já com 2005). A fonte é
  `data/vintage/naruto-bandai-oficial.json` (páginas `st_*`, `bst_*`, `ex_*`).
- **Exclusivas de deck**: 作-106, 作-107 e 忍-109, 110 e 111 não têm selos em
  cópia nenhuma, nem miniatura da TV Tokyo. Nelas, sem selos é o normal. Os
  arquivos curados de 作-106 e 忍-109 a 111 (2003, gato) ficaram.

**O que estava no ar.** Eram 61 cartas a trocar:

- **50 com a miniatura da TV Tokyo**, e o 作-107 sem imagem.
- **8 com scan de reimpressão**: 依-8 e 11, 術-92, 忍-92, 93 e 113 do tcg-db,
  e os arquivos curados de 忍-112 e 114.
- **2 com scan do tcg-db da cópia do deck do 巻ノ十** (redemoinho): 忍-88 e 94.
- **17 ficaram como estavam**: 13 scans do tcg-db já de 2003 com gato (依-9,
  10; 作-93, 102, 105; 術-90, 93, 94, 100, 102, 105; 忍-91, 107) e os quatro
  curados das exclusivas de deck acima.

O que foi feito:

- **Suruga-ya: 24 cartas**, com 347–353 px de largura (a foto da CDN). O
  忍-94 é a exceção: a foto tem 693 px e sai com 640.
  - Ficaram de fora as fotos de reimpressão (rodapé de 2004 ou 2005) e as
    de cópia de deck: o 作-100 (gato, sem selos) e o 忍-92 (`GL636917`,
    redemoinho).
  - O 忍-94 tem duas fichas na loja. Ficou a `GN751193`, de 2003 com gato e
    selos.
  - O 作-104 entrou pelo Mercari. A foto do Suruga-ya (`GL636946`) também é
    de 2003, mas a loja lista a carta como N.
- **Mercari: 34 cartas.** Duas consultas por carta (com 初期, e com o número
  e 2003), e uma rodada extra para o 作-100 e o 作-106. Li o rodapé de 177
  candidatas.
  - O 作-106 só aparece sem selos, nas três cópias de 2003 que achei. Isso
    confirmou que ele é exclusivo de deck, e o curado ficou.
  - Cantos à mão em oito, e em seis pela saturação da borda. Várias fotos
    são em tapete de feltro preto, que o detector pega junto com a carta. A
    borda colorida da carta (azul, verde ou vermelha) se separa bem do feltro
    cinza pela saturação, e não pelo brilho, porque o feltro tem fiapos
    claros.
  - O 忍-89 só tinha foto de 2003 dentro de um toploader. Os cantos são os
    da carta lá dentro, não os do plástico.
  - O 忍-87 da primeira escolha estava empenado, e a base não saía reta.
    Ficou outra cópia de 2003 (`m28366902755`).
  - **Tamanho**: 24 saem com 640 px. As outras dez ficam menores, porque a
    foto é menor (作-104 628, 術-92 635, 忍-85 541, 忍-93 588, 忍-95 589,
    忍-96 620, 忍-97 613, 忍-99 598, 忍-103 585, 忍-113 632).
- **Ficaram como estavam, sem cópia de 2003 nas duas lojas:**
  - 術-86: o Suruga-ya só tinha a de 2004, e o Mercari não tinha a carta.
  - 忍-90: no Mercari, uma cópia sem marca (reimpressão) e outra lacrada no
    pacote, sem rodapé à vista.
  - 忍-104: só cópias de 2004 e 2005.
- **Raridade**: o ponto do rodapé confirma o catálogo em dois casos em que a
  loja diz outra coisa. O 作-104 é R, e o Suruga-ya lista N. O 忍-92 é R, e a
  N do Suruga-ya é a cópia do deck do redemoinho.
- **Troca**: 忍-112 e 忍-114 tinham arquivo curado (de reimpressão) e entram
  como `<id>-v2.webp`, para não pegar o cache antigo. As outras 56 entram
  como `<id>.webp`. O `cards.js` vai só com o campo `image` das 58, igual ao
  que o sync gera. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-5`).

### 巻ノ六: o girino, sem selos (2026-12-10)

Sexto volume do mesmo pedido (`nrt-s06`, 57 cartas, janeiro de 2004). O
Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no que
faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2004 MADE IN
JAPAN" e a marca do volume é um girino. Diferente dos Vols. 4, 5 e 7, o
booster do 巻ノ六 **não tem selos (印)**, então a falta deles não indica cópia
de deck. Ficam de fora:

- **Cópias dos decks de volumes depois**: mantêm o ano de 2004, mas trocam o
  girino pela marca do deck. O redemoinho é do 巻ノ十 e a folha, do 巻ノ八.
  A regra está na seção do 巻ノ五.
- **Reimpressões de 2005 e 2006**: sem girino. Algumas dizem "MADE IN CHINA".

**O que estava no ar.** Eram 45 cartas a trocar:

- **41 com a miniatura da TV Tokyo.**
- **4 com scan do tcg-db que não é o original**: 術-126 (reimpressão de
  2006, feita na China), 術-122 e 忍-120 (redemoinho) e 忍-121 (folha).
- **12 scans do tcg-db já tinham girino e 2004** e ficaram como estavam:
  作-116, 118, 120, 122, 123, 126, 132; 術-110, 116, 119, 121, 124.

O que foi feito:

- **Suruga-ya: 38 cartas.** A maioria sai com 347–353 px de largura (a foto
  da CDN). Seis têm foto maior e saem com 640: 作-117, 119, 125; 術-111;
  忍-121 e 129.
  - A busca do volume só funcionou com 試練. O título com 試験 trouxe uma
    linha só.
  - Quando a loja tinha mais de uma foto da mesma carta, valeu a de girino
    e 2004.
  - Ficaram de fora as fotos de reimpressão ou de cópia de deck, como o
    術-112 (`GL406741`, de 2005 e feito na China) e o 作-121 (`GL124329`,
    com redemoinho).
- **Mercari: 7 cartas** (作-121, 131; 術-112, 115, 122, 126; 忍-126). Duas
  consultas por carta (com 初期, e com o número e 2004). Li o rodapé de 37
  candidatas.
  - Ficaram de fora quatro candidatas: uma cópia com redemoinho de cada
    um de 作-121, 術-112 e 術-122, e uma de 2005 do 忍-126.
  - No 忍-126, o recorte automático da foto maior cortou a esquerda. Ficou
    a outra cópia de 2004, com 598 px. As outras seis saem com 640.
- **Nenhuma ficou como estava**: as 45 têm cópia com girino e 2004.
- **Troca**: nenhuma das 45 tinha arquivo curado, então todas entram como
  `<id>.webp`. O `cards.js` vai só com o campo `image` das 45, igual ao que o
  sync gera. A procedência está em `data/vintage/imagens-lojas.json` (lista
  `naruto-card-game-vol-6`).

### 巻ノ七: o leque, e o 忍-142 que era a イズモ (2026-12-10)

Sétimo volume do mesmo pedido (`nrt-s07`, 57 cartas, abril de 2004). O
Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no que
faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2004 MADE IN
JAPAN", a marca do volume é um leque (uchiwa) e a carta tem selos (印): no
作 e no 術 ficam à direita do rodapé, no 忍 ficam na linha do número. Ficam
de fora:

- **Cópias dos decks de volumes depois**, que perdem os selos e trocam a
  marca. O redemoinho é do 巻ノ十 迅雷の書 (忍-139, 140; 作-133) e a marca
  人 é do 巻ノ十二 (忍-148, 149, 150), que já diz 2005. A regra está na seção
  do 巻ノ五.
- **Reimpressões de 2005**: sem leque.

**O que estava no ar.** Eram 36 cartas a trocar:

- **34 com a miniatura da TV Tokyo.**
- **2 com scan do tcg-db de cópia do deck do 巻ノ十** (redemoinho, sem
  selos): 忍-139 e 忍-140, as versões `_2` do catálogo.
- **21 scans do tcg-db já tinham leque, selos e 2004** e ficaram como
  estavam: 依-16; 作-135, 136, 137, 139, 141, 143, 144, 145, 148, 150;
  術-129, 134, 138, 140; 忍-137, 138, 143, 144, 147, 151.

O que foi feito:

- **Suruga-ya: 27 cartas.** A maioria sai com 347–353 px de largura (a foto
  da CDN). Quatro têm foto maior e saem com 640: 依-17 e 術-133, 137, 143.
  - Ficaram de fora seis fotos:
    - 忍-148, 149, 150 e 作-133: de 2005.
    - 忍-140 (`GL194240`): com redemoinho.
    - 忍-142 (`GL636978`): de 2004, mas sem leque e sem selos.
  - 作-140 e 術-142 têm página na loja, mas a CDN não tem a foto (404).
    O 作-142 a loja não tem.
- **Mercari: 9 cartas** (作-133, 140, 142; 術-142; 忍-140, 142, 148, 149,
  150). Duas consultas por carta (com 初期, e com o número e 2004). Li o
  rodapé de 40 candidatas.
  - Ficaram de fora as de 2005 (忍-148, 149 e 150) e as do Narutimate Cross,
    de 2009, que vêm na busca pelo nome.
  - Cantos à mão no 忍-149. A busca por saturação (`tapete.py`) achou o topo
    e os lados, mas o canto de baixo à direita é escuro e enganou a base.
  - **Tamanho**: seis saem com 640 px (作-133, 140, 142; 忍-142, 149, 150).
    Três ficam menores porque a foto é menor: 忍-140 635, 忍-148 606 e
    術-142 481.
- **Nenhuma ficou como estava**: as 36 têm cópia com leque, selos e 2004.
- **Troca**: nenhuma das 36 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-7`).

**O 忍-142 não era a コテツ.** O catálogo tinha o 忍-142 como はがねコテツ, uma
segunda コテツ ao lado do 忍-143, e sem raridade. A culpa é da TV Tokyo, que
trocou as duas cartas: dá o 忍-142 como コテツ, com a miniatura da コテツ, e o
忍-143 como イズモ. A carta impressa é o contrário: 忍-142 神月イズモ e 忍-143
はがねコテツ. Isso está na lista da Bandai, na de raridade e nas fotos do
Mercari (o 忍-142 de `m43171472468`, e a コテツ de `2Ja35R4Ddx3Ujt3GAoqhW6`
com 忍-143 impresso). O 忍-143 já vinha do tcg-db certo.

- **No sync**, a correção é a lista `TVT_TROCADAS` em
  `scripts/sync-naruto-vintage.mjs`. Ela põe o nome certo e larga a
  miniatura trocada, e só vale enquanto a TV Tokyo mantiver o erro.
- **No catálogo**, o `nrt-nin-142` passa a ser 神月イズモ (Izumo Kamizuki),
  raridade N. A do hinokunian casa pelo nome e agora acha a carta.
- **O id fica**, porque vem do número. Quem marcou o `nrt-nin-142` marcou o
  忍-142, que é a イズモ.

O `cards.js` vai com o campo `image` das 36 e o nome, o nome japonês e a
raridade do 忍-142, igual ao que o sync gera.

### 巻ノ八: a folha, e as exclusivas dos decks sem selo (2026-12-10)

Oitavo volume do mesmo pedido (`nrt-s08`, 71 cartas, julho de 2004). O
Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no que
faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2004 MADE IN
JAPAN" e a marca do volume é uma folha. As cartas do booster têm selos (印):
no 作 e no 術 ficam à direita do rodapé, no 忍 ficam na linha do número. As
exclusivas dos decks do próprio volume (蝦蟇の書 e 守鶴の書: 術-164 a 168,
忍-173 a 180) também têm a folha e 2004, mas saíram sem selos. Ficam de fora:

- **Cópias do deck 巻ノ十 迅雷の書**: mantêm 2004, mas trocam a folha pelo
  redemoinho e perdem os selos.
- **Reimpressões de 2006**, com a marca da kunai no lugar da folha.

**O que estava no ar.** Eram 35 cartas a trocar:

- **26 com a miniatura da TV Tokyo.**
- **4 sem imagem**: 術-164, 166; 忍-174, 180.
- **5 com scan do tcg-db de cópia do deck do 巻ノ十** (redemoinho, sem
  selos): 術-146, 160, 161 e 忍-160, 161. São os `nrt-J-146_2`,
  `nrt-J-160_2`, `nrt-J-161`, `nrt-N-160` e `nrt-N-161`.
- **Ficaram como estavam** 36 cartas que já eram da impressão original:
  - 28 scans do tcg-db com folha, selos e 2004.
  - 8 imagens daqui, todas exclusivas dos decks (folha, 2004, sem selo):
    術-165, 167, 168 e 忍-173, 176, 177, 178, 179.

O que foi feito:

- **Suruga-ya: 31 cartas.** A maioria sai com 347–353 px de largura (a foto
  da CDN). Quatro têm foto maior e saem com 640: 作-155 e 術-145, 151, 166.
  - O 作-151 a loja lista como 巻ノ七, mas o impresso é o do 巻ノ八 (folha,
    2004, selos).
  - Ficou de fora o 忍-160 (`GL410636`): é de 2006, com a kunai.
  - O 術-161 tem um anúncio "絵違い" (`GL406751`) que ficou de fora. A carta
    do catálogo é o desenho do `GL194236`, o mesmo do scan do tcg-db.
  - Com duas fotos (パック版 e 自販機版, a do vending machine), vale a do
    pacote: 作-157 `GL238777` e 忍-172 `GL627124`.
- **Mercari: 4 cartas** (忍-154, 160, 174, 180). Duas consultas por carta
  (com 初期, e com o número e 2004). Li o rodapé de 20 candidatas.
  - Ficaram de fora o 忍-160 com redemoinho (cópia do 巻ノ十) e um 忍伝-169
    de 2008, que vem na busca pelo nome.
  - Cantos à mão no 忍-174 (`m39765896456`). A foto é sobre tapete escuro e
    nem o detector nem o `tapete.py` acertaram os cantos de baixo.
  - Os quatro saem com 640 px (忍-174 com 639).
- **O 忍-157 vai sem selo.** O booster tem selos, mas nem o Suruga-ya nem o
  Mercari têm essa cópia. As três que achei (`GL591803` e `m81687124444`,
  com folha; `m49388567350`, com redemoinho) são de deck. Fica a do
  Suruga-ya: a cópia do 蝦蟇の書 do próprio 巻ノ八, com folha e 2004. Se
  aparecer uma com selos, ela é a troca.
- **Troca**: nenhuma das 35 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-8`).

O `cards.js` vai só com o campo `image` das 35, igual ao que o sync gera.

### 巻ノ九: o anel da Akatsuki (2026-12-10)

Nono volume do mesmo pedido (`nrt-s09`, 57 cartas, setembro de 2004). O
Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no que
faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2004 MADE IN
JAPAN", a marca do volume é o anel da Akatsuki (com o kanji 朱) e todas as
cartas têm selos (印): no 作 e no 術 ficam à direita do rodapé, no 忍 ficam
na linha do número. As cartas do filme têm uma segunda linha de copyright,
"©劇場版NARUTO製作委員会2004": entre as trocadas, 依-25, 作-185, 186 e
術-181, 186, 190. Isso é normal, não é reimpressão.

**O que estava no ar.** Eram 32 cartas a trocar, todas com a miniatura da
TV Tokyo. Os 25 scans do tcg-db já tinham anel, selos e 2004 e ficaram como
estavam: 依-26; 作-175, 181, 184, 187, 189; 術-173, 174, 175, 176, 177,
179, 180, 182, 183, 185, 189, 191; 忍-188, 191, 193, 194, 198, 199, 200.

O que foi feito:

- **Suruga-ya: 31 cartas.** A maioria sai com 347–353 px de largura (a foto
  da CDN). Seis têm foto maior e saem com 640: 作-182, 186, 190; 術-178;
  忍-192, 202.
  - O 作-186 a loja lista como ノーマル, mas o impresso tem a bolinha de R,
    como no catálogo. Entrou à mão.
  - Com duas fotos, vale a do pacote (パック版), não a do vending machine
    (自販機版): 作-190 `GL625078` e 忍-202 `GU587892`. Ficam de fora os
    anúncios "絵違い" do 作-178 e do 作-190.
  - O 術-181 tem página na loja, mas a CDN não tem a foto (404).
- **Mercari: 1 carta**, o 術-181 (`m76286528523`, 640 px). Das duas
  candidatas, as duas eram da impressão original; ficou a mais nítida.
- **Troca**: nenhuma das 32 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-9`).

**O 術-187 é 魔幻, não 幻術.** A lista da Bandai dá o 術-187 como
幻術・樹縛封鎖, mas o impresso é 魔幻・樹縛封鎖 (furigana まげん), como no
catálogo e no Suruga-ya. O nome fica.

O `cards.js` vai só com o campo `image` das 32, igual ao que o sync gera.

### 巻ノ十: o redemoinho, sem selo nenhum (2026-12-10)

Décimo volume do mesmo pedido (`nrt-s10`, 71 cartas, dezembro de 2004). O
Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no que
faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2004 MADE IN
JAPAN" e a marca do volume é o redemoinho. Aqui não há selos (印) em carta
nenhuma, nem no booster. É a mesma marca das cópias do deck 巻ノ十 迅雷の書
que aparecem nos volumes anteriores: lá o redemoinho denuncia a cópia, aqui
ele é o original. As cartas do filme trazem a linha "©劇場版NARUTO製作委員会2004"
(como o 作-205), o que é normal.

**O que estava no ar.** Eram 16 cartas a trocar:

- **13 com a miniatura da TV Tokyo.**
- **3 sem imagem**: 作-205, 210 e 術-195.
- **Ficaram como estavam** 55 cartas que já eram da impressão original:
  - 46 scans do tcg-db com redemoinho e 2004.
  - 9 imagens daqui: 作-200, 204, 211, 212, 213 e 術-199, 202, 203, 211.

O que foi feito:

- **Suruga-ya: 14 cartas.** A maioria sai com 347–353 px de largura (a foto
  da CDN). Oito têm foto maior e saem com 640: 作-210; 術-195, 207;
  忍-217, 220, 221, 222, 223.
  - O 作-197 e o 作-198 a loja lista como 巻ノ九, mas o impresso é o do
    巻ノ十 (redemoinho), como na lista da Bandai.
  - Com duas fotos, vale a do pacote (パック版) ou a sem marcação, não a do
    vending machine (自販機版): 忍-220 `GU587891` e 忍-221 `GL637075`. No
    術-195, a mais nítida (`GN751194`).
  - 作-205 e 術-205 têm página na loja, mas a CDN não tem a foto (404).
- **Mercari: 2 cartas**, o 作-205 (`m37524820372`) e o 術-205
  (`m73916040327`), as duas com 640 px. Li o rodapé de 9 candidatas, todas
  com redemoinho e 2004; ficaram as mais limpas.
- **Troca**: nenhuma das 16 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-10`).

O `cards.js` vai só com o campo `image` das 16, igual ao que o sync gera.

### 巻ノ十一: o pergaminho, e o nome do 作-232 (2026-12-10)

Décimo primeiro volume do mesmo pedido (`nrt-s11`, 57 cartas, abril de
2005). O Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só
no que faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2005 MADE IN
JAPAN", a marca do volume é um pergaminho e não há selos (印), como no
巻ノ十. Ficam de fora:

- **Reimpressões de 2006**, com a marca da kunai.
- **Cópias do deck 巻ノ十二 木ノ葉の書**: mantêm 2005, mas trocam o
  pergaminho pelo kanji 人.

**O que estava no ar.** Eram 22 cartas a trocar, todas com a miniatura da
TV Tokyo. Ficaram como estavam 35 cartas que já eram da impressão original:

- **24 scans do tcg-db**: 作-220, 221, 222, 223, 225, 227, 228, 234;
  術-214, 217, 218, 222, 226, 227, 228; 忍-238, 239, 240, 241, 242, 243,
  244, 247, 249.
- **11 imagens daqui**: 作-224, 226, 229, 233; 術-215, 220, 223, 225, 230,
  231; 忍-254.

O que foi feito:

- **Suruga-ya: 20 cartas.** A maioria sai com 347–353 px de largura (a foto
  da CDN). Três têm foto maior e saem com 640: 術-216, 219 e 忍-251.
  - O 忍-234, 235 e 236 a loja lista como 巻ノ十, mas o impresso é o do
    巻ノ十一 (pergaminho, 2005), como na lista da Bandai.
  - Ficou de fora o 忍-245 `GL406860`: é de 2006, com a kunai.
  - Com duas fotos, vale a do pacote (パック版): 忍-250 `GL809561`. No
    忍-251, a mais nítida (`GN874356`).
  - O 術-224 tem página na loja, mas a CDN não tem a foto (404).
- **Mercari: 2 cartas**, o 術-224 (`m34391601155`) e o 忍-245
  (`m50144272601`), as duas com 640 px. Li o rodapé de 9 candidatas. Ficou
  de fora um 忍-245 com o 人 (`m86365384820`), que é cópia do deck do
  巻ノ十二.
- **Troca**: nenhuma das 22 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-11`).

**O 作-232 é シカマルの分析, não 一服.** A TV Tokyo dá ao 作-232 o nome do
作-204 (一服, do 巻ノ十). A miniatura dela, porém, já mostrava a carta
certa, e o nome impresso é シカマルの分析, como na lista da Bandai e na foto
do Suruga-ya (`GL406699`; o título do anúncio diz 分身, erro de digitação
da loja). O `TVT_TROCADAS` do `scripts/sync-naruto-vintage.mjs` ganhou essa
entrada, com `manterImg` porque a imagem da TV Tokyo não estava errada. Com
o nome certo, o 作-232 passa a casar com a raridade do hinokunian (N) e
ganha o nome em inglês "Shikamaru's Analysis".

O `cards.js` vai com o campo `image` das 22 e o nome, a raridade e o
apelido de busca do 作-232, igual ao que o sync gera.

### 巻ノ十二: o 人, e os dois decks pelo Mercari (2026-12-10)

Décimo segundo volume do mesmo pedido (`nrt-s12`, 73 cartas, julho de 2005).
O Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no que
faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2005 MADE IN
JAPAN", a marca do volume é o kanji 人 e não há selos (印). As exclusivas
dos decks 木ノ葉の書 e 呪印の書 têm a mesma marca e o mesmo ano. Ficam de
fora:

- **Reimpressões de 2006**, com a kunai, e a de "BANDAI 2006 MADE IN
  CHINA".
- **Cartões de outros produtos da Bandai** que vêm na busca pelo nome: os de
  plástico com o logo "NARUTO" no alto, o 忍伝-169 de 2008 e o 左近 de 2004,
  com o anel, que é outra carta.

As R de estado 2 (忍-280 a 283) trazem a figura do personagem translúcida
por cima do texto. Isso é do desenho, não é reflexo na foto. O 次郎坊
(忍-281) tem, também pelo desenho, a metade de cima marrom.

**O que estava no ar.** Eram 50 cartas a trocar:

- **40 com a miniatura da TV Tokyo.**
- **9 sem imagem**, todas exclusivas dos decks: 作-252, 254; 術-252, 253;
  忍-276, 280, 281, 282, 283.
- **O 忍-274** (うずまきナルト, do 木ノ葉の書), com uma imagem daqui que é
  reimpressão.
- **Ficaram como estavam** 23 cartas que já eram da impressão original:
  - 7 scans do tcg-db: 作-240; 術-232, 237; 忍-259, 262, 263, 270.
  - 16 imagens daqui: 作-237, 245, 248, 250, 253; 術-233, 236, 238, 241,
    244, 248, 254; 忍-275, 277, 278, 279.

O que foi feito:

- **Suruga-ya: 38 cartas.** A maioria sai com 347–353 px de largura (a foto
  da CDN). Cinco têm foto maior e saem com 640: 術-243 e 忍-255, 258, 264,
  272.
  - Com duas fotos, vale a do pacote (パック版), não a do vending machine
    (自販機版): 忍-255 `GU587890`, 忍-258 `GU587889` e 忍-264 `GU587888`.
  - Ficou de fora o 作-238 `GL637149`: é de 2006, com a kunai.
  - As exclusivas dos decks a loja não vende avulsas, então foram todas para
    o Mercari.
- **Mercari: 11 cartas** (依-33; 作-238, 252, 254; 術-252, 253; 忍-276, 280,
  281, 282, 283).
  - Quase todas saem com 640 px. O 忍-276 e o 忍-280 saem com 631, e o
    作-254 com 464.
  - **Cantos à mão em cinco.** O 術-252, 253, 忍-276 e 280 são fotos de um
    mesmo vendedor, sobre um tapete estampado que o detector junta com a
    carta. Medi as bordas a 1/4 e 3/4 de cada lado, e os cantos são o
    encontro das retas.
  - **O 作-254 é a carta da esquerda** de uma foto com duas (`m73214878893`).
    A da direita sai pela beirada da foto, no canto de baixo.
  - **O 作-254 não aparecia na busca:** o catálogo escreve 状態２の力 (com o
    2 largo) e o anúncio, 状態2の力. Achei o anúncio lendo os resultados à
    mão.
  - **O 忍-282 é o da capinha** (`m41446408919`). O mesmo vendedor do tapete
    tem outro, mas esse sai limpo pelo detector.
- **O 忍-274 continua como estava.** O único anúncio do Mercari com o
  número no título é a reimpressão de 2006 (MADE IN CHINA). A busca pelo
  deck só traz caixas lacradas do 木ノ葉の書. Se aparecer um 2005 com o 人,
  ele é a troca.
- **Troca**: nenhuma das 49 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-12`).

O `cards.js` vai só com o campo `image` das 49, igual ao que o sync gera.

### 巻ノ十三: a bandana riscada, e onze números com dois desenhos (2026-12-10)

Décimo terceiro volume do mesmo pedido (`nrt-s13`, 69 cartas, setembro de
2005). O Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no
que faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2005 MADE IN
JAPAN" e a marca do volume é a bandana com um risco. Os pontos depois do
número (•, ••) são da raridade. Ficam de fora:

- **O 忍-298 `GN431407`**, reimpressão de 2006 do starter 暗躍の書 (do
  巻ノ十五), com o galho no lugar da bandana.
- **O 術-259 "(背景違い)" `GL271390`**, de moldura roxa e com outra marca
  no rodapé.
- **O 作-262 `m60464531028` do Mercari**: tem o desenho do -alt, mas com
  outra moldura e outra marca. Não é a carta do volume.

**Onze números têm dois desenhos**, um no id sem e outro no id com `-alt`:
作-255, 257, 259, 262; 術-255, 259, 262, 264, 268, 269, 270. No Suruga-ya a
パック版 e a 自販機版 trazem artes diferentes, e "(絵違い)" ou "(b)" marcam o
segundo desenho. Casei cada foto com a miniatura da TV Tokyo do mesmo id,
pelo desenho.

**O que estava no ar.** Eram 45 cartas a trocar:

- **44 com a miniatura da TV Tokyo.**
- **1 sem imagem**: 騎-8.
- **Ficaram como estavam** 24 cartas que já eram da impressão original:
  - 19 scans do tcg-db: 騎-7; 作-255, 259, 263, 267; 術-255, 257, 258,
    259, 262, 266, 272, 273, 275; 忍-290, 291, 297, 299, 303.
  - 5 imagens daqui: 依-34; 作-262; 術-264, 268, 269.

O que foi feito:

- **Suruga-ya: 39 cartas.** 27 saem com 348–355 px de largura (a foto da
  CDN). Doze têm foto maior e saem com 640: 作-255-alt, 257-alt, 264, 265,
  266; 術-256, 260, 261, 264-alt, 265, 270-alt; 忍-294.
  - Os segundos desenhos: 作-255-alt `GU587886` (絵違い), 作-257-alt
    `GU954951`, 作-259-alt `GL406711`, 術-259-alt `GL406789`, 術-262-alt
    `GN255947` ("(b)"), 術-264-alt `GU574288` (自販機版, 絵違い),
    術-269-alt `GL637179` e 術-270-alt `GL637181` (自販機版). O 作-257 do
    outro desenho é o `GL124344`.
  - O 忍-289 a loja vende como スーパーレア (`GL238792`), e o catálogo diz
    UR. O rodapé é o de 2005, com a bandana.
  - O 忍-298 é o `GL637159`, não a reimpressão do starter.
  - Foram para o Mercari: 作-262-alt e 術-255-alt (a loja não tem), 術-268-alt
    (a loja só tem o outro desenho) e 術-270, cuja パック版 `GL637182` está
    sem foto. O 忍-305 e o 306 também não estão na loja.
- **Mercari: 5 cartas** (術-255-alt, 268-alt, 270; 忍-305, 306), todas com
  640 px.
  - **Cantos à mão em quatro** (術-268-alt, 術-270, 忍-305, 306). São fotos
    sobre tecido, ou com sombra, que o detector junta com a carta. Medi as
    bordas a 1/4 e 3/4 de cada lado, e os cantos são o encontro das retas.
- **O 作-262-alt continua com a miniatura da TV Tokyo.** O único anúncio com
  o número é o da outra moldura. Se aparecer um de 2005 com a moldura verde e
  a bandana, ele é a troca.
- **Troca**: nenhuma das 44 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-13`).

O `cards.js` vai só com o campo `image` das 44, igual ao que o sync gera.

### 巻ノ十四 inteiro pelo Mercari (2026-12-09)

Pedido do Fernando: completar o 巻ノ十四 豪華絢爛！忍大結集編 (`nrt-s14`, 57
cartas) com a melhor resolução que houvesse. Antes, 23 cartas não tinham
imagem, 9 eram scans do tcg-db (340×500) e 19 eram as fotos do Suruga-ya
(~350×490) da seção acima. Ficou 57 de 57: 50 cartas com foto nova,
todas em 640×894, menos a 依-37 (604×844) e a 作-270 (626×874), que são a
largura da carta na foto.

- **De onde**: fotos de anúncios do Mercari, 44 delas no tamanho original
  (`static.mercdn.net/item/detail/orig/photos/<id>_1.jpg`, 1080 px).
  As outras 6 são do Mercari Shops (`assets.mercari-shops-static.com/-/large/plain/…`).
  Uma loja de lá vende o volume carta a carta, com scan em fundo branco
  (~750×1024, título "BANDAI NARUTOカードゲーム 巻ノ十四 <nome>(SR)A 術-291");
  dela vieram a 術-291 e a 忍-331. A busca foi feita num navegador sem
  janela, uma consulta a cada 25–40 s (e 60 s a cada dez), duas por carta:
  "<número> <nome>" e "<número> ナルト カード". A 術-290 está na segunda
  foto de um anúncio que chama a carta de "ナルティメットカードバトル": a
  primeira foto corta a carta.
- **Qual anúncio**: o número no título (com 作/術/忍, hífen opcional).
  - Ficam fora: lote (まとめ, セット, "N枚", 複数), reimpressão (絵違い,
    背景違い, 年度版, 自販機) e título com outro número.
  - Do que sobra: folha de contato com o recorte de cada anúncio, escolha à
    mão. Critérios: carta inteira, sem reflexo no rosto nem no texto, mais
    nítida (variância do laplaciano) e maior.
  - Foto menor que 600 px de largura nem entra: é a mesma foto de ~350 px
    do Suruga-ya.
- **Recorte**:
  - **Cantos pela cor do fundo**: distância Lab da mediana da borda, Otsu,
    maior componente, envoltória convexa e uma reta ajustada por lado.
  - **Refino**: perfil de gradiente de cor ao longo de cada lado.
  - **Cantos à mão**: onde o detector errou (fundo claro ou estampado,
    carta encostada na borda, scan em fundo branco), cantos marcados numa
    grade e refinados.
  - **Saída**: cantos puxados 0,4% para dentro (tira a franja do fundo),
    homografia com 3× de superamostragem e 63:88. A largura é a da carta na
    foto, com teto de 640 e sem esticar. Canto arredondado no alfa, WebP
    q80. É a receita do `confereReceita` (`scripts/lib/imagens-lojas.mjs`).
- **Troca**:
  - Carta que tinha arquivo curado ganhou o `-v2` (o `/assets` é immutable)
    e o arquivo velho saiu: são as 18 fotos do Suruga-ya.
  - Carta sem imagem ou com scan do tcg-db ganhou `<id>.webp`.
  - O `cards.js` vai junto, só com o campo `image` das 50.
  - A procedência de cada uma está em `data/vintage/imagens-lojas.json`
    (lista `naruto-card-game-vol-14`).
- **Dois desenhos no mesmo número.** Nas fotos dos anúncios, nove R e SR
  do 巻ノ十四 aparecem com dois desenhos e o mesmo número, as duas com
  "BANDAI 2005": 作-270, 作-274, 作-279, 作-281, 作-282, 作-283, 術-284,
  術-291 e 術-295. A loja de scans as chama de "A" e "B".
  - As outras R, SR e UR do volume têm um desenho só nas fotos (de 3 a 16
    por carta). Na 忍-331 o A/B da loja é a mesma arte: o Lee pisca nas 16
    fotos. O 術-288 também tem um desenho só, nas 10 fotos que conferi.
  - Na carta que já existia ficou o desenho que ela mostrava. Na que estava
    sem imagem, o "A" da loja quando havia (作-270, 術-291), senão a foto
    mais nítida.
  - **O segundo desenho virou carta à parte (2026-12-09, decisão do
    Fernando)**: `<id>-alt` em `data/vintage/naruto-arte-alternativa.json`,
    com `mesmoSet: true`. Como saiu no mesmo booster, fica no próprio
    巻ノ十四, logo depois da original, com o mesmo número, nome e raridade.
    As reimpressões continuam no set de extras. O set passa a ter 66
    cartas no catálogo para 57 números oficiais.
  - A foto de cada segundo desenho também vem do Mercari, pela mesma
    receita. A procedência está no `imagens-lojas.json`, e na `prova` da
    lista curada fica a descrição dos dois desenhos.
  - A 作-281 B saiu de um anúncio com as duas versões lado a lado, por
    isso ficou em 509×711. O 術-291 B é o scan "B" da loja.
- **Errata da 術-290**: a carta impressa diz **百烈掌** (ひゃくれつしょう), e a
  lista oficial da Bandai (`naruto-bandai-oficial.json`) escreve 百列掌.
  Como o tcg-db não tem a carta, o catálogo herdava o erro. Desde
  2026-12-09 (decisão do Fernando) o `BANDAI_ERRATA` do
  `scripts/sync-naruto-vintage.mjs` troca o nome para o impresso. O
  snapshot da Bandai fica como a fonte publicou. A tradução continua
  "Hundred Palm Strikes", e o id não muda.
- **O que não mudou**:
  - A 作-268 segue com a foto de 349 px do Suruga-ya: no Mercari só havia a
    mesma foto, na loja do Suruga-ya de lá.
  - As outras seis já tinham imagem boa e ficaram como estavam: 作-276,
    作-278, 術-281, 術-288 e 忍-327 em 640, e 忍-333 em 520.

### 巻ノ十五: o galho, e três números com dois desenhos (2026-12-10)

Décimo quinto volume do mesmo pedido (`nrt-s15`, 64 cartas, março de
2006). O Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no
que faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2006 MADE IN
JAPAN" e a marca do volume é um galho. Do starter 暗躍の書, que saiu junto,
entram as cartas com número deste volume (作-303 e 忍-366), de mesma marca e
mesmo ano. As de número antigo do starter são reimpressões e não são destes
volumes. Ficam de fora:

- **Cartas de outros números** que vêm na busca pelo nome: um ロック・リー de
  2004, com a folha, e um 作-61 de 2005.
- **Cartões de outros produtos**: um Data Carddass (NX-223) e um cartão
  "NARUTO MYTHOS TCG".

**O que estava no ar.** Eram 39 cartas sem imagem nenhuma. Ficaram como
estavam 25 que já eram da impressão original:

- 3 scans do tcg-db: 作-294; 術-313; 忍-362.
- 22 imagens daqui: 作-295, 296, 297, 298, 300, 301, 302, 304; 術-309, 314,
  315, 317, 322, 323; 忍-344, 347, 354, 355, 363, 364, 365, 367.

O que foi feito:

- **Suruga-ya: 10 cartas**, todas com 640 px: 依-38; 作-291, 303; 術-305;
  忍-345, 348, 356, 358, 360, 366. O 作-288 da loja (`GU839407`) está sem
  foto.
- **Mercari: 21 cartas** (依-39; 作-286, 287, 288, 289, 290, 292, 299;
  術-306, 311, 312, 316, 319, 320; 忍-346, 349, 350, 351, 352, 353, 361).
  - Quase todas saem com 640 px. O 作-289 sai com 636, o 忍-353 com 603 e o
    忍-346 com 491: a carta ocupa pouco da foto. O 作-290 sai com 354, de uma
    foto de loja do Mercari Shops, a única com o número.
  - **Cantos à mão no 忍-346.** O detector pegou a carta torta. Medi as
    bordas a 1/4 e 3/4 de cada lado, e os cantos são o encontro das retas.
- **Três números têm dois desenhos**, como as R/SR do 巻ノ十三 e do
  巻ノ十四. Na carta do número entrou um desenho, pela regra do 巻ノ十四: o
  "A" da loja de scans do Mercari Shops ou, sem ele, a foto mais nítida. O
  outro é uma carta à parte, `<id>-alt`, desde o mesmo dia (decisão do
  Fernando).
  - **作-299 懸賞金の手配書**: o "A" da loja (`2JT6v6rPw4HwyUP5Sg2NAG`) é o
    do homem de quimono com o cartaz na mão, e foi esse que entrou
    (`m18324902393`). O "B" tem o cartaz "百万両" e um ninja de bandana na
    frente (`m53733604374`), e é o -alt.
  - **作-286 お弁当**: entrou o do cão mordendo (`m49251200263`). O outro é
    a mão segurando um bolinho com um rosto desenhado: no -alt está o
    `m42231929849`, de cor natural (o `m70612402492` puxa para o azul). Um
    anúncio vende os dois como "ＶＥＲ違い".
  - **作-288 伝説の発端**: entrou o que tem o de pele escura no alto, à
    esquerda (`m50187624775`). No outro ele está no alto, ao centro, com os
    outros três abaixo: no -alt está o `m51747455843` (no `m85141501524` o
    brilho do foil cobre o desenho).
- **Oito comuns continuam sem imagem**: 作-293; 術-307, 308, 310, 318, 321;
  忍-357, 359. Ninguém vende avulsas: a busca pelo nome e pelo número só traz
  lotes e outras coisas. A loja do Suruga-ya também não tem.
- **Troca**: nenhuma das 31 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-15`).

O `cards.js` vai só com o campo `image` das 31, igual ao que o sync gera.

### 巻ノ十六: a kunai, e as SR em 赤箔 e 青箔 (2026-12-10)

Décimo sexto volume do mesmo pedido (`nrt-s16`, 66 cartas, junho de 2006).
O Suruga-ya veio primeiro, pelo Chrome do Fernando, e o Mercari só no que
faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2006 MADE IN
JAPAN" e a marca do volume é uma ponta de kunai. Ficam de fora:

- **Cartas de outro número com o mesmo nome**: o 術-325 潜影蛇手 do Mercari é
  sempre o 術-76 (2003 e 2005). Um 四代目火影 de outra carta (5/3, não 5/4)
  e o 作-117 英雄の残したもの (2004) vêm na busca pelo 忍-371.
- **Lote de 2002** na busca pelo 忍-377.
- **作-313 呪印の疼き**: o único anúncio diz "作-318" no título, e a foto está
  borrada demais para ler o número impresso.

**O que estava no ar.** Eram 38 cartas sem imagem nenhuma. Ficaram como
estavam 28 que já eram da impressão original: 23 fotos do Suruga-ya (da
leva de 2026-12-01) e 5 scans do tcg-db (作-315, 318; 術-332; 忍-378, 384).

**As SR saem em duas versões, 赤箔 e 青箔.** A loja do Suruga-ya escreve
"(赤箔押し)" e "(青箔押し)", e os anúncios do Mercari dizem "赤箔", "青箔",
"SR赤" e "青". As fotos lado a lado mostram a diferença: é a cor do foil no
tipo (忍, 作戦) e no círculo do elemento, vermelho ou azul. Nos quatro 火影
muda também a cor das chamas do fundo, e no 作-314 muda até o desenho. A
carta do número fica com o **赤箔**, a única versão da 忍-391, e o 青箔 é uma
carta à parte, `<id>-alt`, desde o mesmo dia (decisão do Fernando). A nota da
leva de 2026-12-01 que tirou a 忍-391 como "paralela com o nome em foil
vermelho" leu errado: o nome vermelho é só dessa carta.

- **忍-369 二代目火影**: 赤箔 `m62162384050`. 青箔 no -alt:
  `m75214335811` (o `m18910486851` também serve, com 591 px).
- **忍-370 三代目火影**: 赤箔 `m18881117606`. 青箔 no -alt: `m13657500435`.
- **忍-371 四代目火影**: 赤箔 `m50986609959`. 青箔 no -alt: `m49920994051`, com
  cantos à mão (a foto é uma montagem do vendedor, e o fundo dela entrava no
  canto). As duas do Suruga-ya (`GU981031` e `GU981032`) estão sem foto.
- **忍-372 五代目火影**: 赤箔 `m41919462339`. 青箔 no -alt: `m36398636820`, com
  cantos à mão (o tapete preto enganou o detector). A primeira versão desta
  nota dizia que o 青箔 não tinha aparecido: estava na busca.
- **作-314 閉ざされた記憶**: 赤箔 do Suruga-ya (`GU986718`), a figura de
  corpo inteiro na névoa. O 青箔 é o rosto de perfil, em close: no -alt está
  o `m36100461004` (o `m79052847282` é amarelado e o `m11604722312` tem 477
  px). O da loja (`GU986719`) está sem foto.
- **忍-391 四代目火影＆ガマブン太**: só 赤箔, com o nome também em foil
  vermelho (`m44778873530`).

O que foi feito:

- **Suruga-ya: 3 cartas**, com 640 px: 作-314; 術-326; 忍-380.
- **Mercari: 25 cartas** (依-40, 42; 作-307, 308, 309, 310, 311, 316, 319,
  320; 術-329, 331, 333, 336, 340, 343; 忍-369, 370, 371, 372, 377, 381,
  386, 387, 391).
  - Quase todas saem com 640 px. O 作-308 e o 忍-371 saem com 627, o 作-320
    com 612, o 依-42 com 602, o 術-329 com 595, o 作-316 com 562, o 忍-370
    com 477 e o 忍-372 com 466: a carta ocupa pouco da foto.
  - **Cantos à mão** no 依-40, no 作-311, no 作-316 e no 忍-377: o detector
    pegou a carta torta ou cortou o alto. Medi as bordas a 1/4 e 3/4 de cada
    lado, e os cantos são o encontro das retas. O outro 忍-377 bom
    (`m97519245378`) tem o suporte de acrílico na frente do rodapé.
  - O 作-320 tem "MEMORIAL" no lugar da raridade: é da carta, como no
    作-321.
- **Mais três do Suruga-ya em 2026-12-11**: 作-312 (`GL406717`), 作-317
  (`GL406719`) e 術-334 (`GL406804`), todas `[ノーマル]`. A primeira versão
  desta nota dizia que a loja não tinha. Tem: o título do anúncio é que não
  traz "巻ノ十六", e a busca com o volume não acha. Procure só por
  `NARUTO カードゲーム <nome>`. As fotos têm 348×512 e saem na receita do
  術-211 (348×486, q90, ~52 KB). O rodapé diz 2006, com a ponta de kunai.
- **Sete continuam sem imagem**: 作-306, 313; 術-325, 327, 337, 338; 忍-379.
  Ninguém vende avulsas: a busca pelo nome e pelo número só traz lotes e
  outras coisas. Em 2026-12-11 a procura foi mais longe, sem foto boa:
  - No Mercari, a busca `<número> <nome>` casa também com a descrição do
    anúncio, e é assim que aparecem os lotes que listam as cartas (foi o
    que achou 11 cartas do 巻ノ十七). Para estas sete, nenhum lote.
  - No Yahoo Leilões, os encerrados (`/closedsearch/`, liberado no
    robots.txt) têm uma "巻ノ十六 ノーマルコンプ" (`g1214993740`), mas cada
    foto tem 600×450 para 18 cartas: ~95 px por carta.
  - Na Rakuma (`fril.jp/s?query=`), nada.
- **Troca**: nenhuma das 28 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-16`).

O `cards.js` vai só com o campo `image` das 28, igual ao que o sync gera.

### 巻ノ十七: a lua crescente, e duas SR com dois desenhos (2026-12-10)

Décimo sétimo volume do mesmo pedido (`nrt-s17`, 57 cartas, setembro de
2006), o do filme da ilha dos animais. O Suruga-ya veio primeiro, pelo
Chrome do Fernando, e o Mercari só no que faltou.

**Como reconhecer a impressão original.** O rodapé diz "BANDAI 2006 MADE IN
JAPAN" e a marca do volume é uma lua crescente. As cartas do filme têm uma
segunda linha, "©劇場版NARUTO製作委員会 2006", que é da carta e não marca de
reimpressão. Ficam de fora:

- **Cartas de outro número com o mesmo nome**: o 術-360 百花繚乱 do Mercari é
  sempre o 術伝-166 do 疾風伝 (2008), e um 春野サクラ é o 忍伝-192 (2008).
  Na busca pelo 忍-399 vêm o 忍-41 (2003) e uma ロック・リー de 2004. Uma das
  薬師カブト do 忍-416 é o 忍-216 (2004): o número impresso desempatou,
  porque o 5/2 e o 6/3 já não batiam.
- **O 忍-397 うずまきナルト**: avulsa, só aparecem cartas de 2005. A de 2006
  veio de um lote em 2026-12-11 (ver abaixo).
- **O 作-325 星のかけら**: o único anúncio fotografa a carta dentro do
  pacote, e o rodapé fica de fora.
- **Cartões de outro produto**: um "NARUTO MYTHOS TCG".

**O que estava no ar.** Eram 52 cartas sem imagem nenhuma. Ficaram como
estavam 5 que já eram da impressão original:

- 3 fotos do Suruga-ya, da leva de 2026-12-01 (術-353; 忍-406, 414).
- 2 scans do tcg-db (作-332; 術-347).

O que foi feito:

- **Suruga-ya: 1 carta**, o 作-334 (640 px). As outras não estão na loja,
  ou estão sem foto.
- **Mercari: 18 cartas** (作-331, 335; 術-345, 346, 350, 356, 357, 361;
  忍-398, 399, 400, 403, 405, 409, 412, 415, 416, 417).
  - Quase todas saem com 640 px. O 術-361 sai com 627, o 忍-398 com 595, o
    術-356 com 585, o 忍-400 com 573, o 忍-417 com 560 e o 忍-403 com 551.
  - O 術-346 é o scan da loja do Mercari Shops (`2JNKTY9hY8VMfqeCx5BR8P`).
  - O primeiro 忍-417 estava num sleeve. Entrou o outro anúncio
    (`m49298383725`).
- **Duas SR têm dois desenhos**, como as do 巻ノ十三 ao 十五. A loja de scans
  tem só o 術-346, sem "A" nem "B", e o desenho dela é o da carta do número.
  O segundo desenho é uma carta à parte, `<id>-alt`, desde o mesmo dia
  (decisão do Fernando).
  - **術-346 月光螺旋丸**: na carta do número, o Naruto nos ombros do
    grandalhão de roupa azul com espetos. No -alt, o rosto dele em close,
    gritando (`m98025579157`; o `m83126865473` tem reflexo do holo por cima
    do desenho, e o `2JYWRZGyc8nv3Z3Mqmvxjs` está cortado).
  - **術-356 師匠譲りの豪腕**: na carta do número, a figura de costas e a
    rocha rachada (`m28212743135`). No -alt, a Sakura de frente, com o punho
    no rosto (`m89477002719`, com cantos à mão: a carta está num sleeve). A
    primeira versão desta nota dizia que só havia foto cortada desse desenho
    (`2JYWQgq2iUuzKstLc6Z3Rb`); a inteira estava na busca.
- **Mais uma do Suruga-ya em 2026-12-11**: o 術-360 (`GL314582`,
  `[ノーマル]`), achado na busca só pelo nome, como as três do 巻ノ十六. A
  foto tem 349×512 e sai em 349×487, q90. O rodapé diz 2006, com a lua
  crescente e a linha do filme.
- **Troca**: nenhuma das 19 tinha arquivo curado, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`
  (lista `naruto-card-game-vol-17`).

O `cards.js` vai só com o campo `image` das 19, igual ao que o sync gera.

**Mais 11 cartas em 2026-12-11, de dois lotes do Mercari.** A primeira
rodada só olhou o título dos anúncios, e ninguém vende essas avulsas. A
busca `<número> <nome>` casa também com a descrição, e é nela que os lotes
listam as cartas. O rodapé de todas diz 2006, com a lua crescente e a linha
do filme.

- **`m38956247768`** ("9枚セット … 劇場版 2006"; a descrição lista 忍-397…404
  e 依-44/46): 忍-397, 402, 404; 依-44, 46. Uma carta por foto, 640 px.
  Cantos à mão, porque a foto pega as vizinhas (no 忍-404 e no 依-46 o
  refino errou o canto de cima, à esquerda).
- **`m59157046675`** ("劇場版みかづき島のアニマル騒動 15枚セット", 2 a 4
  cartas por foto): 術-348 (487 px), 依-45 (318), 忍-401 (313), e 術-359,
  作-327 e 作-323 com ~230 px (quatro cartas numa foto de 1080). Pequenas,
  mas são a carta inteira, de frente e nítida. O detector rodou numa janela
  de cada carta, para não juntar com as vizinhas. O outro 忍-401
  (`m32299173905`, foto 8) tem 329 px, mas o reflexo lava as cores.
- Um lote de 18 cartas do mesmo filme (`m63976656353`) tem ~160–200 px por
  carta: ficou de fora.
- **Raridade**: dez delas não tinham (o 依-44 já estava lido). Pelos pontos
  do rodapé, o 術-348 é SR (••), o 忍-404 é R (•), e as outras oito são N.
  As linhas estão em `data/vintage/naruto-raridade-impressa.json`, e o
  `cards.js` leva também o campo `rarity` dessas dez. Nas fotos de ~230 px
  o ponto ainda aparece: ele tem ~3 px, claro sobre o verde ou o azul.
- **Troca**: nenhuma das 11 tinha imagem, então todas entram como
  `<id>.webp`, na mesma lista `naruto-card-game-vol-17`.
- **21 cartas continuam sem imagem**: 作-324, 325, 326, 328, 329, 330, 333,
  336, 337; 術-344, 349, 351, 352, 354, 355, 358; 忍-407, 408, 410, 411, 413.
  O Yahoo Leilões e a Rakuma não têm nenhuma delas com foto boa.

### Os cinco conjuntos especiais, na impressão original (2026-12-11)

Pedido do Fernando no mesmo dia: as cartas sem imagem do starter 秘技伝授
(`nrt-sp-higi`), das folhas do 極意忍法帳 (`nrt-sp-gokui`), das folhas do
filme 雪姫忍法帖 (`nrt-sp-yuki`), da Coin Plus Vol. 1 (`nrt-sp-coin1`) e da
folha de expansão da pedra de Gelel (`nrt-sp-kfs`). Eram 31 sem imagem, e
entraram as 31. O Suruga-ya veio primeiro, pelo Chrome do Fernando, e parou a
busca com a verificação do Cloudflare depois de 38 consultas. O resto veio
do Mercari.

**Como reconhecer a impressão original.** O ano do rodapé decide, como nos
volumes:

- 秘技伝授: BANDAI 2003, com a marca do pergaminho e a fileira de selos. A
  reimpressão de 2005 não tem nenhum dos dois, e no 作-61 e no 作-65 até o
  desenho muda.
- 極意忍法帳: BANDAI 2003, com o ponto. Ficam de fora uma de 2006
  (`m34177943071`) e o 術伝-108 de 2008, que é de outro jogo (`m10540189100`).
- 雪姫忍法帖: "BANDAI 2004 MADE IN JAPAN", com a linha do filme e a moldura
  antiga. O 忍-182 do Suruga-ya é a reimpressão de 2006, de moldura nova (ver
  a seção do Suruga-ya).
- Coin Plus: BANDAI 2005, holo.
- Pedra de Gelel: "BANDAI 2005 MADE IN CHINA", com a linha do filme. As
  cartas das folhas são feitas na China, como as da 拡張ファイリングシート２.

O que foi feito:

- **秘技伝授: 5 cartas pelo Mercari** (作-61, 65; 術-65; 忍-65, 66), 640 px,
  menos o 忍-66 (471: a única foto de 2003 é pequena). O 術-65 煙玉 foi o
  último: a busca pelo nome só trazia a reimpressão de 2005, e o de 2003
  apareceu buscando `術-65 煙玉 2003` (`m52599267708`, "2003年 初期"; o
  rodapé confirma).
- **極意忍法帳: 6 cartas pelo Mercari** (作-108, 109, 112; 術-107, 108;
  忍-115). O 作-112 sai com 519 px e o 忍-115 com 611.
- **雪姫忍法帖: 10 cartas.**
  - Suruga-ya: 依-21 e 依-24 (348×486, receita do 術-211), 作-171, 作-173 e
    術-169 (640 px). A loja vende estas como versões do 巻ノ八/九 (máquina
    ou rara), mas o rodapé é o de 2004 e o desenho é o mesmo.
  - Mercari: 依-22, 術-172, 忍-181, 182, 184. Cantos à mão no 依-22 e no
    忍-181: o reflexo rosa escondia a borda de cima, à direita, e a borda de
    verdade fica onde o reflexo acaba. O 忍-184 é o `m53481552263`, de
    rodapé nítido; o `m86888982021` é mais borrado.
- **Coin Plus: 2 cartas pelo Mercari** (COIN-5, 7). O COIN-7 está num
  sleeve: cantos à mão.
- **Pedra de Gelel: as 8 que faltavam, pelo Mercari** (騎-1, 3, 4, 6;
  忍-284, 285, 286, 287).
  - **Os quatro 忍 trazem impresso 忍-274 a 忍-277**, não 忍-284 a 287 como
    na lista oficial da Bandai e no catálogo. São as mesmas quatro cartas,
    na mesma ordem (ナルト, サクラ, シカマル, 我愛羅), com o fundo de pedra do
    filme e o rodapé "MADE IN CHINA". O número do catálogo ficou como está:
    no 巻ノ十二, o 忍-276 é a チョウジ, também com 忍-276 impresso. Fotos do
    `m84993916319` (uma carta por foto); o lote `m43405854467` confirma a
    シカマル e o 我愛羅.
  - O 騎-1 é a テムジン com o escudo. A outra テムジン (騎-7) é do 巻ノ十三.
- **Troca**: nenhuma das 31 tinha imagem, então todas entram como
  `<id>.webp`. A procedência está em `data/vintage/imagens-lojas.json`, numa
  lista por conjunto (`naruto-card-game-secret-technique-starter-box`,
  `-gokui-ninpocho-expansion-sheets`,
  `-ninja-clash-in-the-land-of-snow-movie-expansion-sheets`,
  `-coin-plus-vol-1` e `-expansion-filing-sheet-legend-of-the-stone-of-gelel`).

O `cards.js` vai só com o campo `image` das 42 cartas desta leva, igual ao
que o sync gera.

### Torneio e promos: as 53 que faltavam (2026-12-23)

`nrt-tournament` (23 cartas) e `nrt-promo` (30) eram o maior buraco do jogo:
quase nenhuma promo tem scan no tcg-db nem página na TV Tokyo. As 53 são foto
de anúncio, na regra de 01/12/2026 (só pra carta sem imagem nenhuma). Os dois
sets ficaram completos.

- **Suruga-ya primeiro: 7 cartas** (PR作-10, 13, 14; PR術-1, 2; PR忍-13, 14).
  A PR忍-14 é 694×1024; as outras, ~349×512. As outras 46 não têm foto lá
  (os certificados aparecem como "NO IMAGE").
- **Yahoo! Japan: 33 cartas**, 29 do Flea Market (`yahoo-fleamarket`) e 4 de
  leilão encerrado (`yahoo-auctions`). É a primeira leva com essa fonte. As
  fotos têm até 1200 px, e a busca de encerrados guarda mais promo do que o
  Mercari.
- **Mercari: 13 cartas**, 3 delas do Mercari Shops (PR作-18, PR依-1, PR騎士-1).

O que foi conferido na foto antes de entrar:

- **PR作-26 tem dois fundos.** O vermelho traz no rodapé "カードダスカーニバル
  札の里攻防合戦バージョン" e é a versão da Carnival, trocada pelo 半券 da Jump,
  fora de torneio. O **azul** não traz esse texto: é o 通常版, o prêmio de
  torneio que o catálogo descreve. Entrou o azul. Quase todo anúncio à venda é
  do vermelho.
- **OP忍-3 e OP忍-5 têm dois desenhos.** O de 2004 (campanha do ほっかほっか亭)
  traz "NOT FOR SALE" e o nome em branco; o de 2005 (拡張シート do
  忍兵法札絵巻 弐) tem o tipo e o nome em foil dourado. A OP忍-1, a 2 e a 4 do
  catálogo já eram as de 2005, então a 3 e a 5 também são.
- **PR作-1 não é PR作-1-R.** A foto é a de 2005, com foil dourado no nome.
- **Certificados de 2003: existe uma edição asiática**, com o texto em chinês
  (在這種證明…) e a mesma arte. Os dez que entraram são os japoneses, lidos um
  a um. Título na horizontal = 2003; título na vertical, "Xクラス任務" = 2005;
  "Xランク" = 2006.
- **PR作-25 é a menor das 53 (305×426).** A foto grande do mesmo anúncio tem a
  marca-d'água do vendedor sobre a arte, e a outra que existe é através de um
  estojo de graduação, sem cor. Ficou a foto das três cartas juntas, sem marca.
  Trocar se aparecer uma melhor.
- **TR-2005-A**: a foto acaba rente à borda de baixo da carta; podem faltar
  alguns pixels da margem, nada do desenho.

Recorte na receita das fotos de loja, com cada uma vista com folga em volta e
a linha de corte desenhada. Foi assim que apareceram quatro cantos errados que
a proporção da carta não denunciava: no TR-2003-C o detector parava na linha
interna da moldura e comia a margem esquerda. A procedência está em
`data/vintage/imagens-lojas.json`, nas listas
`naruto-card-game-tournament-trophy-cards` e `naruto-card-game-promotion-cards`.

### 任務完遂証明書 de 2006 (2026-12-02)

`nrt-TR-2006-S` a `-D`: as imagens oficiais da página do 任務完遂ポイントシステム
da Bandai (`carddas.com/naruto/event/point/s.jpg`…`d.jpg`, captura de
08/05/2006 no Wayback), 120×175, só recomprimidas em webp q90 (~11 KB). São
pequenas, mas são a carta inteira, de frente e sem texto por cima; a mesma
página tem as miniaturas `s_*.jpg` (75×109) e a da Carnival (`cardca/card/`)
traz a legenda em vermelho sobre a carta. A Bandai arquivada só tem a 2003 A
e D, em perspectiva, então os certificados de 2003 e 2005 vieram de foto de
anúncio (ver "Torneio e promos", acima). Fontes de cada certificado em
`data/vintage/naruto-torneio.json`.

## 疾風伝 カードゲーム (`nrt-scg-*`, 2007–2008)

O `sync-naruto-shippuden.mjs` lê esta pasta do mesmo jeito (`<id>.<ext>`;
o `-v2` ainda não). Das 573 cartas, só 13 têm scan no tcg-db.

- **290 cartas com foto de anúncio do Suruga-ya** (2026-12-25): decisão do
  Fernando, sem licença da loja, como no Data Carddass e no Naruto Card Game.
  A loja usa três nomes pro mesmo jogo, e é preciso buscar os três:
  `NARUTO 疾風伝 CARDGAME` (311 anúncios), `NARUTO-ナルト- 疾風伝
  カードゲーム` e `NARUTO 疾風伝 CARD GAME`, com espaço (3 avulsas cada).
  Procedência de cada foto em `data/vintage/imagens-lojas.json`, lista
  `naruto-shippuden-2007-2008`.
  - **Conferência**: carta por carta, pelo número impresso no rodapé e não só
    pelo título, porque há vários Narutos, Sakuras e Sasukes. Pegou um erro da
    loja: o anúncio GN890756 diz 忍伝-217, mas a carta da foto é a
    **忍伝-216** 春野サクラ. A 忍伝-217 (春野サクラ＆日向ヒナタ) segue sem
    imagem. Em 8 fotos pequenas (261×384, todas do 第七幕) o número não se lê;
    ali valeu o nome, que é único no jogo.
  - **Receita**: 63:88 na largura que a foto tem, sem ampliar (a maioria com
    ~350 px; as maiores reduzidas a 640), cantos transparentes, q90 até 400 px
    e q80 acima. Linha escura do scanner aparada (1 a 3 px) só nas 忍: nas 術 e
    nas 作 o preto da borda é da própria carta.
  - **Sem foto**: 10 cartas têm anúncio, mas a foto não existe (忍伝-007, 010 e
    227, 術伝-061, PR忍伝-1, 2, 4, 5, 7 e 8). Outras 259 não têm anúncio.

- **PR忍伝-3 はたけカカシ (`nrt-scg-pr-nin-003`, promo NOT FOR SALE, 2007)**
  (2026-11-24): scan do dono; a carta estava sem imagem. Receita da COIN-8.
  O scan tem sombra à esquerda e embaixo, e a carta está levemente torta (a
  borda esquerda vai de x 42 a 41 e a direita de 1044 a 1045, de cima pra
  baixo): caixa por dentro, em x 43–1043, y 17–1394. O cinza que encosta
  embaixo e à esquerda é o painel prateado da carta, não a sombra. 640×881,
  q80, 129 KB. Proporção 0,726, sem esticar.

## Data Carddass (`nrt-dc-*`, `nrt-nf-*`, `nrt-nx-*`)

Os syncs do arcade (`sync-naruto-datacarddass.mjs` e
`sync-naruto-dc-cross-formation.mjs`) leem esta pasta do mesmo jeito: arquivo
com o id da carta vira a imagem dela. Nenhuma fonte de lista do arcade tem
scan, então quase tudo aqui saiu dos sites oficiais da Bandai, que saíram do
ar e ficaram no Wayback Machine (2026-11-04):

- **Card Battle (`nrt-dc-dn-*`, `nrt-dc-dnp-*`, `nrt-dc-na-*`)**: as imagens da
  lista oficial, `carddas.com/datacarddas/naruto/card/DN-001T.gif` e afins,
  185×269. São as 249 DN, as 36 promos (DNP-001–030, 030S, 030J, NA-001–004) e,
  da Mission, só a `nrt-dc-nm-202` (a única que o Wayback guardou). A DN-136–140
  só existe como `DN-136TC2.gif`, a da スペシャルコンボシート２ em que estrearam.
  Os outros sufixos (T2–T8, TJ, TK…) são a carta que voltou num volume
  seguinte, e nem sempre igual:
  - **第３弾 (`nrt-dc-dn-001t3` … `-062t3`, 22 cartas)** (2026-12-01): a lista
    oficial marca o que mudou em cada uma, e a imagem mostra: desenho novo
    (10), fundo novo (8) ou estampa de foil nova, com o elemento e o nome em
    vermelho (4). São cartas próprias do set do 第３弾 desde esse dia
    (`cardBattleVolumes` no `data/vintage/naruto-dc-oficial.json`), cada uma
    com a `DN-xxxT3.gif` dela (capturas de 2006 e 2007 no CDX), na mesma
    receita das outras. Conferidas uma a uma ao lado da carta de estreia.
    As duas que voltam só com o padrão do holo mudado (DN-051 e DN-052) não
    têm imagem própria na lista oficial e seguem na carta de estreia.
  - **Os outros volumes e as duas folhas combo (151 cartas)** (2026-12-01,
    no mesmo dia): `-t2` (第２弾, 10), `-t4` (第４弾, 16), `-t5` (第５弾, 14),
    `-t6` (第６弾, 12), `-t7` (第７弾, 4), `-t8` (第８弾, 10), `-tj` e `-tk`
    (スペシャルコンボシート, 39 e 6) e `-tc2` e `-tcb` (スペシャルコンボシート２,
    39 e 1). Mesma origem (`card/DN-xxxT<sufixo>.gif`) e mesma receita. O
    que a imagem mostra: nos 弾, desenho ou fundo novo, como a lista diz; no
    第８弾 a carta inteira é outra (a moldura do ナルティメットSP！, com o
    nome em letras romanas na lateral); nas folhas combo, fundo próprio e os
    marcadores de combo coloridos. As DN-136–140 da folha ２ não entram: é
    onde elas estrearam, e a `DN-136TC2.gif` já é a imagem da
    `nrt-dc-dn-136`. O Wayback recusa pedido em sequência (a cada ~13
    imagens, por alguns minutos): baixar uma por vez, com 3 s entre elas, e
    esperar na recusa.
- **Formation (`nrt-nf-*`, os 7 capítulos e as シークレットミッションカード) e
  Cross (`nrt-nx-*`, 第1・2・5・6・7章)**: o Wayback não guardou a imagem das
  cartas, só os PDFs de checklist (`formation/pdf/cardchecklist_nf_*.pdf` e
  `x/pdf/cardchecklist_nx_*.pdf` do fudanin.com), A4 de 300 dpi com uma
  miniatura de cada carta. Recortadas na resolução do PDF (~166×240, as
  deitadas 241×165), aparadas na borda cinza da célula. A ordem é a da folha
  (número crescente), conferida carta a carta numa folha de contato contra o
  número impresso. Duas exceções: o 第4章 põe a NFM-002 antes da NFM-001, e o
  第5章, a NFM-005 antes da NFM-004.
  - **NF-139: a imagem da checklist é errada (auditoria de 02/12/2026).** Na
    checklist do 第3章
    (captura `20090219110703`), a célula da NF-139, legendada デイダラ, traz a
    arte da NF-189 干柿鬼鮫 do 第4章 — erro da própria Bandai, e o recorte
    copiou. A captura de 2008 do mesmo PDF está truncada no Wayback. O
    `nrt-nf-nf-139.webp` saiu. O de hoje é a foto do Suruga-ya, com o nome
    デイダラ na carta (2026-12-24, última seção): não trocar pela da checklist.
    A auditoria olhou as ~820 imagens fora do Card Battle (Mission,
    Formation e Cross) numa folha de contato com o nome do catálogo; esta foi
    a única com personagem errado.
- **Mission 第2章 e 第3章 (`nrt-dc-nm-051`–`092` e `-093`–`136`) e a
  `nrt-dc-nm-187`** (2026-11-13): os folhetos oficiais (チラシ) da máquina,
  `carddas.com/naruto/mission/room/leaflet_{21,31,41}.pdf`, capturas
  `20100120044835`, `20100120044901` e `20100120041612`. Cada um é uma página
  com TODAS as cartas do capítulo em grade e a legenda `NM-xxx` + nome embaixo
  de cada uma, sem marca d'água. Cuidado com o CDX: com `collapse=urlkey` ele
  só mostra a captura de 2008, truncada em ~130 KB (metade cinza); a inteira
  é a de 2010. Recorte na resolução da imagem embutida (JPEG 2039×2894 no 21
  e no 31), pela moldura preta da carta:
  - 第2章: carta de 180×264, canto em x = 84 + 211,3·coluna e
    y = 710 + 344,4·linha. As raras de topo vêm maiores, 381×555: NM-054 em
    (90, 717) e NM-056 em (1569, 718).
  - 第3章: carta de 155×226, x = 499 + 177,6·coluna e y = 489 + 308,6·linha.
    As quatro ナルティメットレア vêm em 406×592: NM-135 (61, 565), NM-136
    (1572, 565), NM-111 (61, 1677) e NM-128 (1572, 1677).
  - A ordem é a da folha (número crescente, pulando as grandes), conferida
    carta a carta numa folha de contato contra a legenda impressa.
  - 第4章: o folheto é um A4 de 300 dpi fatiado em 103 tiras de 2481×35 que se
    sobrepõem em 1 linha, mas a arte dentro dele é um 100 dpi ampliado 3× e
    muito comprimido. As 46 miniaturas dão ~50×72 de informação real e as
    quatro médias (NM-140, 146, 168, 169) ~109×159, borradas: ficaram de fora.
    Só a 九尾レア NM-187, a maior da folha, entrou, reduzida à resolução real
    (170×247) e com a faixa branca de 2 linhas que o arquivo tem em
    y = 1542–1543 trocada pela média das vizinhas.
  - 第1章 (`leaflet_11.pdf`): as cartas têm ~55×78, pequenas demais. Não entrou.
- Estas fontes oficiais não cobrem: a Mission 第1章, 第4章 (menos a NM-187),
  特別任務の章, promos e NC, que não têm folheto ou têm um pequeno demais; as
  séries à parte da Formation e da Cross (promos, clear cards, folha de 4,
  pocket file) e a Cross 第3・4章, cujos PDFs não foram arquivados. A imagem
  dessas vem de foto de anúncio, nas seções abaixo.

Tudo abaixo dos ~440 px do contrato, porque não há versão maior em lugar
nenhum. Webp q88 sem metadado. As curadas do dono (fotos, ~420 px:
`nrt-dc-dn-004`, `-008`, `-051`, `-083`, `-214`, `nrt-dc-nm-003`, `-016`,
`nrt-dc-can-001`, `nrt-nx-nxp-spi`) ficaram como estavam: a leva do Wayback
não sobrescreve arquivo que existe. Scan melhor de uma carta substitui o
arquivo dela; depois rode os dois syncs (o CI também roda). Atenção ao nome:
vale a regra do `-v2` lá de cima, e estes dois syncs ainda não a entendem.

**NXP-003 うずまきナルト (`nrt-nx-nxp-003`, promo da Cross, 2009)**
(2026-11-23): scan do dono, pela receita das três do Card Game lá em cima
(recorte na borda, cantos transparentes), 640×894 em q80. É a segunda das 13
promos da Cross com imagem, depois da `nrt-nx-nxp-spi`.

**NXP-002 うちはサスケ (`nrt-nx-nxp-002`, promo da Cross, 2009)**
(2026-11-23): esta veio diferente: já recortada rente à carta, 702×1024,
cantos em fundo escuro, e ACHATADA na largura (0,686). A proporção certa é a
da NXP-003, escaneada e do mesmo tipo de carta (0,716): lado a lado, com a
mesma largura, as faixas do layout (código de barras, 忍力, 奥義, rodapé) só
batem com a NXP-002 levada a 640×894. Sem isso, a tela da carta (cover em
63:88) cortaria o rodapé com o número. Os cantos são uma máscara arredondada
com o raio medido na NXP-003 (25,5 px a 640), mais uma rampa de alfa pelo
escuro só ao longo do arco dos dois cantos de cima, onde sobrava um fio do
fundo. q80, 132 KB.

### Fotos do Suruga-ya (2026-11-28)

Das 1.367 cartas do arcade, 385 continuavam sem imagem: nenhuma leva acima
cobre a Mission 第1章, 第4章 e 特別任務の章, as promos, os 疾風クリアカード
(NC), nem a Cross 第3・4章 e as séries à parte. A regra até aqui era que foto
de loja não é fonte limpa. Para estas cartas o Fernando decidiu usar as fotos
dos anúncios do Suruga-ya. Elas não têm licença, nem marca d'água. Um scan de
verdade substitui a foto pela regra do `-v2`.

- **De onde**: a categoria `501080113` (NARUTOデータカードダス) do
  suruga-ya.jp, lida inteira no navegador (o site pede verificação de
  navegador; uma página a cada 30 s, o Crawl-delay do robots.txt). De cada
  anúncio saem o código do produto e o título. A foto é
  `cdn.suruga-ya.jp/database/pics/game/<código>.jpg`, a maior que a loja tem:
  345–353×512 na maioria, 690–706×1024 em 60 cartas, 261×384 numa. O webp do
  site é a mesma imagem recomprimida. As de ~700 px têm detalhe de verdade e
  não são ampliadas: reduzidas à metade e ampliadas de volta, erram 10,6 de
  brilho em média.
- **Qual anúncio**: a mesma régua da raridade (`nomeChave` e `mesmoNome`, em
  `scripts/naruto-raridade-hinokunian.mjs`). Primeiro, o número da carta e o
  nome iguais ou parecidos. Quando o mesmo número e nome aparecem com
  raridades diferentes (a paralela anunciada junto da normal), só vale o
  anúncio da raridade do catálogo; se o catálogo não tem raridade, a carta
  fica sem foto. Entre os anúncios que sobram, entra o sem "（Bランク）/
  （Cランク）" no título, que é o estado do item usado. A foto de catálogo é a
  mesma nos dois casos: as 23 que só tinham anúncio B/C saíram sem desgaste.
- **Receita**: a do 術-211. A foto vem recortada rente à carta, de cantos retos
  e achatada (0,67–0,69, como a NXP-002). Ela é levada a 63:88 na largura que
  veio, sem ampliar e no máximo 640, com cantos transparentes no raio relativo
  dos scans (25,5 px a 640) e supersample 4× no arco. Sai em webp sem metadado:
  as de ~350 px em q90 (~71 KB), as de 640×894 em q80 como os scans (~129 KB).
- Conferidas carta a carta numa folha de contato contra o número e o nome. Na
  Cross, a faixa de código de barras no alto faz parte da frente da carta até
  o 第3章 (como no scan da NXP-003) e some a partir do 第4章 (como na NX-200 do
  PDF do 第5章). Não é resto de fundo.
- Entraram **164** cartas: Mission 第1章 31, 第4章 29, 特別任務の章 33, promos 7,
  NC 5; Cross 第3章 22, 第4章 21, 第5章 1 (NX-SPI), promos 4; Formation
  promos 10, 疾風クリアカード2 1. Três anúncios casados não têm foto na loja
  (NM-023, NM-035, NFC-010).
- **Ficaram sem imagem 221** nesta leva, que a página de venda do Suruga-ya
  não mostrava. Entre elas, todas as フォーマンセルシート (NFF), as do McDonald's
  (NX-MAC), as das ポケットファイルダス e as da Vジャンプカードフェスタ. A loja
  tinha a maioria: a página de venda é que só mostra o que está em estoque
  (ver a leva de 2026-12-24).

### Auditoria da Mission (2026-12-02)

Relatório em `docs/NARUTO_MISSION_AUDIT_REPORT.md`. As 196 imagens que a
Mission tinha foram conferidas: 160 lado a lado com as fotos da Narutoya
(naruto-card.jp), as outras 36 pelo painel de baixo (nome, 奥義 e ataque)
contra a lista oficial. Nenhuma errada.

- **DMP-000, DMP-000J e DMP-000S (`nrt-dc-dmp-000`, `-000j`, `-000s`)**: são
  as mesmas cartas físicas das DNP-030, 030J e 030S do Card Battle, com os
  dois códigos. Mesma distribuição (Jump Festa 2007, 4連勝, guia 巻之二), e a
  imagem oficial da DNP-030 já é a carta no layout da Mission, com o 奥義, o
  efeito e os números (1600/100/1800) que a lista da Mission dá à DMP-000.
  Os arquivos são cópia byte a byte dos `nrt-dc-dnp-030*.webp`; as duas
  cartas seguem no catálogo, cada uma no set em que a Bandai a lista.
- **88 fotos do Suruga-ya** (第1章 16, 第4章 21, 特別任務の章 15, promos 9,
  NC 27), com a mesma decisão e a mesma receita da seção de cima, só em carta
  sem imagem nenhuma. A busca da categoria de 28/11 só vê o que está à venda.
  O código do produto veio por dois caminhos novos:
  - o anúncio do 駿河屋 ヤフー店, mesmo encerrado, traz o código
    (`shoppingItemCode`) no HTML. Deu 5 cartas (NM-174, NM-207, NC-007,
    NC-010, NC-014);
  - a ordem dos códigos da loja segue o número da carta: g8903888 + n =
    NM-n até a NM-187, g8904075 + n = NC-n, g8904127 + n = DMP-n, e
    gg594246–gg594289 no 特別任務の章, com saltos. Foi medida pelas 105 fotos
    do #397 (o hash da foto do catálogo casa com o do código), e os cinco
    códigos do Yahoo caem onde ela diz.
  A ordem é só pista. Cada foto foi conferida numa folha de contato pelo
  impresso: nome, 奥義 e ataque, efeito, a Ｗ e os três números
  (攻撃/防御/体力) da página de detalhe da Bandai, que separam cartas com o
  mesmo golpe (NM-189 × NC-001). Quatro números têm dois produtos na loja
  (NM-001, 005, 011, DMP-015), com a mesma foto. A NM-035 e a NM-044 só têm
  foto no segundo. Sem foto na loja (404 no código delas) nesse dia: NM-023,
  NM-188, DMP-011 e DMP-014, que vieram em 2026-12-24. A NM-187 tem foto lá
  (g8904075), mas fica com a imagem do folheto, que é oficial.
- **Não usadas**: as fotos da Narutoya (o termo do site proíbe reutilizar e
  pôr em base de dados sem autorização) e, nesta leva, as de vendedores do
  Mercari, do Yahoo e do PayPayフリマ. Ficaram como referência, com o endereço
  no CSV do relatório. As de vendedor passaram a valer depois, só em carta sem
  imagem nenhuma (seção abaixo). As da Narutoya continuam fora.

### As que faltavam no arcade (2026-12-24)

Das 1.550 cartas do arcade, 139 ainda não tinham imagem. Entraram **133**, com
a regra que já valia para o resto do Naruto: foto de anúncio só em carta sem
imagem nenhuma, o Suruga-ya primeiro, e Yahoo e Mercari como última opção.
Mission, Cross e os 疾風クリアカード2 ficam completos.

- **Suruga-ya: 81** (52 com 640 px, 29 com ~350). A página de venda
  (`/search`) só mostra o que está em estoque. A de compra da loja
  (`/kaitori/search_buy`) lista também o que está esgotado, com o mesmo código
  de produto, e foi ela que deu quase toda a Cross que faltava. A foto sai do
  CDN pelo código, como nas levas de cima. A leitura foi no Chrome do Fernando,
  uma página a cada 30–40 s, e parou quando a verificação de navegador voltou,
  sem insistir.
- **Vendedores: 52** (Mercari 40, Yahoo 12), onde a loja não tem foto. A
  procedência de cada uma está em `data/vintage/imagens-lojas.json` (lista
  `naruto-data-carddass`).
- **Conferência**: número, nome e raridade do anúncio contra o catálogo, e
  depois a carta na foto. A Cross traz o número na frente; a Formation, só no
  verso. Quando o anúncio não mostra o verso, o número é o do título.
  - **NFF-010 桃地再不斬 e NFF-012 山中いの** vieram de um anúncio sem número no
    título (`m13357104337`), que mostra a folha inteira, frente e verso: os
    versos dizem NFF-009, 010, 011 e 012. São as menores da leva (~310 px).
  - **A Ino da folha 1 não é a NFF-012**: a `m33375209993` mostra uma 山中いの
    (忍法・百花繚乱 5800) com o selo Ｗ ao lado das NFF-001 e 002. As cartas Ｗ das
    folhas são da Mission: as duas do `m13357104337` dizem NM-160 e NM-052 no
    verso.
  - **NFP-USJ3 はたけカカシ e NFP-USJ4 自来也** estão lacradas na foto, sem o
    verso à vista. O anúncio diz "USJ限定", e a lista oficial tem quatro cartas
    da USJ, uma por personagem. A NFP-USJ2 tem o código no verso.
  - **NFP-003**: dois anúncios com esse número no título são a NFPF-003 干柿鬼鮫
    com um "F" a menos. A certa é a do ナルト com o 自来也 (verso "NFP-003 /
    DMP-020").
  - **NM-188 うちはサスケ**: a foto da loja está lavada pelo reflexo do holo.
    Entrou a do Yahoo, em que o desenho aparece.
- **Receita**: a mesma das outras seções. As da loja vêm recortadas rente à
  carta. Nas de vendedor a perspectiva é corrigida pelos quatro cantos; na
  NX-111, 133 e 179, na NFC-003, 004 e 018, na NFF-010 e 012 e na NFP-USJ3 os
  cantos foram marcados à mão. Nada é ampliado: 20 saem abaixo de 640 px.
- **Seguem sem imagem 6**, sem nenhum anúncio com foto: NFF-005 日向ネジ,
  NFF-006 マイト・ガイ, NFF-014 ロック・リー, NFF-016 自来也, NFF-018 三代目火影 e
  NFP-USJ1 うずまきナルト. A busca pelo nome só traz as cartas dos capítulos.

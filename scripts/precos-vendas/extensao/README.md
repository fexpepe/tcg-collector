# Coletor de vendas (extensão do Chrome)

Coleta as vendas concluídas de cada carta no **130point** (eBay, EUA), no
**Yahoo Leilões** e no **Mercari** (Japão) e exporta os três `.txt` que a CLI
`scripts/precos-vendas.mjs` transforma em preço de referência
(`data/vintage/precos-vendas.json`). A régua do preço fica em
`scripts/lib/precos-vendas.mjs`; a extensão só busca e exporta.

Substitui o coletor de colar no console (`scripts/precos-vendas/coletor.js`,
última versão em `git show 3da7113c:scripts/precos-vendas/coletor.js`): mesma
busca, mesmo classificador, mesmo formato de exportação, mas roda sozinha do
começo ao fim.

## Instalar (uma vez)

1. Abra `chrome://extensions` e ligue o **Modo do desenvolvedor** (canto de cima).
2. **Carregar sem compactação** → escolha a pasta
   `scripts/precos-vendas/extensao/` do repositório.
3. Fixe o ícone "Sleevu · coletor de vendas" na barra (o quebra-cabeça).

Depois de mudar um arquivo da pasta, clique em **Atualizar** (seta circular) no
cartão da extensão em `chrome://extensions`.

## Uma coleta, passo a passo

1. **Gere a lista** de cartas a partir do catálogo:
   ```bash
   node scripts/precos-vendas/lista.mjs onepiece opcd- opcd-grand-box-dx opcd-grand-line-compilation-1 --nome hb-dx-glc > lista.json
   ```
2. **Popup → Escolher lista…** → `lista.json`. Escolher a mesma lista de novo
   continua a coleta de onde parou; uma lista diferente começa outra (as
   buscas de cada lista ficam separadas).
3. **Iniciar as três.** A extensão abre uma aba de cada loja
   (`130point.com/search`, `auctions.yahoo.co.jp/robots.txt`,
   `jp.mercari.com/robots.txt`) e começa. Pode fechar o popup e minimizar o
   Chrome: o computador não dorme enquanto alguma loja roda (a tela pode
   apagar) e as abas não congelam.
4. **Espere.** O **Mercari** busca carta por carta: 25–40 s entre cartas,
   +60 s a cada 10 (~6 h em 744 cartas). O **Yahoo** pesquisa só
   `ハイパーバトル` e passa todas as páginas de leilões encerrados (~77 páginas
   de 100, 25–40 s entre elas, **~45 min**, a lista inteira de uma vez); no
   fim, cada venda vai pras cartas pelo número no título. O **130point**
   pesquisa só `hyper battle`, em **fatias de data** (o filtro "Sold date" da
   própria página, 35–55 s entre fatias): a 1ª volta emenda ~70–100 fatias do
   agora até o limite do filtro (~320 dias, **~2 h**); as seguintes só
   buscam o que vendeu desde a última (1–3 fatias por dia parado). Cada
   fatia já entra nas cartas pelo número no título. O popup mostra o
   progresso de cada loja (no Yahoo, a página; no 130point, os dias
   cobertos); o número no ícone é quantas lojas estão rodando.
5. **Exportar:** confira o nome da pasta e clique **Baixar os três .txt**. Os
   arquivos vão para `Downloads/precos-vendas/<nome>-<AAAA-MM-DD>/`. Mova a
   pasta para `data/vintage/precos-vendas/` e rode o comando que o popup
   mostra, por exemplo:
   ```bash
   node scripts/precos-vendas.mjs data/vintage/precos-vendas/hb-dx-glc-2026-12-05 --prefixo opcd-
   ```
   Dá pra exportar no meio da coleta (sai o que já foi buscado; do Yahoo, só
   depois que a varredura termina).

## O que ela faz sozinha

- **Verificação do Cloudflare no 130point** (~1 a cada 30 buscas): a página
  recarrega, a extensão espera a página de busca voltar e continua da
  fatia (ou carta) seguinte. Ela **nunca** mexe na verificação. Se a
  verificação ficar presa por mais de 1 min (acontece com a janela do Chrome
  atrás de outra), a loja para em **desafio**: ponto vermelho, **!** no ícone
  e o popup pede pra trazer a janela pra frente com a aba visível (**Ver
  aba**). A vigia não recarrega a aba nesse estado (recarregar só traz a
  verificação de novo); a coleta volta sozinha quando a página de busca
  aparecer. Se a verificação pedir um clique, é com você.
- **Aviso de termos novos do 130point** ("We've updated our terms"): a
  extensão só percebe que ele está aberto, para em **desafio** e espera você
  responder na aba. Ela nunca clica nele.
- **Cache do 130point:** o servidor guarda a resposta por termo + "De" (sem
  o "Até") por 41 s a ~2,6 min (teste na aba real, 2026-12-08). Repetir o
  "De" com outro "Até" logo em seguida devolve a busca anterior inteira. Por
  isso um "De" não se repete em 5 min: a fatia comum sobe o "De" um dia
  (quando a fatia enche as 200 antes de chegar nele, isso não muda nada) e a
  sonda do limite espera. Os "De" usados vão junto com a cobertura e valem
  também depois de a página recarregar.
- **Resposta velha no 130point:** com o "De" mais velho que o limite do
  filtro, o 130point responde 200 com a resposta da busca anterior, calado
  (e o cache acima fazia o mesmo longe do limite: era a 3ª fatia da rodada
  real de 2026-12-08). Toda fatia é conferida: venda fora
  das datas pedidas, datas diferentes no pedido que a página mandou ou a
  mesma lista da fatia anterior = velha, e nada dela entra. Acima de 310
  dias, conta como bloqueio (pausa 10 min e tenta de novo). Abaixo, pode ser
  o limite: a extensão pausa 10 min, repete a mesma fatia e só com a 2ª
  velha seguida anota o dia; o dia exato sai de uma busca binária (3–4 "De"
  diferentes).
- **Bloqueio ou erro numa busca (ou numa página do Yahoo):** pausa 10 min e
  tenta de novo; na 3ª falha seguida a loja para (ponto vermelho no popup,
  **!** no ícone).
- **Yahoo recarregou no meio da varredura:** cada página fica guardada, e a
  varredura segue da seguinte. Parada há mais de 12 h, recomeça do zero (a
  lista do Yahoo já andou).
- **12 buscas vazias seguidas** (busca por carta): refaz uma carta que já
  veio cheia; se ela também vier vazia, para (bloqueio calado). No Yahoo, a
  1ª página vazia é que conta como bloqueio.
- **Aba fechada, que saiu do endereço ou que parou de dar sinal por 5 min:** a
  extensão reabre ou recarrega a aba da loja. Recarrega uma vez por sumiço:
  se a aba não der sinal depois da recarga, o ícone mostra **!** e ela
  espera, em vez de recarregar em laço.
- **Uma aba por loja.** Só a aba que a extensão abriu coleta; outras abas da
  mesma loja ficam quietas. Se o coletor antigo (colado no console) ainda
  estiver rodando numa loja, a extensão espera ele terminar.

## Perfis de set (outros jogos)

A extensão nasceu pro Hyper Battle (número C04/S75, termo `ハイパーバトル`).
Outro jogo vintage escreve o título de outro jeito, então ganha um **perfil**
em `perfis.js`: a busca de cada loja, o termo das varreduras (Yahoo e
fatias de data do 130point) e o classificador. O `lista.mjs` põe o perfil na lista (`"perfil": "dbc"`) e o
resto da extensão segue igual. Lista sem perfil é o Hyper Battle de sempre.

- **`dbc`** — Dragon Ball Carddass 本弾 (2026-12-08, começou no 第1弾):
  ```bash
  node scripts/precos-vendas/lista.mjs dbc dbc-h01- dbc-h01 > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/dbc-h01-2026-12-08 --prefixo dbc-h01-
  ```
  A busca leva o **ano** do set (`ドラゴンボール カードダス 1988`): é o ano
  impresso que separa o original das reedições (1990, 1995, 2008) e dos
  弾 que recomeçam a numeração (第17弾, 第26弾, 特別弾). Mercari busca por
  nome da carta + ano (o termo sem nome cobre só ~8 semanas); o Yahoo varre
  o termo com o ano; o 130point (eBay) usa o termo em inglês,
  `dragon ball carddass 1988`, por carta e nas fatias. Os testes estão em `tests/precos-vendas-perfil-dbc.test.mjs`.

- **`nrtcg`** — NARUTO カードゲーム da Bandai, 2002–2006 (jogo `naruto`, linha
  `nrtcg`; 2026-12-08, começou no 巻ノ壱):
  ```bash
  node scripts/precos-vendas/lista.mjs naruto nrt- nrt-s01 > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/nrt-s01-2026-12-08 --prefixo nrt-
  ```
  O número tem a categoria em kanji (`忍-1`, `術-4`, `作-22`) e é **global**:
  o 巻ノ弐 continua de onde o 巻ノ壱 parou. O número sozinho já diz o volume,
  então a busca não leva ano nem 巻. O Yahoo varre o jogo inteiro
  (`NARUTO カードゲーム`). O Mercari busca **nome + número**: só o número casa
  qualquer 忍 com qualquer 1. O ano entra no classificador: título com outro ano
  que não o do volume é reimpressão (a de 2003 tem o mesmo desenho; as de
  2003, 2004 e 2006 têm desenho novo), e promo escrita sem o "PR" (`プロモ`,
  `非売品`) sai. `劇場版`/`雪姫`/`極意`/`忍法帖`/`イラスト違い` (o redesenho
  das folhas de expansão) e `韓国版` saem mesmo sem ano no título. Número com
  zero na frente (`術-024`, `忍-014`) é do 疾風伝 Card Game de 2007, não deste
  jogo. A chave da lista é o id sem o `nrt-` (`S-001`, `saku-5`, `nin-3`): o
  id do catálogo não é o número. Os testes estão em
  `tests/precos-vendas-perfil-nrtcg.test.mjs`.

  A primeira coleta (08/12) saiu **só com o Japão**: o 130point abriu com o
  aviso de termos novo, que a coleta não clica, e o aviso voltou a cada
  recarga mesmo depois do "Agree and continue" do Fernando. O EUA fica para
  uma coleta com a extensão. O termo do eBay no perfil
  (`naruto card game bandai`) ainda não foi medido: confira antes como o
  título do eBay escreve o número.

  O 巻ノ弐 (`nrt-s02`, 09/12) foi pela mesma receita, com a lista do set:
  ```bash
  node scripts/precos-vendas/lista.mjs naruto nrt- nrt-s02 > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/nrt-s02-2026-12-09 --prefixo nrt-
  ```
  O ano do volume vem da lista (o do lançamento do set). O 巻ノ弐 saiu em
  fev/2003 e traz "BANDAI 2003" impresso, então 2003 vale e as tiragens de
  2004 e 2005 saem. Como a varredura do Yahoo é a do jogo inteiro, a de um
  volume serve pros outros: a do 巻ノ壱 já tinha todas as vendas do 巻ノ弐 no
  período. O Yahoo quase não vende avulsa comum do 巻ノ弐 (81 títulos com o
  número em 4.136 vendas, contra 909 do 巻ノ壱). O Mercari, por nome + número,
  é quem dá preço às comuns. `劣化` (verso gasto) sai como danificada, e
  `背景違い`/`絵違い` (outro desenho que o catálogo não tem) como reedição.

  **Reimpressão à venda (10/12, decisão do Fernando).** O título sem ano não
  diz se a carta é a tiragem do volume ou a reimpressão de mesmo desenho.
  Onde a reimpressão vende muito, o "sem ano" tem boa chance de ser ela: no
  忍-43 (uma de 2004 e três `復刻版` no Mercari), ele puxava o preço pra
  US$ 25 contra US$ 67 do que diz `初期`/`当時`. A regra:
  - venda de reimpressão = avulsa com **outro ano** no título, ou com
    `復刻`/`再販`/`再録`/`REPRINT` mesmo sem ano;
  - carta com **3 ou mais** em 365 dias, **somando as lojas** (2 no Yahoo e
    1 no Mercari são 3): o título sem ano só vale com `初期`, `当時`,
    `パック版`, `初版` ou com o ano do volume; o resto sai como `sem-marca`;
  - abaixo de 3, o "sem ano" continua valendo. Exigir a marca já com uma
    reimpressão à venda jogava fora 118 das 124 vendas do 忍-129.

  A conta é feita na exportação (`S.exportaLojas` no `nucleo.js`, que o
  popup chama com as lojas juntas; o perfil diz o que é reimpressão, o que é
  marca e o corte). Por isso as lojas de uma coleta saem sempre juntas: uma
  loja exportada sozinha não vê a reimpressão que vendeu na outra. No
  巻ノ弐 a regra pegou o 術-30 (8 reimpressões), o 忍-25 (5) e o 忍-43 (4):
  32,5 → 39, 8,1 → 11,8 e 25 → 67.

  **Jogo inteiro (10/12, `nrtcg-2026-12-10`).** Vol. 3–17, promo, produtos
  especiais (`nrt-sp-*`), torneio e Vol. 0 numa coleta só. O Vol. 1 e o Vol. 2 ficaram de fora do
  arquivo: o CLI apaga o preço da carta cuja linha vem sem venda suficiente.
  ```bash
  node scripts/precos-vendas/lista.mjs naruto nrt- nrt-s01 nrt-s02 nrt-s03 nrt-s04 nrt-s05 nrt-s06 nrt-s07 nrt-s08 nrt-s09 nrt-s10 nrt-sp-bs2 nrt-s11 nrt-s12 nrt-s13 nrt-s14 nrt-s15 nrt-s16 nrt-s17 nrt-tournament nrt-vol0 nrt-promo nrt-sp-coin1 nrt-sp-coin2 nrt-sp-yuki nrt-sp-spc2 nrt-sp-kfs nrt-sp-choco nrt-sp-higi nrt-sp-gokui nrt-sp-kfs2 nrt-sp-daizen nrt-atari --nome nrtcg > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/nrtcg-2026-12-10 --prefixo nrt-
  ```
  - **Mercari:** varre `NARUTO カードゲーム` em seis faixas de preço, em vez
    de buscar carta por carta. A busca só guarda cerca de 1 ano: toda faixa
    acabou em página vazia antes do teto de 100 páginas. Essa varredura achou
    as 20 vendas do Vol. 1/2 que a busca por carta tinha trazido.
  - **Promos têm número próprio** (`PR忍-1`, `PR忍-1-R`, `OP忍-2`, `CAN-1`,
    `COIN-8`). `PR忍-1` não é o `忍-1` do Vol. 1, e o `-R` só conta depois do
    PR/OP. Nelas, `プロモ`/`非売品` não tira a venda.
  - **`CAN-001`, com três dígitos, é a 3D da Data Carddass** (`nrt-dc-s16`),
    não a `CAN-1` deste jogo.
  - **Nome no catálogo ≠ nome no anúncio.** O nome da dupla vale por partes
    (`うずまきナルト＆サクラ` × `＆春野サクラ`), e `砂漠` é o mesmo que `砂瀑`.
  - **Ficam fora da lista:** os números com duas versões no mesmo volume, a
    carta e a `-alt` (abaixo), os `TR-20xx`, os `(PS)` e a `あたり`.
  - **Duas versões no mesmo número** (11/12/2026, `nrtcg-versoes-2026-12-11`):
    o 赤箔 × 青箔 do Vol. 16 (忍-369 a 忍-372 e 作-314) e os 2ºs desenhos dos
    Vols. 15 e 17 (作-286, 作-288, 作-299, 術-346 e 術-356). O título quase
    nunca diz qual é: a **foto** de cada anúncio foi vista e comparada com as
    duas cartas do catálogo. Anúncio com mais de uma carta na foto é lote e sai, mesmo
    que o título não diga (foram 4). A tabela é o `vendas.tsv` da pasta, com o
    id de cada anúncio; o `versoes.mjs` faz dela o `yahoo.txt` e o
    `mercari.txt`, e a CLI segue igual:
    ```bash
    node scripts/precos-vendas/versoes.mjs data/vintage/precos-vendas/nrtcg-versoes-2026-12-11
    node scripts/precos-vendas.mjs data/vintage/precos-vendas/nrtcg-versoes-2026-12-11 --prefixo nrt-
    ```
    - A cor do título pode enganar: um 忍-370 "赤SR" tem folha azul em todas
      as fotos. Vale a foto.
    - O preço antigo do 術-356 e do 作-286 era todo da `-alt`. A original de
      cada um fica sem preço até aparecer uma venda dela (a régua pedia 2 até
      25/12/2026); a `-alt` da 作-299 também.
    - **Os 20 pares dos Vols. 13 e 14** (11/12/2026,
      `nrtcg-s13-s14-versoes-2026-12-11`), todos 2º desenho, pela mesma
      receita: 157 vendas com o número, 92 avulsas. 13 das 40 cartas têm
      preço. 9 pares não tiveram nenhuma venda que a régua aceite e nem entram
      nas exportações (作-259, 術-262, 術-268, 術-269, 作-274, 作-279, 作-282,
      術-284 e 術-295).
    - **A foto pega a reimpressão que o título não conta**: um 術-255 e um
      術-259 sem ano no título têm a moldura dos volumes seguintes (o símbolo
      num círculo) e `BANDAI 2006` no rodapé. Saem como `ano-diferente`.
    - A busca no Mercari por nome e número perde anúncio com o nome errado
      (a única venda do 作-262 está como 養幻自在). Vale repetir só com
      `NARUTO <número>`.
    - O `lista.mjs` tira da coleta por número todo número com duas versões no
      mesmo volume, pelo catálogo: os 30 pares dos Vols. 13 a 17 e qualquer
      `-alt` nova.
  - **Reimpressão à venda** (a regra do 巻ノ弐, acima): nesta coleta ela
    pegou 忍-58, 忍-83, 忍-112, 忍-203, 作-114 e 忍-61.
  - **O 巻ノ壱 foi refeito com a regra** (10/12), das mesmas linhas cruas
    de 08/12 e na mesma pasta (`nrt-s01-2026-12-08`). Sem a regra, a
    exportação sai igual à anterior byte a byte. Com ela, mudam 作-1
    (8,4 → 9,3), 作-8 (9,7 → 11,15), 忍-1 (111 → 116) e 忍-2 (44,5 → 38).
    O 忍-3 chega ao corte (3) e não muda.

- **`nrtdc`** — データカードダス ナルティメットカードバトル da Bandai, 2005–2007
  (jogo `naruto`, linha `dc`; 2026-12-08, começou no 第3弾). O `lista.mjs`
  escolhe sozinho quando todos os sets pedidos são `nrt-dc-`:
  ```bash
  node scripts/precos-vendas/lista.mjs naruto nrt-dc- nrt-dc-s03 > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/nrt-dc-s03-2026-12-08 --prefixo nrt-dc-
  ```
  O código é `DN-066T`, e o T é a estreia. A carta que volta em outro 弾
  ganha o 弾 no sufixo (`DN-001T3`, `DN-066T4`) ou a folha de combo
  (`DN-012TC2`). Só que o título quase nunca escreve o sufixo: nas 300
  vendas medidas no Yahoo e no Mercari, nenhuma trazia "T3". O retorno tem o
  mesmo nome, raridade, técnica e poder da original, então o título não
  separa a tiragem.

  A regra, decidida em 08/12 (segunda rodada, e padrão de todo o Data
  Carddass daqui pra frente):
  - a carta vale em **qualquer tiragem** do mesmo número: "DN-0xxT" sem
    marca, `T3`, `T4`, `T5`, `4弾`, `第2弾`… Vale pra estreia e pro retorno
    (no catálogo, número com sufixo: `DN-001T3`, e o `DN-051T` do 第3弾);
  - a folha de combo (`TJ`, `TK`, `TC2`) e as marcas de versão (`背景違い`,
    `色違い`, `アナザーカラー`, `Ver違い`) saem, como sample, lote, promo,
    graduada, danificada e outra série (Mission, Formation, Cross).

  Na primeira rodada do mesmo dia o retorno só contava com o próprio sufixo
  ou com o 弾 do set no título, e os 24 retornos do 第3弾 ficavam sem preço.
  A regra é só do Data Carddass: o `nrtcg`, o `dbc` e o Hyper Battle seguem
  com o set separado.

  O set da lista é `cbN`, o 弾 tirado do nome japonês: o setId não acompanha o
  弾 depois das folhas de combo, porque `nrt-dc-s05` é o 第4弾. O Yahoo varre
  a série inteira (`ナルティメットカードバトル`). O Mercari busca **nome +
  código sem sufixo** (`… 白 DN-070`). Os testes estão em
  `tests/precos-vendas-perfil-nrtdc.test.mjs`. O preço é aplicado pelo
  `sync-naruto-datacarddass.mjs`, que roda também no build rápido.

- **`gcd`** — SDガンダム カードダス 本弾 da Bandai, 1988–1992 (jogo `gcd`, a
  linha World; 2026-12-09, começou no 第1弾):
  ```bash
  node scripts/precos-vendas/lista.mjs gcd gcd-wd01- gcd-wd01 > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/gcd-wd01-2026-12-09 --prefixo gcd-wd01-
  ```
  O número do 本弾 é único do 第1弾 ao 第13弾 (1–537), mas as outras linhas
  (外伝, 戦国伝, 聖伝, Gガンダム, ネオバトル) e outros produtos da época (SD戦国
  武将列伝, de 1988) recomeçam do 1. Por isso número de 1 a 41 só vale com o
  **nome** da carta ou o **第1弾** no título: o ano sozinho não basta. Título
  com outro ano sai, inclusive a tiragem de 1989 do próprio 第1弾 (mesmo
  desenho; decisão de 09/12, como o "BANDAI 2003" do `nrtcg`).

  Duas armadilhas do título: o **código do modelo** ("MSN-02 ジオング",
  "RX-93 νガンダム", "HP150") sai antes de ler o número, senão "MSN-02" vira a
  carta 2; e o número em círculo negativo ("❻"), que o NFKC não resolve. As
  cartas com o mesmo nome no set (νガンダム 1 e 2, ジオング 5 e 6) só contam
  com o número no título.

  A busca leva o ano: o Mercari busca **nome + ano**
  (`SDガンダム カードダス 1988 ジオング`), e o Yahoo varre
  `SDガンダム カードダス 1988`. A primeira coleta (09/12) varreu no Yahoo
  também `SDガンダム カードダス 本弾` e os nomes das Prism (`カードダス
  νガンダム`, `… ジオング`, `… サザビー`), que trazem mais avulsas que o termo
  com o ano. Saiu **só com o Japão**: o 130point abriu com o aviso de termos.
  Os testes estão em `tests/precos-vendas-perfil-gcd.test.mjs`. O preço é
  aplicado pelo `sync-gundam-carddass.mjs`, que roda também no build rápido.

- **`hxh`** — HUNTER×HUNTER カードダスハイパーバトル da Bandai, 1999–2001 (jogo
  `hxh`, as 6 partes, a Jump Festa e o Game Boy; 2026-12-09, tudo de uma vez):
  ```bash
  node scripts/precos-vendas/lista.mjs hxh hxh-hb- --todos-menos x --nome hxh-hb > lista.json
  node scripts/precos-vendas.mjs data/vintage/precos-vendas/hxh-hb-2026-12-09 --prefixo hxh-hb-
  ```
  O número é o do Hyper Battle do One Piece (mesma máquina): letra + dígitos,
  corrido entre as partes (C01–C189, S01–S41, N01–N24, E01–E10, H01) e as
  promos com hífen (C-J/S-J da Jump Festa, C-K/S-K do Game Boy). O número já
  diz a parte; o que separa do One Piece é o **HUNTER**/ハンター do título ou um
  personagem que só o HxH tem (キルア, クラピカ, ヒソカ…). Marca de outra
  カードダス do HxH no título (ミラクルバトル, マスターズ, ユニオンアリーナ) tira a
  venda, mesmo com número do Hyper Battle.

  As regras decididas na medição (09/12):
  - **Ano:** toda carta tem o © 1999 do anime em cima e o BANDAI da parte
    embaixo. Entra título sem ano, com o da parte ou com 1999; outro ano sai.
    O ano da Jump Festa ("ジャンプフェスタ2001", "JF2001") é o do evento e não
    conta.
  - **Película:** a N07, a N08 e a N17 têm uma película que, descolada,
    mostra a N07-2 (etc.). "-2" no título vai pra carta -2; o número sem "-2"
    só vale com 未剥がし/UNPEELED. Número sozinho, ou as duas peças juntas, sai
    como `pelicula-ambigua`.
  - **Game Boy:** o Yahoo vende as 6 promos de ハンターの系譜 sem número; o
    título com ゲームボーイ/系譜 e o personagem vale a carta, se o personagem
    tem uma só das 6 (hoje os 6 são diferentes). A fita e o brinde do jogo de
    Game Boy Advance não contam.

  A coleta é por **termo**, não por carta (a busca "キルア C11" no Mercari não
  trouxe nada que o termo não trazia): o Yahoo varre `ハイパーバトル ハンター`
  (~5 páginas em 180 dias) e `HUNTER×HUNTER カードダス` (~8), e o Mercari os
  dois termos até um ano, juntos pelo id. O `HUNTER×HUNTER カードダス` traz a
  Masters e a Miracle Battle junto, mas também a avulsa que não escreve
  ハイパーバトル ("HUNTER×HUNTER カードダス クロロ C146"). A primeira coleta saiu
  **só com o Japão**: o 130point abriu com o aviso de termos. Os testes estão
  em `tests/precos-vendas-perfil-hxh.test.mjs`. O preço é aplicado pelo
  `sync-hxh-hyper-battle.mjs`, que roda também no build rápido.

## Opções

- **Ao fim, refazer as cartas com 0 venda sem confirmação da loja:** depois da
  volta normal, busca de novo as cartas que deram 0 sem a loja confirmar (no
  130point, a confirmação é a chamada da busca ter voltado 200). Era o
  `SLV_REFAZ_ZEROS` do coletor antigo. No Yahoo e no 130point por fatias não
  há o que refazer: a varredura vê a loja inteira, então carta sem venda já
  é zero confirmado.
- **130point carta por carta:** a busca antiga, sem filtro de data. É a única
  que alcança vendas de antes de jan/2026 (vai até dez/2024): use numa lista
  nova, uma vez, se quiser o ano inteiro da régua. Ela só busca as cartas que
  a busca por carta ainda não viu (as que só a varredura viu entram) e
  **soma** ao que a carta já tem.

## O histórico não se perde

No 130point, a varredura e a busca por carta **somam** as vendas na mesma
carta (o id da venda do eBay tira a dobra); nenhuma troca o que já estava
guardado. Isso importa: o filtro de data só volta ~320 dias, e a régua usa
até 365. Na coleta de 2026-12-04, trocar a busca por carta pela varredura
mudaria a referência EUA de 9 das 571 cartas com venda (3 perderiam o
mercado). Somando, nada muda. "Recomeçar esta lista" apaga tudo, inclusive o
histórico da busca por carta: depois disso, só a busca por carta traz de
volta as vendas de mais de ~320 dias.

## Arquivos

| Arquivo | Onde roda | O quê |
|---|---|---|
| `nucleo.js` | popup, aba da loja, service worker, testes | classificador, exportação, lista e o laço (sem navegador) |
| `pagina.js` | aba da loja, mundo da página | as buscas das três lojas, a trava contra congelar, o relógio no Worker |
| `loja.js` | aba da loja, mundo isolado | o laço: lê e grava no `chrome.storage.local`, retoma depois de recarregar |
| `servico.js` | service worker | a aba de cada loja, computador acordado, vigia que reabre aba parada |
| `popup.*` | popup | lista, iniciar/pausar, progresso, exportar |

Os testes estão em `tests/precos-vendas-extensao.test.mjs`.

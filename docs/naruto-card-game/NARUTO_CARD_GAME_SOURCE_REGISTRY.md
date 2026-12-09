# Naruto Card Game (2002–2006) — registro de fontes

Níveis de confiança usados na auditoria (09/12/2026):

| nível | quer dizer |
|---|---|
| **Verificado oficial** | a Bandai (ou a TV Tokyo, licenciada) diz, numa página capturada |
| **Verificado físico** | a carta, o rodapé ou a embalagem aparecem em foto e dizem |
| **Corroborado** | duas fontes independentes, nenhuma oficial sozinha |
| **Provável** | uma fonte boa, ou dedução da faixa oficial, sem contradição |
| **Não verificado** | só uma fonte fraca, ou nenhuma |
| **Conflitante** | fontes boas que discordam (a decisão fica registrada) |

Nenhuma fonte foi raspada nesta auditoria: tudo veio dos snapshots que o
repositório já guarda e de páginas do Wayback lidas uma a uma.

## Fontes primárias

| fonte | snapshot | dá | nível |
|---|---|---|---|
| Lista de cartas da Bandai, `carddas.com/naruto/cardlist/` (Wayback, 2007) | `data/vintage/naruto-bandai-oficial.json` | número, nome e produto ("収録") de cada carta, uma página por produto (17 volumes, starters, folhas, moedas, promos) | Verificado oficial |
| Página de produtos da Bandai, `carddas.com/naruto/product/` (Wayback `20070103022221`) | lida na auditoria; os dados estão no comentário `PRODUTOS` do sync | nome, mês (com 上旬/中旬/下旬), preço e as faixas de cartas NOVAS de cada produto | Verificado oficial |
| TV Tokyo, `tv-tokyo.co.jp/anime/naruto2002/goods/card_NN.html` | `data/vintage/naruto-tvtokyo.json` | lista do booster por volume, com miniatura 80×114; no 巻ノ十三 marca `-a`/`-b` | Verificado oficial (licenciada) |
| Bandai Candy, `bandai.co.jp/candy/products/2006/33312.html` | foto do produto lida na auditoria | as 32 cartas da カードゲームチョコ | Verificado oficial (a lista); a arte de cada uma, só pela foto |

## Fontes secundárias

| fonte | snapshot | dá | nível |
|---|---|---|---|
| tcg-db (`tcg-db.nikita.jp/explist/nrt/`) | `naruto-carddass.json` | scans 340×500; códigos `_2`, `_3` pras reimpressões | Corroborado (o scan é físico; o produto de cada código não é dito) |
| hinokunian (`hinokunian.konohashigure.com`) | `naruto-raridade.json` | raridade por número (N/R/SR/UR/Memorial), por produto | Provável (blog de colecionador, bate com as fotos) |
| cardcheckbox.com | (dias de lançamento) | dia exato dos vols. 4, 5, 7, 8, 9, 10, 13, 15, 16 e 17 | Provável (uma fonte; o mês bate com a Bandai) |
| Suruga-ya, Mercari, Yahoo | `data/vintage/imagens-lojas.json` | fotos de anúncio pra carta sem imagem | Verificado físico (o ano do rodapé diz a impressão) |

## Decisões por fonte nesta auditoria

| item | fontes | nível | decisão |
|---|---|---|---|
| Produtos especiais e as faixas novas | página de produtos + lista de cartas da Bandai | Verificado oficial | um set por produto (`nrt-sp-*`) |
| 作-66 no 秘技伝授スターター | página de produtos (作-61～66) × lista de cartas (a página `st_higi` tem 17, sem o 作-66; ele só aparece em `bst_nin2`) | Conflitante | fica no starter, pela faixa da página de produtos; registrado nas lacunas |
| 忍-230～233 | lista de cartas (só `bst_nin2`, `ex_nin2`, `st_daizen`) + página de produtos ("忍-230～233" novas do 弐) + TV Tokyo (não estão no vol. 10) | Verificado oficial | saem do vol. 10, vão pro 忍兵法札絵巻 弐 |
| Datas dos vols. 2, 3, 6, 11, 12, 14 | Bandai dá só o mês; o dia 01/25 não tem fonte | Verificado oficial (mês) | `AAAA-MM`; o "13/04" do vol. 11 não tem fonte |
| Segundas artes do 巻ノ十三 | TV Tokyo `card_13.html` (`-a`/`-b`, miniaturas diferentes) | Verificado oficial | 11 cartas `-alt` com `mesmoSet` |
| 作-255-b | TV Tokyo rotula a miniatura `s255b.jpg` como チャクラの具現化 (o 作-256), mas o desenho é o 終末の谷 | Conflitante (erro de rótulo) | vale o desenho: é a segunda arte do 作-255 |
| 忍-302 | TV Tokyo usa `n297.jpg` também no 忍-302; existe `n302.jpg` | Verificado oficial | imagem `n302.jpg` |
| 作-22 da チョコ | foto da Bandai Candy + nenhum produto de carddas depois de 2003 tem o 作-22 | Corroborado | o desenho novo é carta `-alt` no set da チョコ |
| As outras 31 da チョコ | mesma foto: reimpressões com o desenho de estreia | Corroborado | não viram carta (mesmo desenho = mesma carta) |
| 拡張ファイリングシート2 | Bandai: 2006年1月下旬 × curadoria anterior: 2006.3.17 | Conflitante | vale a Bandai |
| V-Jump 2005 全員サービス (PR忍-15, PR作-18, PR依-1, PR騎士-1) | lista de cartas da Bandai ("月刊Vジャンプ2005 / 全員サービス") | Verificado oficial (a origem); a "folha especial" não aparece em fonte nenhuma | ficam em Promotion Cards; o produto "V-Jump Special Filing Sheet" é Não verificado |
| あたり-1 | foto da carta + campanha 究極任務スタート！ do Data Carddass Mission; o CAN-001 tem o mesmo desenho | Verificado físico | é do Data Carddass, mas fica no Card Game, no set "Atari" Winner Cards (decisão do Fernando, 09/12/2026) |
| あたり-2 | só o texto da carta ("キャンペーン特製カード交換") | Provável | sem mudança |
| PR忍-1-R e as -R de 2003 | lista oficial da Bandai de 02/02/2003 (não a do snapshot) | Verificado oficial | ficam; a auditoria aceita fora da lista do snapshot |
| 作-267, 作-321 Memorial | "MEMORIAL" impresso no lugar da raridade | Verificado físico | sem mudança |

## Direitos e limites

- Imagens: as da TV Tokyo e do tcg-db passam pelo proxy (`wsrv.nl`), não são
  copiadas; as de loja ficam em `assets/cards/naruto/` com procedência em
  `imagens-lojas.json`. Nada novo foi baixado nesta auditoria além das
  miniaturas da TV Tokyo, lidas pra comparar os desenhos.
- Tiragem: nenhuma fonte dá; nada foi estimado.

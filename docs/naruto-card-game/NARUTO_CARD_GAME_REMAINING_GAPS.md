# Naruto Card Game (2002–2006) — lacunas que ficaram

O que a auditoria de 09/12/2026 não fechou, por quê, e o que destrava cada
uma. Nada aqui foi inventado no catálogo pra "fechar" a lacuna.

## Precisam de decisão do Fernando

| lacuna | estado | o que decidir |
|---|---|---|
| **あたり-1 é do Data Carddass Mission** | Verificado físico (campanha 究極任務スタート！, mesmo desenho do CAN-001) | Mover pro Data Carddass muda setId e linha nas duas syncs (o id fica). Mover só a あたり-1? As duas? A あたり-2 é só Provável |
| **作-66 no 秘技伝授スターター** | Conflitante: a página de produtos dá 作-61～66; a página `st_higi` da lista de cartas tem 17, sem o 作-66, que só aparece no 忍兵法札絵巻 弐 | Ficou no starter. Se uma foto do starter mostrar o 作-66, fecha |
| **忍-58 砂漠 × 砂瀑** (do Vol. 3) | Em aberto desde a #466 | Qual grafia vale |
| **Produto de cada carta na página** | O catálogo é por carta: o 忍-19 que veio no 極意忍法帳 é a carta -alt; o 忍-61 reimpresso na folha do 忍兵法札絵巻 弐 é a mesma carta do starter | Mostrar "também saiu em" na página da carta pede um campo novo (lista de produtos por número) |

## Sem fonte (não dá pra fechar agora)

| lacuna | detalhe | o que fecharia |
|---|---|---|
| Imagens dos vols. 15, 16 e 17 | 39, 38 e 52 sem imagem | O mesmo caminho do 巻ノ十四: fotos do Mercari/loja de scans (`assets/cards/naruto/README.md`) |
| Imagens dos produtos | daizen 18/18, spc2 5/5, kfs 8/10, yuki 10/21, gokui 6/16, higi 5/18, kfs2 4/13, coin1 2/8, coin2 1/8, bs2 1/12 sem imagem | Foto do produto ou da carta |
| 忍-353, 忍-320 | sem imagem em fonte nenhuma | idem |
| PR作-11, PR作-12, PR作-24 | sem imagem; 23 das 34 do set de torneio | idem |
| 騎-8 ハイド (vol. 13) | sem imagem | idem |
| Raridade dos vols. 16 e 17 | o hinokunian para no 15; 123 cartas sem raridade | Outra lista de raridade por número |
| Raridade/acabamento do 作-233 e 忍-353 | UR, "Normal"; nenhuma fonte diz foil | Foto da carta mostrando o acabamento (o pedido proíbe deduzir foil da UR) |
| V-Jump Special Filing Sheet | As quatro do "月刊Vジャンプ2005 / 全員サービス" (PR忍-15, PR作-18, PR依-1, PR騎士-1) estão em Promotion Cards; nenhuma fonte fala de "folha especial" | A página da revista ou foto do envelope |
| Best Select I (忍兵法札絵巻, 2004) | Só reimpressão com o mesmo desenho: não tem carta própria, então não tem set | Se aparecer desenho novo nele, entra como `-alt` com `set` |
| Chocolate (チョコ, 2006) | Só o 作-22 tem desenho novo; as outras 31 são reimpressão (o código ambíguo delas segue sem modelo) | Mês de lançamento e a lista de códigos |
| Dia de lançamento dos vols. 2, 3, 6, 11, 12, 14 | A Bandai dá só o mês; o "13/04" do vol. 11 não tem fonte | Página de lançamento com o dia |
| Composição dos starters | Quais reimpressões vêm em cada caixa | Lista de conteúdo da caixa |

## Limites de código (fora do escopo, mexem em outros jogos)

| lacuna | por quê |
|---|---|
| Busca do servidor (D1) por `忍343` sem separador | O tokenizador (`functions/api/_search-sql.js`) separa letra de número; mudar a régua muda a busca de todos os jogos (memória d1-search-api: palavra nova = régua nova, medir offline) |
| "Outras impressões" de outro set na página da carta | A página da carta recebe só as cartas do próprio set na borda; o mesmo número em outro set (o 忍-61 do starter e da folha do 忍兵法札絵巻 弐) pede outro índice |
| O sync reordena os blocos do `cards.js` | Pré-existente; o arquivo commitado mantém a ordem da main |

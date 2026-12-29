// Guias do produto publicados com o código. Mesma estrutura de leitura
// dos posts do editor. A página de listagem recebe só resumos.
const capas = {
  "alternativas-ao-collectr": ["hub", "Painel de coleção do Sleevu", "Sleevu collection dashboard"],
  "maiores-catalogos-tcg": ["sets", "Listas de coleções do Sleevu", "Sleevu set directory"],
  "organizar-colecao-pokemon": ["binder-view", "Fichário digital no Sleevu", "Digital binder in Sleevu"],
  "consultar-preco-cartas": ["portfolio", "Portfólio de cartas no Sleevu", "Sleevu card portfolio"],
  "catalogos-cartas-japonesas": ["search-cards", "Busca de cartas do Sleevu", "Sleevu card search"]
};

function guia(slug, pt, en) {
  const [image, altPt, altEn] = capas[slug];
  const texto = ([title, excerpt, body]) => ({
    title, excerpt, body_md: body.trim(),
    reading_min: Math.max(1, Math.round(body.trim().split(/\s+/).length / 220))
  });
  const { body_md, ...summary } = { ...texto(en), cover_alt: altEn };
  return {
    slug, lang: "pt", category: "guias", author_name: "Sleevu", local: true,
    published_at: "2026-12-29T03:00:00Z", updated_at: "2026-12-29T03:00:00Z",
    cover_url: `https://sleevu.app/assets/news/${image}.webp`, cover_alt: altPt,
    ...texto(pt), traducoes: { en: { ...summary, body_md } }, versoes: { en: summary }
  };
}

export const guias = [
  guia("alternativas-ao-collectr", [
    "Alternativas ao Collectr para organizar cartas de vários TCGs",
    "Compare sete opções para conferir edições, completar fichários, pesquisar preços e levar sua coleção para outro aplicativo.",
    `Uma boa forma de escolher um aplicativo é buscar a carta mais difícil do seu fichário. Se ele encontrar seu Charizard em inglês, experimente também uma carta da Copag e uma japonesa com código impresso. Confira qual edição ele salvou.

Este guia é do Sleevu, um dos serviços avaliados. Usamos as funções descritas nas páginas oficiais. O roteiro ao final permite testar o reconhecimento com as mesmas cartas em cada aplicativo.

## Para reunir vários jogos

- **[Sleevu](/games)** permite organizar Pokémon, Magic, One Piece e séries antigas de Naruto e Gundam, registrar condição e exportar em CSV ou JSON gratuitamente. Algumas séries vintage têm lista e imagens, mas ficam sem cotação. Consulte a [cobertura por jogo](/pt-br/catalogo-tcg).
- **[Collectr](https://getcollectr.com/)** reúne cartas avulsas, graduadas e caixas lacradas em um portfólio com várias moedas. A [ficha do aplicativo](https://apps.apple.com/us/app/collectr-tcg-collector-app/id1603892248) inclui exportação e leitura ilimitada entre os recursos pagos. Confira [como migrar para o Sleevu](/comparar) antes de decidir.
- **[Shiny](https://apps.apple.com/us/app/shiny-tcg-card-scanner/id6593663349)** combina scanner, pastas e alertas de preço. Se você usa o scanner em lote, teste duas cartas com a mesma ilustração em idiomas diferentes e confira se a edição foi preservada.

## Para completar Pokémon

O **[Dex](https://dextcg.com/)** combina scanner e progresso por Pokémon. O **[TCG Collector](https://www.tcgcollector.com/)** organiza a coleção por expansão e variante. O **[Pokéllector](https://www.pokellector.com/)** facilita percorrer listas de expansões visualmente. Para escolher, procure a mesma carta comum e sua reverse holo e veja se consegue marcar só a que possui. Veja [como definir seu checklist](/blog/organizar-colecao-pokemon).

## Para conferir um preço

O **[PriceCharting](https://www.pricecharting.com/page/methodology)** explica como usa vendas para estimar preços. Escolha a graduação certa antes de comparar. Se a compra for no Brasil, compare também a edição e o frete de uma oferta nacional. Um valor convertido em reais pode vir de outro mercado.

## Um teste que você pode repetir

Baixe a [ficha CSV com cartas do catálogo](/catalog-sample.csv). A cada atualização, ela seleciona a primeira carta numerada com link de cada uma das primeiras coleções ordenadas por endereço, até cinco de Pokémon em português, cinco de Magic, cinco de One Piece, três de Naruto e duas de Gundam. A amostra é intencional e pequena.

1. Guarde o arquivo original com a data. Abra uma cópia por aplicativo e trate a coluna de número como texto para preservar os zeros.
2. Anote a versão do app e o plano. Marque cada busca como edição exata, outra edição, ausente, fora do escopo ou não testada.
3. Confira a origem do preço. Exporte uma vez e veja se quantidade, idioma e condição sobreviveram à transferência.

Compare os acertos apenas nos jogos que os dois serviços cobrem. Se a sua prioridade é um jogo ausente, essa ausência já ajuda a decidir.`
  ], [
    "Collectr alternatives for multi-game card collections",
    "Compare seven tools for tracking variants, building sets, checking prices and taking your collection to another app.",
    `Start with the hardest card in your binder. Once a scanner finds an English Charizard, try a Brazilian printing and a Japanese card with a printed code. Check the edition it actually saves.

Sleevu publishes this guide and is one of the services covered. We used the features described on each product’s official pages. The worksheet below lets you run the same recognition test on each service.

## For several games in one place

- **[Sleevu](/games)** tracks Pokémon, Magic, One Piece and vintage Naruto and Gundam cards. You can record condition and export CSV or JSON for free. Some vintage sets have checklists and images but no quotes. Check [coverage by game](/catalog-stats).
- **[Collectr](https://getcollectr.com/)** tracks singles, graded cards and sealed boxes in a portfolio with multiple currencies. Its [app listing](https://apps.apple.com/us/app/collectr-tcg-collector-app/id1603892248) lists export and unlimited scans as paid features. Read the [Sleevu migration guide](/comparar) before switching.
- **[Shiny](https://apps.apple.com/us/app/shiny-tcg-card-scanner/id6593663349)** combines a scanner, folders and price alerts. For batch entry, scan two cards with the same artwork in different languages and check the saved edition.

## For Pokémon sets

**[Dex](https://dextcg.com/)** combines scanning with progress by Pokémon. **[TCG Collector](https://www.tcgcollector.com/)** tracks sets and variants. **[Pokéllector](https://www.pokellector.com/)** provides visual expansion lists. Try a regular card and its reverse holo version. Check whether you can mark just the version you own. See [how to define a checklist](/blog/en/organizar-colecao-pokemon).

## For checking a price

**[PriceCharting](https://www.pricecharting.com/page/methodology)** explains how it uses sales to estimate prices. Match the grade first. When buying abroad, compare local listings for the same edition with shipping included. A currency conversion may reflect a different market.

## A repeatable comparison

Download the [sample card worksheet](/catalog-sample.csv). Each build selects the first numbered card with a link per set, ordered by set URL, up to five Portuguese Pokémon cards, five Magic cards, five One Piece cards, three Naruto cards and two Gundam cards. This is a small, deliberately selected sample.

1. Keep the dated original and make one copy per app. Import the number column as text to preserve leading zeroes.
2. Note the app version and plan. Mark each lookup as exact edition, other edition, missing, outside scope or untested.
3. Check the price source. Export once and see whether quantity, language and condition survived the transfer.

Compare accuracy within shared games. A missing game may already decide which tool works for your collection.`
  ]),

  guia("maiores-catalogos-tcg", [
    "Como comparar os maiores catálogos de cartas TCG",
    "Entenda o que os totais de cartas, versões, idiomas e produtos dizem sobre a cobertura de um catálogo.",
    `Um catálogo com duas versões de cada carta pode mostrar o dobro de registros de outro que agrupa idiomas, mesmo quando ambos cobrem os mesmos números. Para comparar acervos, comece pela unidade de contagem.

## Uma carta, dois idiomas e três cópias

Imagine duas cópias em português e uma em inglês do mesmo número da mesma coleção. São três cartas físicas, duas edições por idioma e uma posição no checklist, se a coleção e o número compartilharem o mesmo identificador. Uma embalagem lacrada pode ser um quarto item de inventário em um serviço que também acompanha produtos.

## Onde comparar

- No [catálogo do Sleevu](/pt-br/catalogo-tcg), confira as colunas Checklist e Registros. A primeira agrupa números dentro da coleção. A segunda conserva as entradas individuais.
- No [Collectr](https://getcollectr.com/), confira se o indicador inclui caixas e cartas graduadas quando a comparação for apenas de cartas avulsas.
- Para [Pokémon](/games/pokemon), selecione uma expansão e compare a lista visual do [Pokéllector](https://www.pokellector.com/) com os números impressos. Confira também as cartas secretas, cuja numeração pode ultrapassar o total da coleção.

## Como medir a cobertura que importa

Escolha uma coleção recente, uma edição regional e uma fora de circulação. Para cada uma, divida os números encontrados pelo total que você procura. Se encontrar 98 dos 100 números, a cobertura da sua lista é 98%. Registre as variantes em uma coluna à parte. Esse cálculo evita que uma plataforma pareça cobrir mais números apenas porque separa idiomas.

O Sleevu publica [a tabela em CSV](/catalog-stats.csv) com a data da coleta. A contagem cobre apenas nosso acervo. Para escolher um aplicativo, veja [as funções de sete serviços](/blog/alternativas-ao-collectr).`
  ], [
    "How to compare the largest TCG card catalogs",
    "Compare card counts, printings, languages and products using the same unit across collection tools.",
    `A catalog that lists two languages separately can report twice the records of one that groups them, even when both cover the same card numbers. Start by choosing what you want to count.

## One card, two languages and three copies

Imagine two Portuguese copies and one English copy of the same number in the same set. You own three physical cards, two language editions and one checklist slot when the set ID and number match. A sealed box might become a fourth inventory item in a service that tracks products.

## Where to compare

- In [Sleevu’s coverage table](/catalog-stats), compare Checklist with Records. One groups numbers within each set. The other keeps individual entries.
- On [Collectr](https://getcollectr.com/), check whether a product total includes sealed boxes and graded cards when you want singles only.
- For [Pokémon](/games/pokemon), choose one expansion and compare [Pokéllector’s](https://www.pokellector.com/) visual list with printed numbers. Include secret cards whose numbers can exceed the printed set size.

## Measure coverage for your collection

Pick a recent set, a regional edition and a discontinued line. Divide the number of matching entries by the number you need. Finding 98 of 100 numbers means 98% coverage for that list. Track variants separately so that splitting languages cannot inflate your result.

Download the [dated CSV](/catalog-stats.csv). Its totals cover Sleevu only. For app features see the [comparison of seven services](/blog/en/alternativas-ao-collectr).`
  ]),

  guia("organizar-colecao-pokemon", [
    "Como organizar uma coleção Pokémon por número e variante",
    "Monte o checklist antes de preencher o fichário e mantenha repetidas, idiomas e cartas especiais separados.",
    `Antes de comprar folhas, decida o que ocupa um espaço. Para completar os números de uma expansão, cada número recebe um lugar. Para um master set, anote também quais acabamentos, promos e idiomas você pretende incluir.

## Comece pelo código e pelo número

Abra a [lista de expansões Pokémon](/games/pokemon). Um exemplo é [Charizard 4/102 do Base Set](/games/pokemon/base-set/charizard-4-102). Confira símbolo da coleção, idioma, número e acabamento antes de marcar a carta. Uma reimpressão com arte parecida pode pertencer a outra lista.

## Planeje as folhas

Numa folha de nove bolsos, 102 posições ocupam 12 faces. As primeiras 11 recebem 99 cartas e sobram três para a última. Uma organização que reserva a reverse logo depois da comum precisa de mais espaço. Confira quais variantes existem antes de duplicar todas as posições.

## Registre a segunda cópia

Se tiver duas cópias do mesmo acabamento, registre a quantidade e o estado de cada uma. Se uma for para troca, separe-a fisicamente para preservar a ordem do fichário. No Sleevu, use o progresso da coleção para conferir o que falta e a [lista de desejos](/wishlist) para anotar sua próxima compra.

Guarde uma cópia JSON em [Exportar/Importar](/backup). Para comparar uma oferta, veja [como consultar preços em reais](/blog/consultar-preco-cartas).`
  ], [
    "How to organize Pokémon cards by number and variant",
    "Plan binder slots before sorting duplicates, language editions and special printings.",
    `Decide what gets a binder slot before buying pages. A numbered set uses one slot per number. For a master set, first list the finishes, promos and languages you want to include.

## Start with the set and number

Open the [Pokémon set directory](/games/pokemon). Look at [Base Set Charizard 4/102](/games/pokemon/base-set/charizard-4-102). Check the set symbol, language, number and finish before marking it owned. A reprint with familiar art may belong on another checklist.

## Plan the pages

With nine pockets per side, 102 slots need 12 sides. The first 11 hold 99 cards and the last holds three. If you reserve a reverse holo slot after each regular card, check which variants exist before doubling the layout.

## Record your second copy

Record quantities and conditions for duplicate copies of the same finish. Set trade copies aside to preserve binder order. Use set progress in Sleevu to check missing numbers and the [wishlist](/wishlist) to plan your next purchase.

Keep a JSON backup in [Export/Import](/backup). Before buying, check [how to compare card prices](/blog/en/consultar-preco-cartas).`
  ]),

  guia("consultar-preco-cartas", [
    "Como consultar o preço de uma carta Pokémon em reais",
    "Confira edição, condição e fonte do preço para distinguir uma cotação brasileira de uma conversão de dólar ou euro.",
    `Procure pelo nome e número no [Explorar](/explore). No caso de [Charizard 4/102](/games/pokemon/base-set/charizard-4-102), confira também se a carta é da primeira edição. Compare o mesmo idioma, acabamento e estado. Uma carta graduada precisa de referência da mesma empresa e nota.

## O que significa o valor em reais

Quando há uma referência brasileira do [MYP Cards](https://mypcards.com/), o Sleevu dá preferência a ela em reais. Onde falta essa informação, pode usar um preço do [TCGplayer](https://www.tcgplayer.com/) ou [Cardmarket](https://www.cardmarket.com/) convertido pelo câmbio. A [tabela de cobertura](/pt-br/catalogo-tcg) mostra quantos registros de cada jogo têm preço brasileiro direto.

## Um exemplo de comparação

Suponha um preço internacional de US$ 10 e um câmbio de R$ 5 por dólar. Os R$ 50 da conversão ainda não incluem frete. Se o envio custar R$ 25 e uma cópia equivalente estiver disponível por R$ 65 com retirada local, a oferta local custa R$ 10 a menos, antes de outros encargos. Os valores são ilustrativos.

## E se a carta estiver sem preço?

Guarde o código e confira vendas da mesma versão. Anote data, condição e moeda. Uma oferta em aberto pode ficar meses sem comprador. Se não encontrar referência comparável, mantenha o preço em aberto e registre separadamente o que pagou.`
  ], [
    "How to check a Pokémon card price in Brazilian reais",
    "Match printings, condition and price sources before comparing a Brazilian listing with a converted international quote.",
    `Search [Explore](/explore) by name and number. For [Charizard 4/102](/games/pokemon/base-set/charizard-4-102), also check whether it is a first edition. Match the language, finish and condition. For a graded card, compare the same grading company and grade.

## What BRL means

When [MYP Cards](https://mypcards.com/) provides a Brazilian reference, Sleevu gives it priority in BRL. Otherwise the value may be converted from [TCGplayer](https://www.tcgplayer.com/) or [Cardmarket](https://www.cardmarket.com/). The [coverage table](/catalog-stats) shows how many records per game have direct BRL references.

## Worked example

Suppose a card costs US$10 and the exchange rate is R$5 per dollar. The R$50 conversion excludes shipping. With R$25 shipping the total reaches R$75. An equivalent copy for R$65 with local pickup costs R$10 less before other charges. These figures are illustrative.

## When there is no quote

Keep the code and check sales for the same edition. Record date, condition and currency. A listing can remain unsold for months. If you cannot find a comparable sale, leave the quote blank and record your purchase price separately.`
  ]),

  guia("catalogos-cartas-japonesas", [
    "Como identificar cartas japonesas antigas de Naruto e Gundam",
    "Use a série, a data e o código para separar Carddass, cartas de arcade e jogos de mesa antes de procurar uma cotação.",
    `Fotografe a frente e o verso da carta. Anote o código completo com prefixos, a editora, a marca da série e o ano impresso. A data dos direitos da obra é uma pista. Ela pode ser anterior à impressão da carta.

## Naruto de mesa ou de arcade?

Comece pelo [Naruto Card Game de 2002](/games/naruto-card-game-2002) para o jogo japonês da Bandai. Se aparecer a marca Data Carddass ou uma referência à máquina de arcade, consulte [Naruto Data Carddass](/games/naruto-data-carddass). Para uma carta americana, confira também o [Naruto CCG](/games/naruto-ccg).

Compare o [Naruto Uzumaki COIN-1](/games/naruto-card-game-2002/coin-plus-vol-1/naruto-uzumaki-coin-1-jp) com o [Naruto Uzumaki DNP-001](/games/naruto-data-carddass/narutimate-card-battle-promotional-cards/naruto-uzumaki-dnp-001-jp). Ambos têm o mesmo personagem e o número 1. O prefixo COIN leva a Coin Plus Vol. 1, do jogo de mesa de 2002 a 2006. DNP leva às promocionais de Narutimate Card Battle, da linha de arcade de 2005 a 2010. Como as duas linhas coexistiram, o ano sozinho pode deixar dúvida.

Compare o número com os vizinhos na mesma expansão. Se os códigos parecem seguir outra sequência, verifique promos e reimpressões antes de registrar a carta.

## Gundam e Dragon Ball

Em [Gundam Carddass](/games/gundam-carddass), procure primeiro a série e depois a parte numerada. Faça o mesmo em [Dragon Ball Carddass](/games/dragon-ball-carddass). Um número baixo repetido em duas séries precisa da marca e da arte para desempatar.

## Monte uma referência compartilhável

Copie o link da página da carta e guarde uma foto própria ao lado. Registre o acabamento separadamente. Se o catálogo ainda não tiver preço, esse par de informações ajuda outro colecionador a reconhecer a versão. Veja as demais [linhas vintage](/vintage).`
  ], [
    "How to identify vintage Japanese Naruto and Gundam cards",
    "Use series marks, dates and codes to tell Carddass, arcade cards and tabletop games apart before looking up prices.",
    `Photograph both sides. Write down the full number with its prefix, publisher, series logo and printed year. The copyright date is a clue and can predate the actual printing.

## Naruto tabletop or arcade?

Start with the [2002 Naruto Card Game](/games/naruto-card-game-2002) for Bandai’s Japanese tabletop game. If you see Data Carddass branding or an arcade reference, check [Naruto Data Carddass](/games/naruto-data-carddass). For an American card, also check the [Naruto CCG](/games/naruto-ccg).

Compare [Naruto Uzumaki COIN-1](/games/naruto-card-game-2002/coin-plus-vol-1/naruto-uzumaki-coin-1-jp) and [Naruto Uzumaki DNP-001](/games/naruto-data-carddass/narutimate-card-battle-promotional-cards/naruto-uzumaki-dnp-001-jp). Both show the same character and the number 1. COIN leads to Coin Plus Vol. 1 in the 2002–2006 tabletop series. DNP leads to Narutimate Card Battle promos in the 2005–2010 arcade series. The dates overlap, so the year alone may leave you with two possibilities.

Compare the card number with its neighbors in the same expansion. If the sequence looks different, check promotional cards and reprints before logging it.

## Gundam and Dragon Ball

In [Gundam Carddass](/games/gundam-carddass), look for the series first and then the numbered part. Apply the same method to [Dragon Ball Carddass](/games/dragon-ball-carddass). When a low number appears in two series, use the logo and illustration to resolve the match.

## Share a reference

Copy the card page link and keep a photo of your copy alongside it. Record the finish separately. If a price is unavailable, this information gives other collectors a way to verify the printing. Browse more [vintage lines](/vintage).`
  ])
];

export const resumos = guias.map(({ body_md, traducoes, ...summary }) => summary);
export function comGuias(posts) {
  const slugs = new Set(resumos.map(g => g.slug));
  return [...resumos, ...posts.filter(p => !slugs.has(p.slug))]
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
}

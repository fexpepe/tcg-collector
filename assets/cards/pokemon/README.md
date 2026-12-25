# Imagens curadas de cartas: Pokémon

Um arquivo `<id-da-carta>.webp` nesta pasta dá imagem à carta que **nenhuma
fonte tem** (`scripts/merge-catalogs.mjs`, régua em
`scripts/lib/imagem-curada-pokemon.mjs`).

É diferente dos outros jogos, em que o arquivo curado substitui a imagem da
fonte. Aqui ele só preenche o vazio: no dia em que a TCGdex ou a Bulbapedia
publicarem o scan, a carta passa a usar o de lá sozinha, no build completo
seguinte. Na frente do TCGplayer a curada passa, porque nos sets desta pasta a
foto de lá tem marca d'água sobre a arte.

- O `<id>` é o do catálogo, com o idioma (`PMCG1-001-ja`, `neo4-107-ja`).
- **Trocar a imagem de uma carta não é sobrescrever.** `/assets/*` sai com um ano
  de `immutable`; a nova entra como `<id>-v2.webp` e a anterior sai do
  repositório (a mesma regra do Naruto).
- A procedência de cada foto (produto, foto, título) fica em
  `data/vintage/imagens-lojas.json`, lista `pokemon-ja-1996-2001`.

## Sets japoneses de 1996 a 2001 (25/12/2026)

474 cartas do Base (PMCG1), Fossil (PMCG3), Rocket (PMCG4), Neo 1, Neo 2 e
Neo 4 com **foto de anúncio do Suruga-ya**. O Fernando liberou o uso em
25/12/2026, depois de ver uma amostra de 31. São fotos da loja, sem licença, como
as do Naruto Card Game e do Data Carddass.

- **Busca**: a busca de compra da loja pelo nome do set, que lista também o que
  está esgotado; 33 páginas, uma a cada 35 a 40 s, sem nenhuma verificação de
  navegador. Só as fotos dos produtos lidos nessas páginas foram baixadas.
- **Casamento**: número da Pokédex dentro do set, mais o símbolo de raridade; nas
  que repetem o Pokémon, a letra (Unown), o prefixo (わるい, やさしい, ひかる) ou a
  raridade. Treinador e Energia, pelo nome impresso. Um produto por carta.
- **Conferência**: as 474 fotos olhadas ao lado do nosso número, espécie e
  raridade, com o símbolo do set.
- **Tiragem**: a comum, com símbolo de raridade. O 【初版】 da loja é a primeira
  tiragem do Base, sem o símbolo, e ficou de fora.
- **Cartas corrigidas no Neo 1**: cinco saíram com erro de texto e foram
  corrigidas depois. Typhlosion (021) e Pichu (042) estão na versão corrigida.
  Quilava (020), Donphan (054) e a energia 悪 (094) só têm foto da primeira
  impressão, a do erro.
- **Neo 4, da 100 à 113**: apareciam com a imagem de **outra carta**, a de mesmo
  número da coleção em inglês (a 107 japonesa, ロケット団の暗躍, com o Shining
  Charizard). O merge herdava a arte inglesa pelo número, e deixou de fazer isso
  no japonês.
- **Receita**: 63:88 na largura que veio, sem ampliar (321 entre 352 e 370 px,
  152 entre 270 e 277 px, quase todas raras, e a リングマ do Neo 2 em 640), cantos
  transparentes no raio da carta (3 mm), webp q90 até 400 px e q80 na de 640. Em 20
  havia um fio do fundo do scanner numa borda, de 1 a 3 px, aparado.
- **Seguem sem imagem 7**: as seis energias básicas do Base (097 a 102), que a loja
  cadastra sem foto, e a きずぐすり配合エネルギー do Rocket (063), de que só há a
  versão de brinde da CoroCoro.

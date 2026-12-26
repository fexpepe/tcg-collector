# Imagens curadas de cartas: Pokémon

Um arquivo `<id-da-carta>.webp` nesta pasta dá imagem à carta que **nenhuma
fonte tem** (`scripts/merge-catalogs.mjs`, régua em
`scripts/lib/imagem-curada-pokemon.mjs`).

É diferente dos outros jogos, em que o arquivo curado substitui a imagem da
fonte. Aqui ele só preenche o vazio: no dia em que a TCGdex ou a Bulbapedia
publicarem o scan, a carta passa a usar o de lá sozinha, no build completo
seguinte. Na frente do TCGplayer a curada passa: nos sets antigos a foto de lá
tem marca d'água sobre a arte, e no Generations Start Decks e nas caixas de
treinador ela nunca existiu (o endereço está gravado na carta e responde 403).

- O `<id>` é o do catálogo, com o idioma (`PMCG1-001-ja`, `neo4-107-ja`).
- **Trocar a imagem de uma carta não é sobrescrever.** `/assets/*` sai com um ano
  de `immutable`; a nova entra como `<id>-v2.webp` e a anterior sai do
  repositório (a mesma regra do Naruto).
- A procedência de cada foto (produto, foto, título) fica em
  `data/vintage/imagens-lojas.json`, listas `pokemon-ja-1996-2001`,
  `pokemon-ja-svm` e `pokemon-ja-avulsas`.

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

## Generations Start Decks (`SVM`, 25/12/2026)

174 das 175 cartas do スタートデッキGenerations, de 2024, com **foto de anúncio do
Suruga-ya**. É o primeiro set moderno com foto de loja: o Fernando liberou em
25/12/2026, vista uma amostra de 8. O TCGplayer cadastrou as cartas sem foto, e a
TCGdex não tem o set.

- **Busca**: a de compra da loja por `スタートデッキGenerations`, 221 anúncios em 12
  páginas, uma a cada 36 s, sem verificação de navegador. 175 trazem o número no
  título (`022/175`), um por carta.
- **Conferência**: o número e o símbolo `svM` impressos no rodapé das 174 fotos,
  ao lado do nosso número e nome.
- **Nomes trocados**: a carta impressa 042 é a ビリリダマ (Voltorb) e a 043 é o
  マルマイン (Electrode). O TCGplayer tem as duas ao contrário, e o nosso catálogo
  tinha herdado a troca; foi corrigida em `data/sets/ja/SVM.json`.
- **Receita**: 63:88, de 734 px para 640 de largura, cantos transparentes no raio
  da carta (3 mm), webp q80.
- **Segue sem imagem 1**: a ヒポポタス (Hippopotas, 066), anunciada sem foto.

## Cartas que faltavam em 12 sets (26/12/2026)

134 das 204 cartas japonesas que ainda estavam sem imagem, com **foto de anúncio
do Suruga-ya**. O Fernando liberou em 26/12/2026, vista uma amostra de 24.

| Set | Com foto | O que é |
|---|---|---|
| `PCG9` | 20 de 20 | さいはての攻防, 2006 |
| `VS1` | 40 de 43 | ポケモンカード★VS, 2001: os わざマシン e os Treinadores |
| `smB`, `smK`, `SVN` | 42 de 42 | caixas e decks de treinador, importados do TCGplayer sem foto |
| `SV-P` | 25 de 76 | promos de Scarlet & Violet |
| `LL`, `MC`, `SM10`, `smI`, `XY-P`, `XY5-Bt` | 7 | avulsas |

- **Busca**: a de compra da loja, por set, uma página a cada 35 s. O navegador
  pediu a verificação uma vez, e quem passou por ela foi o Fernando.
- **Casamento**: o número do título (`004/068`, `103/SV-P`), um anúncio por carta.
  A página foi lida com a tradução automática do Chrome, então o `titulo` da
  procedência guarda só o número, que a tradução não mexe.
- **Conferência**: o número e o nome impressos nas 134 fotos.
- **Receita**: a de sempre. As de 2023 para cá vêm com 734 a 740 px e saem em 640;
  as antigas ficam na largura que vieram, 271 a 368 px.
- **LEGEND**: a `LL-036` é a metade de baixo do Darkrai & Cresselia, carta deitada.
  Entra em pé, girada para o mesmo lado da `LL-035`: lado a lado, as duas metades
  se encaixam.
- **Seguem sem imagem 70**: 51 `SV-P` que a loja anuncia sem foto, as três energias
  do `VS1` (143, 144 e 151), cinco energias básicas do `MC`, três soltas (`M1L-151`,
  `SI-013` e `SM1p-064`) e as oito já ditas acima.

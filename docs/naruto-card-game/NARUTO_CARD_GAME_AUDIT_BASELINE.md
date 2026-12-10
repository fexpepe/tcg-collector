# Naruto Card Game (2002–2006) — linha de base da auditoria

Retrato do catálogo **antes** das correções de 09/12/2026, medido na
`origin/main` em `869ea7fd` (Naruto CG Vol. 3, #466). Jogo `naruto`, linha
`vintageLine: "nrtcg"`, endereço `/games/naruto-card-game-2002`.

Os números saem de `node scripts/auditoria-catalogo.mjs naruto-card-game-2002`
rodado sobre o `data/naruto/cards.js` daquele commit.

## Arquitetura (o que importa pra auditoria)

| peça | onde | papel |
|---|---|---|
| catálogo estático | `data/naruto/cards.js` (`window.TCG_CARDS`) | uma linha só, ~3,5 MB, com todas as linhas do Naruto (CG, Data Carddass, CCG, 疾風伝…) |
| gerador | `scripts/sync-naruto-vintage.mjs` (`--no-fetch` usa só os snapshots) + `scripts/translate-naruto-names.mjs` | monta as 1.293 cartas a partir de quatro fontes e das listas curadas |
| snapshots | `data/vintage/naruto-*.json` | tcg-db, TV Tokyo, lista oficial da Bandai, promos curadas, torneio, artes alternativas, raridade (hinokunian) |
| nome em inglês do set | `src/nomes-sets.js` (`VINTAGE_SET_EN`, por setId) | o japonês fica em `setJp` |
| tela de Sets | `groupNarutoSets` em `src/app.js` | volumes, depois "promos e extras" |
| código da carta | `cardCode` em `src/shared.js` e `functions/_lib/card-code.js` | número + "/total" |
| endereço | `/games/<jogo>/<set>/<carta>` (`functions/games/[[path]].js`) | o slug do set sai do NOME; carta que muda de set precisa de 301 (`data/cartas-movidas.json`) |
| conta de quem coleciona | Supabase + localStorage, chave `cardId` (+ variante) | o id é a única ponte; `scripts/lint-catalog.mjs` barra id que some ou troca de carta |

## Contagens

- **1.293 cartas** em **22 sets**: 17 volumes, `nrt-extra` (126), `nrt-promo`
  (49), `nrt-tournament` (34), `nrt-vol0` (5), `nrt-atari` (2).
- 1.031 com imagem (80%), 1.071 com raridade (83%).
- 18 artes alternativas (`-alt`), 9 delas `mesmoSet` (as R/SR do 巻ノ十四).

| set | cartas | total | data |
|---|---:|---:|---|
| nrt-s01 | 70 | 70 | 2002-12-13 |
| nrt-s02 | 57 | 57 | **2003-02-01** |
| nrt-s03 | 57 | 57 | **2003-05-01** |
| nrt-s04 | 57 | 57 | 2003-08-08 |
| nrt-s05 | 78 | 78 | 2003-10-24 |
| nrt-s06 | 57 | 57 | **2004-01-25** |
| nrt-s07 | 57 | 57 | 2004-04-16 |
| nrt-s08 | 71 | 71 | 2004-07-09 |
| nrt-s09 | 57 | 57 | 2004-09-25 |
| nrt-s10 | **75** | **80** | 2004-12-07 |
| nrt-s11 | 57 | 57 | **2005-04-01** |
| nrt-s12 | 73 | 73 | **2005-07-01** |
| nrt-s13 | 58 | 58 | 2005-09-06 |
| nrt-s14 | 66 | 57 | **2005-12-01** |
| nrt-s15 | 64 | 64 | 2006-03-17 |
| nrt-s16 | 66 | 66 | 2006-06-09 |
| nrt-s17 | 57 | 57 | 2006-09-08 |
| nrt-extra | **126** | 126 | — |
| nrt-promo | 49 | 49 | — |
| nrt-tournament | 34 | 34 | — |
| nrt-vol0 | 5 | 5 | — |
| nrt-atari | 2 | 2 | — |

Em negrito, o que a auditoria apontou.

## Problemas achados

1. **Identidade e "outras impressões" pelo nome.** A página da carta listava
   como "outras impressões" toda carta com o mesmo nome: o 忍-343 うずまきナルト
   mostrava COIN-1, 忍-1, 忍-19, 忍-61, 忍-115, 忍-284, 忍-307 e 忍-393 — cartas
   diferentes que só dividem o personagem.
2. **Código com "/total".** O cartão mostrava `忍-343/126`, `作-233/57`: o
   denominador é a contagem do set no catálogo, não está impresso. Busca por
   `忍343` não achava `忍-343`.
3. **"Expansions & Specials" (`nrt-extra`)**: 126 cartas de 11 produtos e quatro
   anos (starter de 2003, folhas, moedas, caixa de coleção, a チョコ) num set só,
   sem data.
4. **Vol. 10 com total 80 e 75 cartas**: a faixa 忍-205～233 incluía os 忍-230～
   233, que a Bandai só lista no 忍兵法札絵巻 弐 e no 忍兵法札大全.
5. **Datas inventadas**: vols. 2, 3, 11, 12 e 14 com dia 01 e vol. 6 com dia 25
   — a Bandai dá só o mês desses.
6. **Vol. 13 sem as segundas artes**: a TV Tokyo lista 11 números com `-a` e `-b`
   (desenhos diferentes); o catálogo tinha um só, e 術-270 e 作-257 estavam sem
   imagem.
7. **忍-302 カゲロウ com a imagem do 忍-297 琴姫** (a página da TV Tokyo repete o
   arquivo `n297.jpg`).
8. **Atari** (`あたり-1/2`): ficam no Card Game, mas a あたり-1 é da campanha do
   Data Carddass Mission (ver o registro de fontes).

## O que já estava certo (e foi conferido, não mexido)

- Todos os números da lista oficial da Bandai estão no catálogo (o script
  confere: zero faltando).
- 作-267 com raridade Memorial: "MEMORIAL" vem impresso no lugar da raridade.
- PR忍-1-R (箔押し) como carta própria, Foil, no set de torneio; PR忍-1 comum na
  promo (decisões anteriores do Fernando, testes em `naruto-vintage-fontes`).
- Os 9 segundos desenhos do 巻ノ十四 como `-alt` com `mesmoSet` (#459).

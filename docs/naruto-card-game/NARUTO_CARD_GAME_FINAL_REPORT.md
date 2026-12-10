# Naruto Card Game (2002–2006) — relatório final da auditoria

Auditoria de 09/12/2026 do catálogo de `/games/naruto-card-game-2002`
(jogo `naruto`, linha `nrtcg`). Base: `origin/main` em `869ea7fd`.
Duas PRs, ambas sem migração de banco e sem id perdido:

1. **#467** — identidade da carta e código impresso.
2. **esta PR** — catálogo (produtos, vol. 10, datas, vol. 13, imagens),
   endereços, script de auditoria e estes documentos.

## Antes × depois

| medida | antes | depois |
|---|---:|---:|
| cartas na linha | 1.293 | 1.304 (+11 segundas artes do 巻ノ十三) |
| sets | 22 | 32 (−`nrt-extra`, +11 de produto) |
| cartas no "Expansions & Specials" | 126 | 0 (set aposentado, 301 pra página do jogo) |
| produtos especiais com set próprio | 0 | 11 |
| vol. 10 (cartas / total) | 75 / 80 | 71 / 71 |
| volumes com data de marcador (dia 01 ou 25) | 6 | 0 |
| cartas com imagem | 1.031 | 1.044 |
| imagem de outro número | 1 (忍-302) | 0 |
| cartas com raridade | 1.071 | 1.083 |
| artes alternativas (`-alt`) | 18 | 29 |
| erros do script de auditoria | 2 | **0** |
| ids sumidos | — | **0** |
| "outras impressões" do 忍-343 | 8 cartas de outro número | só o mesmo número (#467) |
| código no cartão | `忍-343/126` | `忍-343` (#467) |

## Sets depois

| set | nome | cartas | total | data |
|---|---|---:|---:|---|
| nrt-s01 | Vol. 1 | 70 | 70 | 2002-12-13 |
| nrt-s02 | Vol. 2 — Demon! Zabuza | 57 | 57 | 2003-02 |
| nrt-s03 | Vol. 3 — Challengers Assemble! | 57 | 57 | 2003-05 |
| nrt-sp-higi | Secret Technique Starter Box | 18 | 18 | 2003-07 |
| nrt-s04 | Vol. 4 | 57 | 57 | 2003-08-08 |
| nrt-s05 | Vol. 5 | 78 | 78 | 2003-10-24 |
| nrt-sp-gokui | Gokui Ninpocho Expansion Sheets | 16 | 16 | 2003-12 |
| nrt-s06 | Vol. 6 | 57 | 57 | 2004-01 |
| nrt-s07 | Vol. 7 | 57 | 57 | 2004-04-16 |
| nrt-s08 | Vol. 8 | 71 | 71 | 2004-07-09 |
| nrt-sp-yuki | Ninja Clash in the Land of Snow — Movie Expansion Sheets | 21 | 21 | 2004-08 |
| nrt-s09 | Vol. 9 | 57 | 57 | 2004-09-25 |
| nrt-s10 | Vol. 10 | 71 | 71 | 2004-12-07 |
| nrt-sp-bs2 | Best Select II — Shinobi Strategy Scroll II | 12 | 12 | 2005-02 |
| nrt-s11 | Vol. 11 | 57 | 57 | 2005-04 |
| nrt-sp-coin1 | Coin Plus Vol. 1 | 8 | 8 | 2005-05 |
| nrt-s12 | Vol. 12 | 73 | 73 | 2005-07 |
| nrt-sp-kfs | Expansion Filing Sheet — Legend of the Stone of Gelel | 10 | 10 | 2005-08 |
| nrt-s13 | Vol. 13 | 69 | 58 | 2005-09-06 |
| nrt-sp-daizen | Collection Box — Shinobi Card Encyclopedia | 18 | 18 | 2005-11 |
| nrt-s14 | Vol. 14 | 66 | 57 | 2005-12 |
| nrt-sp-kfs2 | Expansion Filing Sheet 2 — Narutimate Hero 3 | 13 | 13 | 2006-01 |
| nrt-s15 | Vol. 15 | 64 | 64 | 2006-03-17 |
| nrt-sp-coin2 | Coin Plus Vol. 2 | 8 | 8 | 2006-05 |
| nrt-s16 | Vol. 16 | 66 | 66 | 2006-06-09 |
| nrt-sp-spc2 | Special Combo Sheet 2 | 5 | 5 | 2006-07 |
| nrt-s17 | Vol. 17 | 57 | 57 | 2006-09-08 |
| nrt-sp-choco | Card Game Chocolate | 1 | 1 | 2006 (sem mês) |
| nrt-vol0, nrt-promo, nrt-tournament, nrt-atari | promos | 5, 49, 34, 2 | — | — |

Vols. 13 e 14: o total oficial conta números; as segundas artes ficam no
volume, fora da conta (como a #459 fez no 巻ノ十四).

## O que foi feito

- **Produtos especiais** (`PRODUTOS` em `scripts/sync-naruto-vintage.mjs`):
  cada um com as cartas que estrearam nele, pela faixa "nova" da página de
  produtos da Bandai; artes alternativas de reimpressão no set do produto
  (`set` em `data/vintage/naruto-arte-alternativa.json`). Seção própria
  "Boosters extras e especiais" na tela de Sets.
- **Vol. 10**: 忍-230～233 pro 忍兵法札絵巻 弐; total 71.
- **Datas**: só o mês onde a Bandai só dá o mês.
- **Vol. 13**: 11 segundas artes como cartas `-alt`; 術-270 e 作-257 com imagem.
- **忍-302**: imagem própria (`n302.jpg`), não a do 忍-297.
- **Coin Plus**: "Vol. 1/2", porque "Coin Plus" já é nome de set do 疾風伝
  Card Game no mesmo jogo, e o nome é a chave do endereço.
- **Endereços**: 301 das 130 cartas movidas e do set aposentado.
- **Sync**: `setIdsAposentados` no `writeGameCatalog`, pra divisão de set não
  ser lida como rename.
- **Script de auditoria**: `scripts/auditoria-catalogo.mjs` com configuração
  por jogo; zero erros travado em teste. Rodado na main, ele acha os erros que
  esta PR corrige.

## Conferido

- `node --test tests/*.test.mjs`, `node scripts/check.mjs`,
  `node scripts/check-mobile.mjs`, `node scripts/split-indexes.mjs --check`.
- Tela de Sets do Naruto Card Game renderizada em desktop e a 390 px, com a
  seção nova.
- Comparação por id com a main: só os campos esperados mudaram.

## Fora desta auditoria

- Correção em outros jogos (o pedido proíbe). O mecanismo de set aposentado e
  o script de auditoria são genéricos, mas só o Naruto CG os usa.
- O que as fontes não sustentam: ver `NARUTO_CARD_GAME_REMAINING_GAPS.md`.

# Naruto Card Game (2002–2006) — migração de dados

**Não há migração de banco.** A conta de quem coleciona (coleção, wishlist,
fichários, listas) guarda o **id da carta** (+ variante), e nenhum id mudou ou
sumiu. O que muda é o set em que a carta aparece e o endereço dela, e os dois
têm 301.

## O que mudou no catálogo

| mudança | cartas | ids |
|---|---:|---|
| `nrt-extra` → um set por produto (`nrt-sp-*`) | 126 | os mesmos |
| `nrt-s10` → `nrt-sp-bs2` (忍-230～233) | 4 | os mesmos |
| Artes alternativas de reimpressão → set do produto delas | (incluídas nas 126) | os mesmos |
| Segundas artes do 巻ノ十三 | 11 | **novos**: `nrt-J-255-alt`, `nrt-J-259-alt`, `nrt-J-262-alt`, `nrt-jutsu-264-alt`, `nrt-jutsu-268-alt`, `nrt-jutsu-269-alt`, `nrt-jutsu-270-alt`, `nrt-S-255-alt`, `nrt-saku-257-alt`, `nrt-S-259-alt`, `nrt-saku-262-alt` |
| Data só com o mês (vols. 2, 3, 6, 11, 12, 14) | 367 | os mesmos |
| Data do produto: as do `nrt-extra` (antes sem data) e os 忍-230～233 (antes a do vol. 10) | 125 + 4 | os mesmos (a チョコ segue sem mês) |
| Raridade R no 作-25 (a fonte já estava na main desde a #464; o `cards.js` da main ainda não tinha) | 1 | o mesmo |
| `setTotal` do vol. 10 (80 → 71) e dos sets de produto | 201 | os mesmos |
| Imagem: 術-270, 作-257 (ganharam), 忍-302 (corrigida) | 3 | os mesmos |

Conferência por id contra a `origin/main` (`869ea7fd`): 7.751 antes, 7.762
depois, **0 sumidos**, 11 novos; nenhuma mudança de número, nome ou idioma.

Quem marcou o 術-255 (por exemplo) continua com a carta de sempre, que é o
desenho que já tinha imagem. Quem tem o outro desenho passa a poder marcá-lo
à parte.

## Endereços

- **Cartas**: as 130 que mudaram de set estão em `data/cartas-movidas.json`
  (gerado por `node scripts/registra-cartas-movidas.mjs`); o endereço antigo
  `/games/naruto-card-game-2002/expansions-specials/<carta>` leva 301 pro set
  de hoje.
- **Set antigo**: `/games/naruto-card-game-2002/expansions-specials` (e o
  `-en`) leva 301 pra `/games/naruto-card-game-2002`. Mecanismo novo e
  genérico: `""` como setId em `scripts/data/sets-renomeados.json` = set
  aposentado (`setAposentado` em `functions/_lib/borda.js`). Mandar pra um dos
  produtos diria que o set virou aquele.
- Os sets novos ganham endereço pelo nome em inglês
  (`/games/naruto-card-game-2002/secret-technique-starter-box`…).

## Por que o sync precisou de um ajuste

`writeGameCatalog` (scripts/lib/sync-common.mjs) re-fixa o setId quando acha
que a fonte só renomeou o set: se todas as cartas de um set novo vinham de um
setId que sumiu, ele devolve o setId antigo. Dividir o `nrt-extra` parecia
rename pra cada produto. O sync agora passa `setIdsAposentados: ["nrt-extra"]`
e a regra pula esse setId; os outros jogos não passam nada e não mudam.

## Como foi gerado

```bash
node scripts/sync-naruto-vintage.mjs --no-fetch
node scripts/translate-naruto-names.mjs
# o sync reordena os blocos das linhas no cards.js: o arquivo commitado é a
# ordem da main com as cartas trocadas e as 11 novas logo depois da original
node scripts/registra-cartas-movidas.mjs
node scripts/auditoria-catalogo.mjs naruto-card-game-2002 --estrito
```

O `pricing.js` regerado só mudava a ordem das chaves e foi revertido.

## Lint de ids no deploy

`scripts/lint-catalog.mjs` trata troca de set como "repontado" (erro duro),
mas compara o catálogo que o build gera com o do commit. O commit já traz o
catálogo novo, e o build gera o mesmo, então o deploy passa. É o mesmo
caminho da #224 (Data Carddass), que também moveu cartas de set à mão.

## Volta atrás

Reverter os commits da PR devolve o catálogo, o mapa de 301 e o de-para. As
11 cartas novas sumiriam: quem as marcou nesse meio-tempo perderia a marca
(o lint barra no deploy; aceitar só com `--aceitar-mudanca-de-id`).

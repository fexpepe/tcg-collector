# Imagens de cartas: Weiß Schwarz

11 cartas Climax do set BanG Dream! (BD/W47). A imagem é a do site oficial em
inglês (en.ws-tcg.com), que publica essas em pé; aqui elas estão giradas, porque
o resto do set, que vem do TCGplayer, mostra a Climax deitada.

Quem manda é `scripts/data/weiss-imagens-conferidas.json` (campo `virada`), lido
pelo `scripts/sync-weiss.mjs`. As outras 262 do site oficial não têm arquivo aqui:
são pedidas pelo `wsrv.nl` e copiadas para o espelho. Se o TCGplayer subir a foto
da carta, o sync passa a usar a de lá.

**Trocar uma imagem não é sobrescrever:** `/assets/*` sai com um ano de
`immutable`. A nova precisa de outro nome.

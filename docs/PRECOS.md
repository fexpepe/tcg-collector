# Preços: de onde vêm e quando foram atualizados

Pra que serve: saber, jogo a jogo, se o preço está em dia, e qual jogo vintage
vale a pena coletar de novo. As duas tabelas são geradas (não editar à mão):

```bash
node scripts/status-precos.mjs              # vintage, pelas coletas do repositório
node scripts/status-precos.mjs --producao   # e os modernos, pelo que está no ar
```

O build completo de todo dia atualiza as duas e commita junto do catálogo. O
mesmo registro, com visitas e prioridade, está no `/admin`, em Conteúdo ›
Preços (`data/status-precos.json`).

## Modernos

O preço vem de API no build completo, uma vez por dia. "Preço mudou em" é o
último dia em que alguma carta do jogo mudou de preço: num jogo vivo isso
acontece todo dia. Se essa data parar e a do build andar, a fonte caiu e o
build seguiu com o preço velho. Se as duas pararem, o build não está
terminando.

<!-- MODERNOS -->
| Jogo | Preço mudou em | Último build completo | Cartas com preço |
| --- | --- | --- | --- |
| Rush of Ikorr | 25/12/2026 | 28/12/2026 | 1.121 de 1.210 (92%) |
| Magic: The Gathering | 28/12/2026 | 28/12/2026 | 100.151 de 101.727 (98%) |
| Pokémon TCG | 28/12/2026 | 28/12/2026 | 61.214 de 78.718 (77%) |
| Yu-Gi-Oh! | 28/12/2026 | 28/12/2026 | 46.831 de 47.013 (99%) |
| Weiß Schwarz | 28/12/2026 | 28/12/2026 | 30.205 de 32.289 (93%) |
| Cardfight!! Vanguard | 28/12/2026 | 28/12/2026 | 27.087 de 27.511 (98%) |
| Dragon Ball Super Card Game Masters | 28/12/2026 | 28/12/2026 | 11.345 de 11.808 (96%) |
| Flesh and Blood | 28/12/2026 | 28/12/2026 | 10.428 de 10.903 (95%) |
| Star Wars: Unlimited | 28/12/2026 | 28/12/2026 | 9.489 de 9.752 (97%) |
| Digimon Card Game | 28/12/2026 | 28/12/2026 | 9.495 de 9.684 (98%) |
| Shadowverse: Evolve | 28/12/2026 | 28/12/2026 | 7.700 de 8.009 (96%) |
| Union Arena | 28/12/2026 | 28/12/2026 | 7.449 de 7.583 (98%) |
| One Piece Card Game | 28/12/2026 | 28/12/2026 | 7.197 de 7.408 (97%) |
| Grand Archive TCG | 28/12/2026 | 28/12/2026 | 5.635 de 6.066 (92%) |
| Final Fantasy TCG | 28/12/2026 | 28/12/2026 | 5.645 de 5.709 (98%) |
| Dragon Ball Fusion World | 28/12/2026 | 28/12/2026 | 4.550 de 4.615 (98%) |
| Disney Lorcana | 28/12/2026 | 28/12/2026 | 3.367 de 3.519 (95%) |
| hololive Official Card Game | 28/12/2026 | 28/12/2026 | 2.251 de 2.305 (97%) |
| Gundam Card Game | 28/12/2026 | 28/12/2026 | 2.194 de 2.203 (99%) |
| Riftbound | 28/12/2026 | 28/12/2026 | 1.769 de 1.813 (97%) |
| Sorcery: Contested Realm | 28/12/2026 | 28/12/2026 | 1.801 de 1.813 (99%) |
| Godzilla Card Game | 28/12/2026 | 28/12/2026 | 1.149 de 1.233 (93%) |
| Palworld Official Card Game | 28/12/2026 | 28/12/2026 | 738 de 744 (99%) |
| Cyberpunk TCG | 28/12/2026 | 28/12/2026 | 525 de 554 (94%) |
| Naruto Card Game (2027) | 28/12/2026 | 28/12/2026 | 3 de 3 (100%) |

Sem fonte de preço: Duel Masters, Naruto Mythos TCG, Naruto Kayou, Marvel Hero Rush.
<!-- /MODERNOS -->

## Vintage

Quase nenhum tem API de preço: a referência sai de vendas concluídas, coletadas
à mão. "Vendas de" é o intervalo entre a última venda da carta mais parada e a
da mais recente.

<!-- VINTAGE -->
| Jogo | Cartas com preço | Cartas já procuradas | Última atualização | Vendas de |
| --- | --- | --- | --- | --- |
| Naruto Collectible Card Game | 0 de 4.335 (0%) | nunca | — | — |
| Dragon Ball Z CCG | 0 de 4.092 (0%) | nunca | — | — |
| The Lord of the Rings TCG | 0 de 3.527 (0%) | nunca | — | — |
| Harry Potter Trading Card Game | 0 de 670 (0%) | nunca | — | — |
| Naruto Boruto Card Game | 0 de 97 (0%) | nunca | — | — |
| Fullmetal Alchemist Carddass | 12 de 326 (3%) | 326 | 26/12/2026 | 02/2026 a 12/2026 |
| Miracle Battle Carddass | 104 de 941 (11%) | 941 | 26/12/2026 | 02/2026 a 12/2026 |
| Gundam War | 1.161 de 6.534 (17%) | 6.534 | 26/12/2026 | 01/2026 a 12/2026 |
| Gundam Carddass | 289 de 1.477 (19%) | 1.477 | 26/12/2026 | 07/2026 a 12/2026 |
| Saint Seiya Crusade | 93 de 474 (19%) | 474 | 26/12/2026 | 12/2025 a 11/2026 |
| Saint Seiya Trading Collection | 171 de 849 (20%) | 849 | 26/12/2026 | 02/2026 a 12/2026 |
| One Piece Card Game (2002) | 278 de 1.317 (21%) | 1.317 | 26/12/2026 | 01/2026 a 12/2026 |
| Carddass Masters | 392 de 1.669 (23%) | 1.669 | 26/12/2026 | 01/2026 a 12/2026 |
| Naruto Shippuden Card Game | 158 de 573 (27%) | 573 | 26/12/2026 | 03/2026 a 12/2026 |
| Saint Seiya Carddass | 121 de 401 (30%) | 401 | 26/12/2026 | 02/2026 a 12/2026 |
| Dragon Ball Super Battle | 323 de 884 (36%) | 884 | 26/12/2026 | 03/2026 a 12/2026 |
| Dragon Ball Carddass | 537 de 1.343 (39%) | 1.300 | 25/12/2026 | 01/2026 a 12/2026 |
| Dragon Ball Super Barcode Wars | 73 de 168 (43%) | 168 | 26/12/2026 | 04/2026 a 12/2026 |
| Naruto Card Game | 654 de 1.314 (49%) | 1.275 | 25/12/2026 | 02/2026 a 12/2026 |
| Naruto Data Carddass | 928 de 1.550 (59%) | 1.550 | 25/12/2026 | 12/2025 a 12/2026 |
| Naruto Trading Cards | 184 de 255 (72%) | 255 | 26/12/2026 | 01/2026 a 12/2026 |
| One Piece Carddass Hyper Battle | 674 de 788 (85%) | 786 | 04/12/2026 | 01/2026 a 12/2026 |
| Hunter × Hunter Carddass Hyper Battle | 257 de 291 (88%) | 291 | 09/12/2026 | 02/2026 a 12/2026 |
| Pokémon Carddass Anime Collection | 330 de 360 (91%) | 360 | 26/12/2026 | 07/2026 a 12/2026 |
| World of Warcraft TCG | 4.451 de 4.672 (95%) | todo dia (TCGplayer) | 28/12/2026 | — |
| Dragon Ball Visual Adventure | 335 de 342 (97%) | 342 | 26/12/2026 | 03/2026 a 12/2026 |
| Pokémon Carddass | 462 de 462 (100%) | 462 | 26/12/2026 | 07/2026 a 12/2026 |
<!-- /VINTAGE -->

## A regra do preço vintage

Vale desde 25/12/2026 (`scripts/lib/precos-vendas.mjs`):

1. O preço parte da **última venda** da carta, no Japão (Yahoo Leilões e
   Mercari) ou nos EUA (eBay, pelo 130point).
2. Só entram na média as vendas de **até 30 dias antes** dela. Vendida por
   200 ontem e por 50 há quatro meses, a carta vale 200.
3. **Uma venda basta.** Venda com mais de 12 meses não dá preço.
4. Dentro dos 30 dias, cada país entra com a sua mediana, e o preço é o meio
   entre os dois. País sem venda no período não entra. Com duas vendas só, e uma
   valendo mais de 5 vezes a outra, vale a última: a média não seria o preço de
   nenhuma das duas.
5. Só venda avulsa: lote, graduada, danificada e versão com erro ficam fora.

A tela da carta mostra quantas vendas deram o preço e o dia da última.

## Como atualizar um jogo vintage

1. Escolher pelo `/admin`, Conteúdo › Preços: a lista já vem na ordem de
   visitas × cartas sem preço recente.
2. Coletar as vendas: [scripts/precos-vendas/README.md](../scripts/precos-vendas/README.md).
3. `node scripts/precos-vendas.mjs <pasta> --prefixo <prefixo>` refaz a tabela
   de preços e lista os que merecem conferência.
4. `node scripts/status-precos.mjs`, os checks do CI e a PR.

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
| Naruto Card Game (2027) | 23/12/2026 | 24/12/2026 | 3 de 3 (100%) |
| Magic: The Gathering | 24/12/2026 | 24/12/2026 | 100.143 de 101.718 (98%) |
| Pokémon TCG | 24/12/2026 | 24/12/2026 | 60.390 de 78.934 (76%) |
| Yu-Gi-Oh! | 24/12/2026 | 24/12/2026 | 46.824 de 47.013 (99%) |
| Weiß Schwarz | 24/12/2026 | 24/12/2026 | 30.223 de 32.289 (93%) |
| Cardfight!! Vanguard | 24/12/2026 | 24/12/2026 | 27.096 de 27.511 (98%) |
| Dragon Ball Super Card Game Masters | 24/12/2026 | 24/12/2026 | 11.335 de 11.808 (95%) |
| Flesh and Blood | 24/12/2026 | 24/12/2026 | 10.403 de 10.903 (95%) |
| Star Wars: Unlimited | 24/12/2026 | 24/12/2026 | 9.481 de 9.752 (97%) |
| Digimon Card Game | 24/12/2026 | 24/12/2026 | 9.493 de 9.684 (98%) |
| Shadowverse: Evolve | 24/12/2026 | 24/12/2026 | 7.716 de 8.009 (96%) |
| Union Arena | 24/12/2026 | 24/12/2026 | 7.443 de 7.583 (98%) |
| One Piece Card Game | 24/12/2026 | 24/12/2026 | 7.195 de 7.408 (97%) |
| Grand Archive TCG | 24/12/2026 | 24/12/2026 | 5.626 de 6.066 (92%) |
| Final Fantasy TCG | 24/12/2026 | 24/12/2026 | 5.651 de 5.709 (98%) |
| Dragon Ball Fusion World | 24/12/2026 | 24/12/2026 | 4.555 de 4.615 (98%) |
| Disney Lorcana | 24/12/2026 | 24/12/2026 | 3.367 de 3.519 (95%) |
| hololive Official Card Game | 24/12/2026 | 24/12/2026 | 2.252 de 2.305 (97%) |
| Gundam Card Game | 24/12/2026 | 24/12/2026 | 2.194 de 2.203 (99%) |
| Riftbound | 24/12/2026 | 24/12/2026 | 1.769 de 1.813 (97%) |
| Sorcery: Contested Realm | 24/12/2026 | 24/12/2026 | 1.802 de 1.813 (99%) |
| Godzilla Card Game | 24/12/2026 | 24/12/2026 | 1.141 de 1.233 (92%) |
| Rush of Ikorr | 24/12/2026 | 24/12/2026 | 1.121 de 1.210 (92%) |
| Palworld Official Card Game | 24/12/2026 | 24/12/2026 | 696 de 744 (93%) |
| Cyberpunk TCG | 24/12/2026 | 24/12/2026 | 525 de 554 (94%) |

Sem fonte de preço: Duel Masters, Naruto Mythos TCG, Naruto Kayou, Marvel Hero Rush.
<!-- /MODERNOS -->

## Vintage

Quase nenhum tem API de preço: a referência sai de vendas concluídas, coletadas
à mão. "Vendas de" é o intervalo entre a última venda da carta mais parada e a
da mais recente.

<!-- VINTAGE -->
| Jogo | Cartas com preço | Cartas já procuradas | Última atualização | Vendas de |
| --- | --- | --- | --- | --- |
| Gundam War | 0 de 6.534 (0%) | nunca | — | — |
| Naruto Collectible Card Game | 0 de 4.335 (0%) | nunca | — | — |
| Dragon Ball Z CCG | 0 de 4.092 (0%) | nunca | — | — |
| The Lord of the Rings TCG | 0 de 3.527 (0%) | nunca | — | — |
| Carddass Masters | 0 de 1.669 (0%) | nunca | — | — |
| One Piece Card Game (2002) | 0 de 1.317 (0%) | nunca | — | — |
| Miracle Battle Carddass | 0 de 941 (0%) | nunca | — | — |
| Dragon Ball Super Battle | 0 de 884 (0%) | nunca | — | — |
| Saint Seiya Trading Collection | 0 de 849 (0%) | nunca | — | — |
| Harry Potter Trading Card Game | 0 de 670 (0%) | nunca | — | — |
| Naruto Shippuden Card Game | 0 de 573 (0%) | nunca | — | — |
| Saint Seiya Crusade | 0 de 474 (0%) | nunca | — | — |
| Pokémon Carddass | 0 de 462 (0%) | nunca | — | — |
| Saint Seiya Carddass | 0 de 401 (0%) | nunca | — | — |
| Pokémon Carddass Anime Collection | 0 de 360 (0%) | nunca | — | — |
| Dragon Ball Visual Adventure | 0 de 342 (0%) | nunca | — | — |
| Fullmetal Alchemist Carddass | 0 de 326 (0%) | nunca | — | — |
| Naruto Trading Cards | 0 de 255 (0%) | nunca | — | — |
| Dragon Ball Super Barcode Wars | 0 de 168 (0%) | nunca | — | — |
| Naruto Boruto Card Game | 0 de 97 (0%) | nunca | — | — |
| Gundam Carddass | 6 de 1.477 (0%) | 41 | 09/12/2026 | 07/2026 a 12/2026 |
| Dragon Ball Carddass | 537 de 1.343 (39%) | 1.300 | 25/12/2026 | 01/2026 a 12/2026 |
| Naruto Card Game | 654 de 1.314 (49%) | 1.275 | 25/12/2026 | 02/2026 a 12/2026 |
| Naruto Data Carddass | 928 de 1.550 (59%) | 1.550 | 25/12/2026 | 12/2025 a 12/2026 |
| One Piece Carddass Hyper Battle | 674 de 788 (85%) | 786 | 04/12/2026 | 01/2026 a 12/2026 |
| Hunter × Hunter Carddass Hyper Battle | 257 de 291 (88%) | 291 | 09/12/2026 | 02/2026 a 12/2026 |
| World of Warcraft TCG | 4.452 de 4.672 (95%) | todo dia (TCGplayer) | 24/12/2026 | — |
<!-- /VINTAGE -->

## A regra do preço vintage

Vale desde 25/12/2026 (`scripts/lib/precos-vendas.mjs`):

1. O preço parte da **última venda** da carta, no Japão (Yahoo Leilões e
   Mercari) ou nos EUA (eBay, pelo 130point).
2. Só entram na média as vendas de **até 30 dias antes** dela. Vendida por
   200 ontem e por 50 há quatro meses, a carta vale 200.
3. **Uma venda basta.** Venda com mais de 12 meses não dá preço.
4. Dentro dos 30 dias, cada país entra com a sua mediana, e o preço é o meio
   entre os dois. País sem venda no período não entra.
5. Só venda avulsa: lote, graduada, danificada e versão com erro ficam fora.

A tela da carta mostra quantas vendas deram o preço e o dia da última.

## Como atualizar um jogo vintage

1. Escolher pelo `/admin`, Conteúdo › Preços: a lista já vem na ordem de
   visitas × cartas sem preço recente.
2. Coletar as vendas: [scripts/precos-vendas/README.md](../scripts/precos-vendas/README.md).
3. `node scripts/precos-vendas.mjs <pasta> --prefixo <prefixo>` refaz a tabela
   de preços e lista os que merecem conferência.
4. `node scripts/status-precos.mjs`, os checks do CI e a PR.

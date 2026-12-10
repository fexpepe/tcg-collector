# Naruto Card Game (2002–2006) — checklist completo da auditoria

Cada item do pedido de auditoria, com o estado e onde está a prova.
**Feito** = no código, com teste. **Parcial** = feito o que as fontes
sustentam, o resto nas lacunas. **Bloqueado** = depende de fonte que não
existe ou de decisão do Fernando.

Duas PRs:

- **#467** `claude/naruto-cg-identidade-8e4b` — identidade da carta e código.
- **esta** `claude/naruto-cg-auditoria-8e4b` — catálogo, endereços, script e documentos.

## 1. Investigação e linha de base

| item | estado | prova |
|---|---|---|
| Arquitetura (catálogo, sync, ids, endereços, conta) | Feito | `NARUTO_CARD_GAME_AUDIT_BASELINE.md` |
| Contagens por set antes das mudanças | Feito | idem, tabela medida em `869ea7fd` |
| Registro de fontes com nível de confiança | Feito | `NARUTO_CARD_GAME_SOURCE_REGISTRY.md` |

## 2. Volumes

| item | estado | prova |
|---|---|---|
| 17 volumes com total = números oficiais | Feito | teste "volume com a faixa inteira bate com o total oficial" (o vol. 10 deixou de ser exceção) |
| Vol. 10: 忍-230～233 | Feito: saem do vol. 10 (75/80 → 71/71) e vão pro 忍兵法札絵巻 弐 | teste "vol. 10 tem 71 cartas…" |
| Vol. 13: 術-255/259/262/264/268/269/270, 作-255/257/259/262 em dois desenhos | Feito: 11 cartas `-alt` com `mesmoSet`, imagem da TV Tokyo | teste "as onze cartas de dois desenhos do 巻ノ十三…" |
| Vol. 13: 作-267 Memorial | Conferido, sem mudança: a raridade Memorial já estava (impressa na carta) | registro de fontes |
| Vol. 14: segundas artes | Já feito antes (#459), conferido | testes de artes alternativas |
| Vols. 15–17 | Contagens conferidas; imagens e raridade incompletas | lacunas |

## 3. Identidade da carta e "outras impressões" (#467)

| item | estado | prova |
|---|---|---|
| 忍-343 não lista mais COIN-1, 忍-1, 忍-19… como impressões | Feito: no Naruto CG, "outra impressão" = mesmo NÚMERO; o mesmo nome vira a seção "Outras cartas com o nome …" | `tests/pagina-carta.test.mjs` |
| Mesmo nome ≠ mesma carta | Feito (a régua acima) | idem |
| Impressão do mesmo número em outro set na página da carta | Parcial: a página só recebe as cartas do próprio set | lacunas |

## 4. Numeração

| item | estado | prova |
|---|---|---|
| Código sem "/126" (`忍-343`, `作-233`, `PR忍-1-R`) | Feito nos dois lados (app e borda) (#467) | `tests/card-code.test.mjs` |
| Ordem natural | Já era (numérica por tipo); conferido | — |
| Busca por `忍343`, `忍-343`, `忍 343` | Feito na busca do app (#467) | `tests/card-code.test.mjs` |
| Busca do servidor (D1) por `忍343` | Bloqueado: o tokenizador separa letra de número; mudar mexe em todos os jogos | lacunas |

## 5. Produtos especiais (antes "Expansions & Specials")

| produto | set | cartas | data | estado |
|---|---|---:|---|---|
| 秘技伝授スターター (Secret Technique Starter Box) | `nrt-sp-higi` | 18 | 2003-07 | Feito (作-66 conflitante, ver fontes) |
| 拡張シート 極意忍法帳 (Gokui Ninpocho) | `nrt-sp-gokui` | 13 + 3 artes | 2003-12 | Feito |
| 雪姫忍法帖 (filme da Terra da Neve) | `nrt-sp-yuki` | 19 + 2 artes | 2004-08 | Feito |
| 忍兵法札絵巻 (Best Select I) | — | 0 | 2004 | Só reimprime com o mesmo desenho: sem set (lacunas) |
| 忍兵法札絵巻 弐 (Best Select II) | `nrt-sp-bs2` | 12 | 2005-02 | Feito |
| コインプラス (Coin Plus I) | `nrt-sp-coin1` | 8 | 2005-05 | Feito |
| V-Jump Special Filing Sheet | — | — | — | Não verificado: as quatro de V-Jump 2005 ficam em Promotion Cards (lacunas) |
| 拡張ファイリングシート (filme 幻の地底遺跡) | `nrt-sp-kfs` | 10 | 2005-08 | Feito |
| 忍兵法札大全 (Collection Box) | `nrt-sp-daizen` | 18 | 2005-11 | Feito |
| 拡張ファイリングシート2 (Narutimate Hero 3) | `nrt-sp-kfs2` | 10 + 3 artes | 2006-01 | Feito |
| コインプラス2 (Coin Plus II) | `nrt-sp-coin2` | 8 | 2006-05 | Feito |
| スペシャルコンボシート2 | `nrt-sp-spc2` | 5 | 2006-07 | Feito |
| カードゲームチョコ (作-22) | `nrt-sp-choco` | 1 arte | 2006 (sem mês) | Feito pro 作-22; as 31 reimpressões não viram carta |

Seção própria na tela de Sets ("Boosters extras e especiais"), em ordem de
lançamento. Teste: "cada produto especial tem o seu set…".

## 6. Starters

| item | estado |
|---|---|
| Cartas novas dos starters dos volumes (烈火の書 etc.) | Ficam no volume (é como a Bandai e a TV Tokyo contam: 57 + as novas) |
| Starter fora de volume (秘技伝授) | Set próprio |
| Composição de cada starter (quais reimpressões vêm na caixa) | Não modelado: o catálogo é por carta, não por produto (lacunas) |

## 7. Promos e torneio

| item | estado |
|---|---|
| Divergência 73 × 49 × 36 | Explicada com o que há no repositório: a página de promos da Bandai tem 67 números, todos no catálogo — 49 em Promotion Cards e 18 no set de torneio (saíram como prêmio). As 43 linhas curadas só completam o que nenhuma fonte tem (36 entram sem scan). O "73" não aparece em fonte nenhuma do repositório; o script confere que nenhum número da Bandai falta |
| PR忍-1-R e as -R de 2003 | Conferidas (lista oficial de 02/02/2003); aceitas no script |
| PR忍-18, PR作-11/12/24 | PR忍-18 com imagem (#369); PR作-11/12/24 sem imagem em fonte nenhuma (lacunas) |

## 8. Atari

| item | estado |
|---|---|
| あたり-1 é do Data Carddass Mission? | Verificado físico: sim (campanha 究極任務スタート！, mesmo desenho do CAN-001) |
| Mudar de linha | Decidido (Fernando, 09/12/2026): **fica no Card Game**, no set "Atari" Winner Cards, como as duas estão. A origem no Data Carddass fica registrada aqui e no registro de fontes |

## 9. Raridade e acabamento

| item | estado |
|---|---|
| PR忍-1-R | Promo, Foil (箔押し) — conferido |
| 作-233 | UR, Normal: nenhuma fonte diz foil; não mudou (o pedido proíbe deduzir foil da UR) |
| 忍-353 | UR, Normal, sem imagem: mesma coisa |
| Raridade dos vols. 16 e 17 | Sem fonte (o hinokunian para no 15) — lacunas |

## 10. Datas

| item | estado |
|---|---|
| Datas de marcador (dia 01/25) | Feito: `AAAA-MM` nos vols. 2, 3, 6, 11, 12 e 14 |
| Vol. 11 01/04 × 13/04 | Nenhuma fonte dá o 13/04: fica `2005-04` |
| Produtos especiais | Mês da Bandai (o 上旬/中旬/下旬 no comentário do sync) |

## 11. Imagens

| carta | estado |
|---|---|
| 忍-230 | Com imagem local (conferida) |
| 忍-302 | Corrigida: tinha a do 忍-297 |
| 術-270, 作-257 | Ganharam a miniatura `-a` da TV Tokyo |
| 忍-353, 忍-320, PR作-11, PR作-12, PR作-24 | Sem imagem em fonte nenhuma: não inventadas (lacunas) |

## 12. Endereços, SEO e redirecionamento

| item | estado | prova |
|---|---|---|
| Ids preservados | Feito: nenhum id sumiu; 11 novos | `NARUTO_CARD_GAME_DATA_MIGRATION.md` |
| 130 cartas que mudaram de set | 301 pro set novo (`data/cartas-movidas.json`) | `registra-cartas-movidas` |
| Endereço do set "Expansions & Specials" | 301 pra página do jogo (set aposentado: `""` no `sets-renomeados.json`) | `tests/games-rota.test.mjs`, `tests/nome-do-set.test.mjs` |
| Sitemap | Sai do prerender no build: os sets novos entram, o velho sai | — |

## 13. Ferramentas e testes

| item | estado | prova |
|---|---|---|
| Script de auditoria reutilizável, configuração por jogo | Feito | `scripts/auditoria-catalogo.mjs`, `scripts/data/auditoria-catalogo.json`, `tests/auditoria-catalogo.test.mjs` |
| Testes de regressão do catálogo | Feito | 5 testes novos em `naruto-vintage-fontes`, 1 em `games-rota`, 1 em `nome-do-set` |
| Outros jogos sem regressão | Suíte inteira verde (2.619 + os novos) | — |

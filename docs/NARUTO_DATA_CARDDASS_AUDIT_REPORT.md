# Naruto Data Carddass — relatório da auditoria de catálogo

**Data:** 01–02/12/2026 · **Base:** `main` em `bad68e55` (a PR fexpepe/tcg-collector#404, do Card Battle volume a volume, já na main) · **Escopo:** `/games/naruto-data-carddass` — Narutimate Card Battle, Mission, Formation e Cross (ids `nrt-dc-*`, `nrt-nf-*`, `nrt-nx-*`).

Plano de origem: auditoria externa das páginas públicas, com achados P0–P3. Cada achado foi reconferido contra o repositório e contra fontes primárias antes de mexer em dado. O manifesto auditável, uma linha por achado, está em [`naruto-dc-auditoria-2026-12.csv`](naruto-dc-auditoria-2026-12.csv).

**Atualização de 24/12/2026.** Este relatório é a fotografia de 02/12. Desde então as cartas sem imagem ganharam foto de anúncio (Suruga-ya, Yahoo e Mercari, só onde não havia imagem nenhuma): 1.544 das 1.550 têm imagem, a NF-139 inclusive. As seis que faltam estão no fim do [README das imagens](../assets/cards/naruto/README.md).

**Resumo.**

- **Cartas:** 1.540 → 1.550. Dez cartas novas, todas com prova (foto com o código legível ou nota da lista oficial). Nenhum id, URL ou coleção mudou.
- **Imagens:** uma imagem errada saiu (NF-139). As ~820 imagens fora do Card Battle foram conferidas uma a uma; as do Card Battle vêm da lista oficial pelo código.
- **Contadores:** batem em todo set. A divergência que a auditoria viu foi cache de borda, não erro de dado.
- **Pendências:** ficam abertas e documentadas, abaixo. O jogo **não** está 100% completo: promos, amostras e cartas de teste de locação ainda têm documentação parcial.

---

## 1. Estado anterior do catálogo

- **Fonte de verdade.** Snapshots versionados em `data/vintage/` → syncs (`scripts/sync-naruto-datacarddass.mjs` para Card Battle e Mission; `scripts/sync-naruto-dc-cross-formation.mjs` para Formation e Cross) → `data/naruto/cards.js`. Os chunks de set e o manifesto são gerados no deploy. Imagens em `assets/cards/naruto/<id>.webp`. Não há banco para o catálogo; as coleções dos usuários (Supabase) apontam para o **id** da carta.
- **Modelo.** Uma carta = um registro com um `setId`. Não existe relação "a mesma carta física distribuída em vários produtos" (ver §5). Desde 01/12/2026, carta que volta num volume com página e código próprios na lista oficial (DN-001T3) é carta própria desse volume.
- **Números em 02/12/2026.** 1.540 cartas em **42 sets** (a auditoria contou 41; a Special Combo Sheet, `nrt-dc-s04`, entrou pela #404 no mesmo dia). 1.319 com imagem e 221 sem.
- **Integridade.** Índice de sets igual ao catálogo nos 42 sets; nenhum id repetido; nenhum número repetido dentro do jogo; nenhum arquivo de imagem quebrado ou HTML no lugar de imagem.
- **Por que a auditoria viu contagens misturadas.** Ela viu, por exemplo, "Special Combo Sheet 2 = 5" junto com "Vol. 5 = 42". A página do set lê o chunk novo; a lista de sets lê o `manifest.generated.js`, que fica até 4 h no cache da borda da Cloudflare depois do deploy. `sleevu.app` e `www.sleevu.app` respondem os dois com 200, cada um com o seu cache, e o canonical aponta para `sleevu.app`. Em 02/12, ~1 h depois, os dois já serviam o manifesto novo.

## 2. Cartas adicionadas (10)

| Carta | Id | Set | Raridade | Prova |
|---|---|---|---|---|
| NX-CAM001 うずまきナルト | `nrt-nx-nx-cam001` | Cross 第4章 (`nrt-nx-s21`) | Design Rare | Foto das 4 da campanha com o código; Suruga-ya [デザインレア] |
| NX-CAM002 うちはサスケ | `nrt-nx-nx-cam002` | Cross 第4章 | Design Rare | idem |
| NX-CAM003 はたけカカシ | `nrt-nx-nx-cam003` | Cross 第4章 | Design Rare | idem (LV4, 神威 18000) |
| NX-191 卑留呼 | `nrt-nx-nx-191` | Cross 第4章 | SR (nao-yoshi) | Foto com o código; スーパーアシスト, 嵐遁奥義・嵐鬼龍 16800, ©劇場版 2009 |
| NX-SPII 春野サクラ | `nrt-nx-nx-spii` | Cross 第5章 (`nrt-nx-s23`) | — (sem fonte) | Verso com "NX-SP II"; selo 10TH, como a SP I e a SP III |
| NXP-CD1 うずまきナルト | `nrt-nx-nxp-cd1` | Cross promos (`nrt-nx-s17`) | P | Foto com o código; brinde da 1ª tiragem do CD do 氣志團 "さよなら世界／おまえだったんだ", NOT FOR SALE |
| JF-2010 うちはサスケ | `nrt-nx-jf-2010` | Cross promos | P | Foto com o código; verso com 2 códigos de barras (Sasuke e Itachi) = 1 carta |
| NFP-021 うずまきナルト(疾風伝) | `nrt-nf-nfp-021` | Formation promos (`nrt-nf-s04`) | P | Foto com o código; envelope "Vジャンプ 2月特大号付録DCDカード" (fevereiro de 2009) |
| DN-051T 九尾のナルト (holo do Vol. 3) | `nrt-dc-dn-051t` | Card Battle Vol. 3 (`nrt-dc-s03`) | SR | Lista oficial da Bandai: "3弾（ホロ柄変更再録）" |
| DN-052T はたけカカシ (holo do Vol. 3) | `nrt-dc-dn-052t` | Card Battle Vol. 3 | SR | idem |

"P" é a convenção do catálogo para promo, a mesma das promos da Mission; não é sigla lida na carta. As oito da Formation e da Cross entram pelo snapshot novo `data/vintage/naruto-dc-complemento.json`, que guarda a evidência de cada uma e que o sync lê. Assim o build reproduz o catálogo sem remendo à mão.

## 3. Cartas corrigidas

- **NF-139 デイダラ (Formation 第3章): imagem errada, removida.** A checklist oficial do 第3章 (PDF, captura `20090219110703`) põe na célula da NF-139 a arte da NF-189 干柿鬼鮫 do 第4章. O erro é da própria Bandai, e o recorte de 04/11/2026 copiou. A carta passa a mostrar o marcador de imagem pendente. A captura de 2008 do PDF está truncada no Wayback.
- **Total do set (`setTotal`) recalculado:**
  - Vol. 3 (39 → 41);
  - Cross 第4章 (51 → 54);
  - Cross 第5章 (52 → 53);
  - Cross promos (13 → 15);
  - Formation promos (24 → 25).

  Nenhum nome, número, id ou URL de carta existente mudou. O `lint-catalog` conferiu os 7.712 ids da main e estão todos lá.
- **Conferidos e mantidos:**
  - **NX-190 卑留呼:** está certa. A foto mostra outra carta do Hiruko, com arte, nível e técnica diferentes da NX-191, então não havia conflito: são duas cartas.
  - **NX-CAM004 (黄色い閃光):** está certa, no 第4章.
  - **DMP-012/013:** nome impresso "？？？？？" preservado; a arte é a Minato.
  - **NFM-SP:** uma carta só.
  - **NFP-002/003:** uma carta cada, apesar dos dois códigos (§5).

## 4. Variantes adicionadas

- **DN-051T e DN-052T do Vol. 3**, as de "ホロ柄変更再録". A lista oficial usa a mesma página e imagem da carta do Vol. 2, mas diz na nota que o padrão do holo mudou: é outra impressão. Viram cartas do Vol. 3 com o código da página (`DN-051T`); a da estreia segue no Vol. 2 com o id de sempre. A imagem é a oficial da estreia, porque a Bandai mostra a mesma e o holo não aparece nela.
  - **Regra:** `mudaNaCarta` em `scripts/lib/naruto-datacarddass.mjs`. Nota "柄変更" com a página da original vira carta do volume. O "再録" simples continua sendo a mesma carta.
- Na mesma linha, a #404 (01–02/12) já tinha trazido 173 versões com código e imagem próprios (T2–T8, TJ, TK, TC2, TCb).

## 5. Sets e distribuições

**Sets novos nesta PR:** nenhum. A Special Combo Sheet (`nrt-dc-s04`, 45 cartas) entrou pela #404 no mesmo dia.

**Distribuições que existem, mas que o modelo atual não representa.** Ficam registradas aqui e no CSV como `association_only`, sem carta duplicada:

| Produto | Cartas | Por que não vira carta nova |
|---|---|---|
| Card Battle Vol. 2 — 16 "再録" | DN-001T, 003T, 004T, 008T, 009T, 011T, 012T, 013T, 015T, 017T, 019T, 022T, 038T, 039T, 041T, 044T | A lista oficial dá a página da original, sem mudança: mesma carta física. O hinokunian lista uma 17ª, a DN-043T (自来也 SR), que a lista oficial não tem. Fica como conflito. |
| Mission 疾風伝クリアカードセット | 16 NM normais (NM-001, 005, 009, 011, 013, 035, 037, 043, 044, 050, 063, 064, 082, 085, 121, 123) + as 32 NC | Card Check Box: 1 clear + 1 "通常カード" por envelope. Nada indica impressão diferente. |
| Formation 疾風伝クリアカード2 | 20 NF normais (NF-011, 020, 021, 023, 042, 051, 057, 060, 068, 071, 073, 074, 079, 097, 098, 100, 114, 118, 136, 145) + as 20 NFC | idem |
| Carddass NARUTO 疾風伝 CARD GAME 忍者学校ルール (Starting Booster/Pack) | NM-006, 009, 022, 027, 028, 053, 071, 072, 107 | Máquina: 9 folhas de 3 cartas + 1 grande; pacote: 1 carta. As fotos não mostram se a carta muda; nenhuma prova de impressão própria. |
| Formation 第4章 / 第5章 / 第6章 | NFM-001–003 / NFM-004–005 / NFM-SP | As checklists oficiais contam "全50種" com a carta de missão secreta: o 第6章 tem 49 NF + a NFM-SP. As seis estão no set Top Secret Mission (`nrt-nf-s05`). |
| NFP-002 = DMP-019, NFP-003 = DMP-020 | uma carta cada | O verso traz os dois códigos (foto), e a lista oficial diz "NFP-002(DMP-019)" e fala em "アドバンスバーコード". Catalogadas uma vez, como NFP. |
| Campanha de 100 milhões | NX-CAM001–004 | No set do 第4章 (Card Check Box: 第4章 全57 = NX-142–191 + CAM×4 + SP×3). |
| Narutimate Guide 巻ノ二 | DN-172T (Card Check Box) e DNP-030J (lista oficial) | A DN-172 tem arte diferente da DNP-030J. Não há prova de que a do guia seja outra impressão; a DN-172 fica no Vol. 7. |

**Proposta de modelo (não executada; precisa da sua aprovação).** Um arquivo `data/vintage/naruto-dc-distribuicoes.json` com `{produto, setId, cartaId, tipo: "reedição idêntica" | "brinde" | "folha"}`, e uma seção "Também saiu neste produto" na página do set. A seção mostraria a carta existente (mesmo id, mesma coleção) sem contar no total do set.

- **Impacto:** nenhum id ou URL muda, e a coleção do usuário fica como está.
- **Custo:** um campo no chunk do set e um bloco na página.

## 6. Imagens

- **Adicionadas:**
  - DN-051T e DN-052T usam a imagem oficial da estreia, sem arquivo novo (+2 cartas com imagem).
  - As oito da Formation e da Cross entram **sem imagem**. As fotos do Mercari são de vendedores, serviram só de prova e nenhuma foi copiada.
- **Removida:** `nrt-nf-nf-139.webp` (`image_wrong`).
- **Qualidade baixa:** NM-187 (Mission 第4章). A carta é a certa, mas o reflexo do holo deixou a imagem quase ilegível (`image_low_quality`).
- **Como foram conferidas:**
  - **Automático:** arquivo existe e abre como imagem; formato e dimensões; hash exato e hash perceptual (dHash) entre cartas diferentes. A única cópia exata foi a NF-139 × NF-189. Os pares "próximos" restantes são moldura igual com arte diferente. A NA-003 tem a arte da DN-062, mas é promo legítima da Namco, com código próprio.
  - **À mão:** as ~820 imagens fora do Card Battle (Mission, Formation, Cross), numa folha de contato com número e nome do catálogo. O único personagem errado foi o da NF-139.
  - **Card Battle:** as imagens são as GIFs oficiais da lista da Bandai, ligadas pelo código da página.
- **Sem imagem (230 cartas, `image_missing`):** a contagem por set está na tabela da §7 (coluna "com imagem"). As maiores lacunas são Cross 第4章 (32 de 53), Mission Clear Cards (27), folha de 4 (22), Mission 第4章 (21), Cross 第3章 (19) e Clear Cards 2 (19).
  - **Direitos:** as fotos de anúncio do Suruga-ya já são aceitas pelo Fernando no Data Carddass (#397), mas o site barra robô. As do Mercari ficam `image_rights_pending`.

## 7. Contagem anterior e atual de cada set

"Antes" e "depois" no formato *cartas catalogadas / setTotal*. O setTotal do capítulo da Cross conta a faixa oficial inteira, de propósito (`totalDoSet`), então a NX-172, que existe mas não tem identidade, segue contada.

| Set (`setId`) | Antes | Depois | Com imagem | Nota |
|---|---:|---:|---:|---|
| Card Battle Vol. 1 (`nrt-dc-s01`) | 50/50 | 50/50 | 50 | |
| Card Battle Vol. 2 (`s02`) | 25/25 | 25/25 | 25 | 16 reedições idênticas: §5 |
| Card Battle Vol. 3 (`s03`) | 39/39 | **41/41** | 41 | + DN-051T, DN-052T |
| Special Combo Sheet (`s04`) | 45/45 | 45/45 | 45 | sem raridade (sem fonte) |
| Card Battle Vol. 4 (`s05`) | 41/41 | 41/41 | 41 | |
| Card Battle Vol. 5 (`s06`) | 42/42 | 42/42 | 42 | 28 estreias + 14 versões |
| Special Combo Sheet 2 (`s07`) | 45/45 | 45/45 | 45 | 5 estreias + 40 versões |
| Card Battle Vol. 6 (`s08`) | 43/43 | 43/43 | 43 | |
| Card Battle Vol. 7 (`s09`) | 42/42 | 42/42 | 42 | 37 + DN-172T (guia) + 4 versões |
| Card Battle Vol. 8 SP! (`s10`) | 50/50 | 50/50 | 50 | |
| Card Battle promos (`s17`) | 36/36 | 36/36 | 36 | lista oficial inteira |
| Mission 第1章 (`s11`) | 50/50 | 50/50 | 33 | |
| Mission 第2章 (`s12`) | 42/42 | 42/42 | 42 | |
| Mission 第3章 (`s13`) | 44/44 | 44/44 | 44 | |
| Mission 第4章 (`s14`) | 51/51 | 51/51 | 30 | NM-187 com imagem ruim |
| Mission 特別任務の章 (`s15`) | 50/50 | 50/50 | 34 | |
| Mission promos (`s16`) | 22/22 | 22/22 | 8 | lista oficial inteira (DMP-000–018, 000J/S, CAN-001) |
| Mission Clear Cards (`s18`) | 32/32 | 32/32 | 5 | + 16 NM: §5 |
| Formation 第1章 (`nrt-nf-s01`) | 50/50 | 50/50 | 50 | |
| Formation 第2章 (`s06`) | 50/50 | 50/50 | 50 | |
| Formation 第3章 (`s10`) | 50/50 | 50/50 | **49** | NF-139 sem a imagem errada |
| Formation 第4章 (`s28`) | 47/47 | 47/47 | 47 | + NFM-001–003 no `s05` |
| Formation 第5章 (`s07`) | 48/48 | 48/48 | 48 | + NFM-004/005 no `s05` |
| Formation 第6章 (`s13`) | 49/49 | 49/49 | 49 | "全50種" = 49 + NFM-SP (checklist oficial) |
| Formation 第7章 (`s08`) | 50/50 | 50/50 | 50 | checklist oficial: 全50種, NF-295–344 |
| Formation 出撃！フォーマンセルシート (`s03`) | 22/22 | 22/22 | 0 | |
| Formation 極秘任務 (`s05`) | 6/6 | 6/6 | 6 | |
| Formation Pocket File Dass (`s26`) | 3/3 | 3/3 | 0 | |
| Formation Clear Cards 2 (`s27`) | 20/20 | 20/20 | 1 | + 20 NF: §5 |
| V Jump Card Festa 2008 (`s12`) | 1/1 | 1/1 | 0 | |
| Formation promos (`s04`) | 24/24 | **25/25** | 10 | + NFP-021 |
| Cross 第1章 (`nrt-nx-s18`) | 50/50 | 50/50 | 50 | |
| Cross 第2章 (`s14`) | 50/50 | 50/50 | 50 | |
| Cross 第3章 (`s15`) | 41/41 | 41/41 | 22 | |
| Cross 第4章 (`s21`) | 49/51 | **53/54** | 21 | + NX-CAM001–003, NX-191; falta a NX-172 |
| Cross 第5章 (`s23`) | 52/52 | **53/53** | 51 | + NX-SPII |
| Cross 第6章 (`s24`) | 52/52 | 52/52 | 52 | |
| Cross 第7章 (`s25`) | 51/51 | 51/51 | 51 | |
| Cross Pocket File Dass (`s19`) | 8/8 | 8/8 | 0 | |
| Cross McDonald's (`s16`) | 4/4 | 4/4 | 0 | |
| V Jump Card Festa 2009 (`s22`) | 1/1 | 1/1 | 0 | |
| Cross promos (`s17`) | 13/13 | **15/15** | 7 | + NXP-CD1, JF-2010 |
| **Total** | **1.540** | **1.550** | **1.320** | era 1.319 |

## 8. Problemas ainda não resolvidos

**Lacunas de catálogo:**
- **NX-172 (Cross 第4章).** O Card Check Box conta o capítulo com 57 tipos, então ela existe. Nenhuma lista, anúncio ou foto mostra qual carta é, e não foi inventada.
- **Vol. 2 DN-043T.** O hinokunian a lista como 17ª reedição; a lista oficial da Bandai, não. É um conflito entre fontes, e de qualquer forma uma reedição não viraria carta nova.
- **NFM-SP.** O Suruga-ya anuncia a carta como N e como R; o catálogo mostra R. Não há prova de duas impressões: a checklist oficial do 第6章 traz uma carta só, e um vendedor a chama de "大会プロモ".
- **Cross SP (SP I–III).** O Suruga-ya põe no 第5章 e o Card Check Box no 第4章. Mantive no 第5章, como estava. As três têm o selo "10TH" do 10周年SP弾.
  - **Raridade:** a SP I é "P" e a SP III "SR" no Suruga-ya; a SP II fica sem.
  - **Distribuição:** só a da NXP-SP1 (= NXP-SPI) é conhecida, brinde do Weekly Shonen Jump nº 35 de 2009 (anúncio).
- **Mission 第4章 "51種類＋α"** (Card Check Box). O "+α" não foi identificado.
- **Card Battle — 忍ジャンケンガード.** É a carta grande das folhas combo e da ナルティメットコンボシート; não tem código. A carta do "Carddass NARUTO CARD GAME" que vem na folha 2 é de outro jogo. Nenhuma entrou.

**Metadados que pedem decisão sua:**
- **Sufixo T do Card Battle.** O código impresso é `DN-014T`: está no verso da carta de teste de locação (foto) e é como escrevem a Bandai, o Card Check Box e o hinokunian. As 249 estreias do catálogo estão como `DN-014`, sem o T, porque a fonte antiga (noihjp) não o trazia.
  - **Por que não corrigi:** trocar o número muda o endereço de 249 cartas. Fica como proposta: número com T, 301 dos endereços velhos e busca pelos dois.
- **Minato.** A DMP-012/013 e a NFP-004 trazem "？？？？？" impresso. A arte da DMP-012/013 é a Minato, e a lista oficial liga a NFP-004 a 四代目火影 (arco 黄色い閃光編).
  - **Proposta:** um apelido de busca "minato" na tabela de apelidos (`functions/_lib/apelidos-jp.js`). Ela não tem a Minato hoje, nem para a 黄色い閃光 da Cross, e vale para todos os jogos do Naruto, por isso não mexi.
- **Busca por DMP-019/020.** Hoje só NFP-002/003 acham a carta. Proposta: apelido com o código Mission.
- **Raridade vazia em promos:** NFP-002, 003 e 004 (as outras NFP têm P ou Silver Holo); 124 versões do Card Battle, sem fonte (ROADMAP).
- **Domínio.** `www.sleevu.app` responde 200 com cache próprio em vez de redirecionar para `sleevu.app`. Sugestão: regra de redirecionamento 301 na Cloudflare (fora do repo) e os secrets de purga (`CF_ZONE_ID`/`CF_PURGE_TOKEN`), que seguem pendentes.

**Achados da P3, sem decisão de escopo:**
- **Teste de locação (ロケテスト).** Carta 砂瀑の我愛羅 com a frente num layout diferente do vendido e "DN-014T" no verso; um vendedor anuncia também uma "ロケテスト 海外版" lacrada.
- **Amostras.** "SAMPLE ナルティメットSP!(第8弾)" impresso na carta (奈良シカマル; outro anúncio traz うずまきナルト), e uma "うちはイタチ サンプルカード".
- **"データカードダス ナルティメットミッション オリジナルスペシャルカード".** Três cartas com envelope (サスケ 千鳥 5800, 我愛羅 砂瀑送葬 4600, シカマル 影真似の術 5700), sem código visível. Podem ser DMP já catalogadas.
- **あたりカード** das campanhas da Mission 第1章 e da Formation 第5章: eram trocadas pela CAN-001 e pela NFP-019, ambas no catálogo. A carta "あたり" em si é um vale, não carta de jogo.
- **Decisão pendente:** se teste de locação e amostra entram no catálogo, e como (set "Outros" ou variante marcada). Nenhuma entrou.

**Fontes que não abriram:**
- Arquivo de códigos de barras do nao-yoshi (`article/387083772`): 403 no curl e no navegador, sem captura no Wayback.
- Checklists PDF da Cross 第3/4章: nunca arquivados.
- Captura de 2008 da checklist da Formation 第3章: truncada.

## 9. Fontes e evidências

| Fonte | O que deu | Consulta |
|---|---|---|
| Lista oficial do Card Battle — `carddas.com/datacarddas/naruto/cardlist/index.shtml` (Wayback `20090730032032`) | As dez seções, 440 linhas, com a nota de cada volta ("ホロ柄変更再録") | snapshot de 01/12 |
| Checklists oficiais da Formation — `fudanin.com/formation/pdf/cardchecklist_nf_{3rd,4th,6th,7th}.pdf` (Wayback `20090219110703`, `20090219110302`, `20090219110529`, `20090206055115`) | "全50種" por capítulo; NFM-SP no 第6章; NF-295 no 第7章; erro da NF-139 | 02/12 |
| Promos oficiais da Formation — `fudanin.com/formation/cardlist/prom.php` (Wayback `20090125223957`) | "NFP-002(DMP-019)", "NFP-003(DMP-020)", アドバンスバーコード; NFP-004 ↔ 四代目火影 | 02/12 |
| Card Check Box — `cardcheckbox.com` (Card Battle, Mission, Formation, Cross) | Composição de cada produto; Cross 第4章 全57; clear cards; 忍者学校ルール; guia 巻ノ二 | 01/12 |
| hinokunian — `hinokunian.konohashigure.com/cardbattle2.html` | Raridade do Vol. 2; a 17ª reedição (DN-043T) | cache de 01/12 |
| nao-yoshi (Wayback) | NX-191 SR (pelo `naruto-dc-raridade.json`) | snapshot |
| Suruga-ya (snapshots `naruto-dc-suruga.json` e `naruto-dc-raridade.json`) | CAM001–004 [デザインレア]; SP I/SP III no 第5章; NFM-SP N e R | snapshot |
| Mercari — `m44399774245`, `m47859663196` | NX-CAM001–004, código legível | 01/12 |
| Mercari — `m84174648110` / `m61514374125` | NX-191 e NX-190, duas cartas do 卑留呼 | 01/12 |
| Mercari — `m91346018666` | NX-SP I, II (春野サクラ, verso) e III | 01/12 |
| Mercari — `m59572573655`, `m54594290763` | NFP-021 e o envelope da V Jump de 02/2009 | 01/12 |
| Mercari — `m36982311877` | JF-2010, frente e verso com dois códigos de barras | 01/12 |
| Mercari — `m80171506856` | Verso "NFP-002 / DMP-019" | 01/12 |
| Mercari — `m59519180214` | NXP-CD1 + o CD do 氣志團 | 01/12 |
| Mercari — `m93340045903` | NXP-SP1 = brinde do Weekly Shonen Jump nº 35 | 01/12 |
| Mercari — `m80782181581`, `m20139676827`, `m42320888168`, `m61906139008` | Teste de locação (DN-014T no verso), SAMPLE do 第8弾, オリジナルスペシャルカード, "NFM-SP 大会プロモ" | 02/12 |
| Produção — `sleevu.app` e `www.sleevu.app` | Manifesto com `max-age=14400`, cache por host, canonical para o apex | 02/12 |

Anúncio é pista, não prova de autenticidade: só contou quando a foto mostra o código (ou o nome e o código no verso) legível. Nenhuma foto foi baixada ou republicada; foram vistas no navegador.

## 10. Testes executados

- **Testes do Naruto** (`tests/naruto-dc-oficial`, `naruto-datacarddass`, `naruto-dc-capitulos`, `naruto-dc-raridade`, `scan-cobertura`): 81/81 passam. Novos:
  - `volume inteiro: holo trocado com a página da original vira carta do volume`;
  - `complemento da auditoria: cada carta no catálogo, no set certo, sem imagem e com a prova` (inclui NX-190 ≠ NX-191, 第4章 com 53/54 e as três SP juntas);
  - `imagem errada da checklist: a NF-139 fica sem a arte da NF-189`;
  - o teste do catálogo do Card Battle passou a exigir o Vol. 3 com 41.
- **Pipeline:** `sync-naruto-datacarddass --no-fetch` + `sync-naruto-dc-cross-formation` + `translate-naruto-names` reproduzem o `cards.js` carta a carta (antes das mudanças: 0 diferenças em 7.712). O arquivo versionado é um patch mínimo sobre o da main: ordem preservada, só as 10 novas, 178 `setTotal` e a imagem da NF-139. Índices (`indexes.js`, `indexes-sets.json`) conferidos com `buildSetIndexes`.
- **Integridade:** `lint-catalog.mjs` OK (7.712 ids da main presentes); ids e números únicos nos 1.550; índice igual ao catálogo nos 42 sets.
- **CI completo em cópia com LF:** `node --test tests/*.test.mjs`, `check.mjs`, `check-mobile.mjs` (resultado na descrição da PR).
- **Tela, servidor local:** a lista de Sets do Data Carddass mostra o Vol. 3 com 41. A página do Vol. 3 traz a DN-051T e a DN-052T (Super Rare, imagem oficial) na ordem da lista. A do Cross 第4章 mostra 53 cartas, com a NX-191 (Super Rare) e as NX-CAM001–003 (Design Rare) com o marcador de imagem pendente.

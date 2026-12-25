# Narutimate Mission (2007) — auditoria de imagens e metadados

**Data:** 02/12/2026 · **Base:** `origin/main` em `fff35c48` · **Escopo:** os sete sets do 究極任務 ナルティメットミッション no Sleevu: 第1章 a 第4章, 特別任務の章, promos e 疾風クリアカード (`nrt-dc-s11` a `s16` e `s18`, 291 cartas).

Uma linha por carta, com a lista oficial inteira, o antes e o depois do catálogo, a origem da imagem e as evidências: [`naruto-mission-auditoria-2026-12.csv`](naruto-mission-auditoria-2026-12.csv).

**Atualização de 24/12/2026.** As quatro cartas que este relatório deixa sem imagem (NM-023, NM-188, DMP-011 e DMP-014) ganharam foto de anúncio: 291 de 291. Procedência em `data/vintage/imagens-lojas.json`.

**Resumo.**

- **Cartas:** 291 na lista oficial, 291 no catálogo, no mesmo set e com o mesmo número. Nenhuma faltando, nenhuma sobrando. Nenhum id mudou.
- **Nomes:** 6 corrigidos pela Bandai. O site de fã de onde vinha o nome punha o personagem do segundo código de barras entre colchetes. As outras 285 já batiam.
- **Imagens:** 196 → 287 de 291. Nenhuma imagem errada nas 196 que existiam: cada uma foi conferida contra a foto da Narutoya ou contra o golpe especial e o ataque da lista oficial. Entram as três DMP-000 (imagem oficial, a mesma carta da DNP-030) e 88 fotos do Suruga-ya pela regra de 28/11, só em carta sem imagem. Cada foto foi conferida pelo que está impresso na carta contra a lista oficial e a página de detalhe da Bandai. O 第4章 e o 疾風クリアカード ficam completos.
- **Sem imagem:** 4 cartas (NM-023, NM-188, DMP-011, DMP-014). A loja tem o produto, mas sem foto. A Narutoya tem foto de duas delas (NM-023 e NM-188), mas o termo do site proíbe reuso sem autorização.
- **Raridade:** a lista oficial não traz raridade. Das 291, 47 seguem sem: 15 NM e as 32 NC. Nenhuma fonte cobre as 45 restantes, e em duas as fontes discordam.
- **Deploy:** nada foi publicado. As mudanças estão numa PR.

---

## 1. Fontes

| Fonte | O que dá | Como foi lida | Uso |
|---|---|---|---|
| **Lista oficial da Bandai** (carddas.com, fora do ar) | número, nome, nível e nome da missão, 収録 (capítulo ou como se ganhava), 奥義 e ataque, 口寄せ, 分類, 特殊効果, e o mesmo da Ｗ | Wayback, captura de 07/07/2011 de cada uma das 7 páginas (`cardlist`, `cardlist2`, `cardlist3`, `cardlist4`, `tokunin`, `promocard`, `cardlist_cc`) | **Fonte primária.** Vai inteira para `data/vintage/naruto-dc-oficial.json` (parte `mission`) |
| **Páginas de detalhe da Bandai** (`pop_card.php`, `carddata/*_n.html`) | ataque, defesa e vida de cada carta; o endereço da imagem oficial | Wayback, as 291 baixadas | No CSV (colunas `ataque`, `defesa`, `vida`). A imagem oficial (`carddata/NM-xxx.gif`) só foi arquivada para a NM-202 |
| **Narutoya** (naruto-card.jp, arquivo de fotos) | 230 fotos, 10 páginas | Navegador (o site barra acesso automático) | **Só referência.** Comparação de arte e mapa de quais cartas têm foto (§6) |
| **nao-yoshi** (blog, post 387083049) | raridade | Wayback, captura `20260316184526`, já usada no catálogo | Raridade (já aplicada antes desta auditoria) |
| **Suruga-ya** (loja) | foto e raridade do anúncio | CDN `cdn.suruga-ya.jp/database/pics/game/<código>.jpg`. O código do produto vem do anúncio da loja deles no Yahoo (5 cartas) e da ordem dos códigos da loja, que segue o número da carta (83) | Foto, nas cartas sem imagem (regra de 28/11), cada uma conferida pelo impresso (§6) |
| **Mercari, Yahoo!オークション, PayPayフリマ** | fotos de vendedores | Busca pelo código | **Só evidência.** Nenhuma foto copiada |

## 2. Metadados: lista oficial × catálogo

**Contagem.** Igual em todos os sets:

| Set | Lista oficial | Catálogo |
|---|---:|---:|
| 第1章 (`s11`) | 50 | 50 |
| 第2章 (`s12`) | 42 | 42 |
| 第3章 (`s13`) | 44 | 44 |
| 第4章 (`s14`) | 51 | 51 |
| 特別任務の章 (`s15`) | 50 | 50 |
| Promos (`s16`) | 22 | 22 |
| 疾風クリアカード (`s18`) | 32 | 32 |
| **Total** | **291** | **291** |

**Nomes.** 285 iguais letra a letra. As promos e as NC já vinham da lista oficial; nas NM, 231 de 237 batiam. As seis diferentes:

| Carta | Antes (catálogo) | Lista oficial (agora) | O que era o colchete |
|---|---|---|---|
| NM-188 | うちはサスケ　【うちはサスケ】 / Sasuke Uchiha [Sasuke Uchiha] | うちはサスケ / Sasuke Uchiha | Ｗ: うちはサスケ(疾風伝) |
| NM-199 | 日向ネジ　【テンテン】 / Neji Hyuga [Tenten] | 日向ネジ / Neji Hyuga | Ｗ: テンテン(疾風伝) |
| NM-205 | テンテン　【ロック・リー】 / Tenten [Rock Lee] | テンテン / Tenten | Ｗ: ロック・リー(疾風伝) |
| NM-207 | 山中いの　【春野サクラ】 / Ino Yamanaka [Sakura Haruno] | 山中いの / Ino Yamanaka | Ｗ: 春野サクラ(疾風伝) |
| NM-216 | うちはイタチ　【デイダラ】 / Itachi Uchiha [Deidara] | うちはイタチ / Itachi Uchiha | Ｗ: デイダラ |
| NM-217 | 干柿鬼鮫　【サソリ】 / Kisame Hoshigaki [Sasori] | 干柿鬼鮫 / Kisame Hoshigaki | Ｗ: サソリ |

- **Por que mudou:** o nome das NM vinha do noihjp (site de fã). Em 6 das 40 NM com a Ｗ, ele junta ao nome o personagem da Ｗ, sem regra que se veja. A Ｗ é o segundo código de barras da **mesma carta física**, que só vale como suporte (na Mission ou na Formation) e às vezes traz outro personagem. Não é outra impressão. A Bandai chama a carta pelo personagem principal, e o pedido manda priorizar a Bandai.
- **Efeito na busca:** o apelido de busca sai do nome. Quem buscava "tenten" achava a NM-199 e agora não acha. Fica igual às outras 34 NM com Ｗ, que nunca acharam pelo personagem da Ｗ. O personagem da Ｗ de cada carta está no snapshot (`verso`) e no CSV, se um dia a busca quiser usá-lo.
- **DMP-012 e DMP-013:** a lista oficial dá "？？？？？" como nome (brinde de revista com o personagem escondido). O catálogo já usava esse nome e continua usando.
- **Como ficou no código:** o sync da Mission (`scripts/sync-naruto-datacarddass.mjs`) pega o nome das NM da lista oficial (`mission` no snapshot). Do noihjp continuam vindo o número e o capítulo de estreia. Número fora da lista oficial manteria o nome do noihjp (não acontece hoje).

**Habilidades e atributos.** O catálogo não tem campo para 奥義, ataque, 口寄せ, 分類, efeito ou para os números de ataque, defesa e vida, então não havia o que divergir. A lista oficial inteira, com a Ｗ de cada carta, fica no snapshot e no CSV. Das 291, 81 têm Ｗ. As NC-025 a NC-032 são só de suporte: a Bandai não dá nível, missão, defesa nem vida delas.

**Personagens.** Conferidos pelo nome oficial (acima) e, nas cartas com imagem, pela arte (§6).

## 3. Raridade

A lista oficial **não** tem raridade. O catálogo usa o nao-yoshi e os anúncios do Suruga-ya, aplicados antes desta auditoria (`scripts/naruto-dc-raridade.mjs`). Nada mudou aqui.

| Situação | Cartas |
|---|---|
| Com raridade | 244 (todas as NM dos capítulos 1–3, 44 do 第4章, 42 do 特別任務, as 22 promos com "P") |
| Sem fonte nenhuma | NM-139, 151, 167, 171, 187, 188, 189, 191, 207, 218, 221, 222, 236 |
| Fontes discordando (fica sem) | NM-144 e NM-180: Suruga-ya diz N, o nao-yoshi diz R |
| Clear cards | NC-001 a NC-032: nenhuma fonte dá raridade |

- **Raridades especiais:** NM-187 é a 九尾レア do folheto oficial do 第4章 (o nao-yoshi a chama de "SC"), e o nao-yoshi marca a NM-188 como "呪印". Nenhuma das duas está no vocabulário do catálogo (N, R, SR, UR, NR…), então as duas seguem sem raridade.
- A "ナルティメットレア" do Suruga-ya só aparece na NM-196, que já tem NR pelo nao-yoshi.

## 4. Variantes e distribuições

| Caso | O que é | Tratamento |
|---|---|---|
| **A Ｗ (白)** em 81 cartas | Segundo código de barras da mesma carta, só de suporte; às vezes outro personagem (NM-199: ネジ e テンテン) | Uma carta. Os colchetes saíram dos nomes (§2) |
| **DMP-000 / 000J / 000S = DNP-030 / 030J / 030S** | Mesma carta física, com o código da Mission e o do Card Battle. Mesma distribuição: Jump Festa 2007 e torneios de 2007; 4連勝 da Jump Festa; brinde do guia ナルティメットガイド 巻之二. A imagem oficial da DNP-030 é a carta no layout da Mission, com o 影分身の術 2500, o 対ネジ e os números 1600/100/1800, que são os da DMP-000 na lista e na página de detalhe. Anúncios dão os dois códigos para uma carta só (Yahoo `x1254499498`, PayPayフリマ `z629359248`) | As duas seguem no catálogo, cada uma no set em que a Bandai a lista (ids preservados). As DMP-000 ganham a imagem da DNP-030 correspondente (§6). Unir as duas numa carta só mexeria em id e coleção: não foi feito |
| **DMP-000J e DMP-000S** | Cartas próprias: código próprio, distribuição própria e arte própria (imagens diferentes) | Já eram cartas separadas |
| **Clear card set** (`cardlist_cc`) | A página lista as 32 NC e relista 16 NM dos capítulos (NM-001, 005, 009, 011, 013, 035, 037, 043, 044, 050, 063, 064, 082, 085, 121, 123) como "自販機". Os dados batem com os dos capítulos; muda só a grafia ("Lv3"/"3", "全て"/"すべて") | Mesma carta, sem duplicar (como na auditoria anterior). **Dúvida:** a página do clear card lista a NM-123 sem a Ｗ; a do 第3章 dá a Ｗ テマリ(疾風伝). Sem foto da versão do 自販機, não dá para dizer se é outra impressão |
| **Promos** | 22 na lista oficial (DMP-000–018, 000J, 000S, CAN-001), com como se ganhava | Todas no catálogo. A distribuição de cada uma está no CSV (`recolhido`) |

## 5. Contagem de imagens por set

"Com foto na Narutoya" é só referência: essas fotos não podem ser usadas (§7).

| Set | Cartas | Com imagem antes | Com imagem depois | Sem imagem depois | Sem imagem, com foto na Narutoya |
|---|---:|---:|---:|---:|---:|
| 第1章 (`s11`) | 50 | 33 | 49 | 1 | 1 |
| 第2章 (`s12`) | 42 | 42 | 42 | 0 | 0 |
| 第3章 (`s13`) | 44 | 44 | 44 | 0 | 0 |
| 第4章 (`s14`) | 51 | 30 | 51 | 0 | 0 |
| 特別任務の章 (`s15`) | 50 | 34 | 49 | 1 | 1 |
| Promos (`s16`) | 22 | 8 | 20 | 2 | 0 |
| 疾風クリアカード (`s18`) | 32 | 5 | 32 | 0 | 0 |
| **Total** | **291** | **196** | **287** | **4** | **2** |

## 6. Imagens

**Conferência das 196 que existiam.**

- **Origem:** 87 dos folhetos oficiais da máquina (第2章 e 第3章 inteiros e a NM-187); 105 fotos do Suruga-ya (#397, 28/11); a NM-202, imagem oficial da lista; e três curadas do dono (NM-003, NM-016, CAN-001). A origem de cada uma está no CSV.
- **Contra a Narutoya:** 160 das 196 têm foto lá. Comparadas lado a lado, página por página, todas com a mesma arte e o mesmo personagem.
- **As outras 36:** conferidas pelo recorte do painel de baixo de cada imagem (nome, 奥義 e ataque) contra a lista oficial. Todas batem.
- **Errada:** nenhuma.
- **Qualidade baixa:** NM-187 (九尾レア, 170×247, do folheto do 第4章, com o reflexo do holo). A carta é a certa. Ela já tem imagem, então a regra do Suruga-ya não a cobre. O Suruga-ya tem foto dela (g8904075, conferida na mesma folha), mas foto de loja não troca imagem oficial. Um scan de verdade a substituiria pela regra do `-v2`.

**Adicionadas.**

- **DMP-000, DMP-000J e DMP-000S:** cópia da imagem oficial da DNP-030, 030J e 030S (lista da Bandai do Card Battle no Wayback, 185×269), pelo §4. Arquivo próprio com o id da DMP, igual byte a byte ao da DNP.
- **88 fotos do Suruga-ya**, pela regra de 28/11: só carta sem imagem nenhuma, receita do 術-211 (63:88 na largura que veio, no máximo 640, cantos dos scans, webp). Por set: 第1章 16, 第4章 21, 特別任務の章 15, promos 9, NC 27. Código e foto de cada uma no CSV (`codigo_suruga`, `origem_imagem`).
  - **Como o código foi achado.** A leitura da categoria em 28/11 (#397) só via o que estava à venda. Dois caminhos novos:
    - *O anúncio do 駿河屋 ヤフー店*, aberto ou encerrado, traz o código do produto no HTML (`shoppingItemCode`). Deu 5 cartas: NM-174, NM-207, NC-007, NC-010 e NC-014.
    - *A ordem dos códigos.* As 105 fotos do #397 (casadas pelo título do anúncio) caem em códigos que seguem o número da carta. Isso foi medido por hash de imagem (dHash), com distância de 0 a 13 em 768 entre a foto do catálogo e a do código: g8903888 + n = NM-n (NM-001 a NM-187), g8904075 + n = NC-n, g8904127 + n = DMP-n, e gg594246–gg594289 no 特別任務の章, com saltos. Os cinco códigos do Yahoo caem exatamente onde a ordem diz. Os buracos do #397 também: a NM-023 e a NM-035, que em 28/11 tinham anúncio sem foto, dão 404 no CDN na posição delas.
  - **A ordem é só pista; vale o impresso.** As 88 foram conferidas numa folha de contato, carta a carta: nome, 奥義 e ataque, efeito, a Ｗ, e os três números (攻撃/防御/体力) da página de detalhe da Bandai. Os números decidem quando o golpe se repete: a NM-189 (ナルト連弾 4000, 防御 1800) e a NC-001 (o mesmo golpe, 防御 1900) só se separam por eles. Assim foram identificadas as fotos fora da ordem: NM-189, 190 e 191 (gg594246–248), NM-194 (gg594250) e NM-228 (gg594281).
  - **Dois produtos para o mesmo número.** NM-001, 005, 011 e DMP-015 têm um segundo código (g8904108, 109, 111 e 126). Lado a lado, as fotos mostram a mesma impressão; ficou a do código da ordem. A NM-035 e a NM-044 só têm foto no segundo código (g8904113 e g8904116), conferida do mesmo jeito. Em 28/11, a régua da raridade escolhia entre anúncios pelo título. Aqui não há título, e a foto é a mesma carta.
  - Os códigos vizinhos que não são da Mission (Formation em g8903875–888; outra coisa de g8904146 em diante) ficaram de fora.

**Permissões (pedido 10).**

| Fonte | Situação | Decisão |
|---|---|---|
| Bandai (lista, folhetos, imagens no Wayback) | Material oficial do fabricante, preservado pelo Wayback; o site usa desde 04/11 | Usado (DMP-000) |
| Suruga-ya | Foto de anúncio, sem licença e sem marca d'água. O Fernando decidiu em 28/11/2026 usá-la nas cartas do arcade **sem imagem nenhuma**; um scan de verdade substitui | Usado só nas cartas sem imagem (§6). Nenhuma imagem oficial foi trocada por foto de loja |
| Narutoya | A página de termos do site proíbe reutilizar as fotos e incorporá-las em base de dados sem autorização; o pedido é pelo LINE oficial deles | **Não usado.** Serviu de referência. Pedir permissão é com você |
| Mercari, Yahoo!オークション, PayPayフリマ | Fotos dos vendedores, sem licença | **Não usado.** Só evidência (URLs no CSV) |

**Coleta (pedido 7).**

- **Narutoya:** 10 páginas, 230 fotos, todas mapeadas para o código; nenhuma fora da lista oficial.
- **Mercari:** busca pelo código das 25 cartas sem imagem e sem foto na Narutoya. Achou anúncio de 17: NM-006, 020, 024, 138, 171, 183, 221 e DMP-001, 004, 005, 006, 008, 009, 010, 011, 014, 015.
- **Yahoo!オークション e PayPayフリマ:** abertos e encerrados, pelo código, das 92 que faltavam depois das DMP-000. Anúncio de 33 delas; 5 do 駿河屋 ヤフー店, com o código do produto (acima). Os de vendedores ficam como evidência (`referencias_yahoo` no CSV).
- **Rakuten (loja do Suruga-ya):** busca pelo código das 90 sem imagem. Só a NM-023 aparece, anunciada sem foto ("no_photo"); várias consultas deram 503.
- **Suruga-ya:** o site pede verificação de navegador (Cloudflare Turnstile), que não foi contornada; o site não foi lido. As fotos vêm do CDN pelo código do produto, uma a cada segundo. O código sai do anúncio no Yahoo e da ordem dos códigos (acima).

## 7. O que fica sem resolver

- **4 cartas sem imagem:** NM-023, NM-188, DMP-011 e DMP-014. O Suruga-ya tem o produto (o código na posição de cada uma existe), mas sem foto. A NM-023 e a NM-188 têm foto na Narutoya; a DMP-011 e a DMP-014 têm anúncio no Mercari e no Yahoo (só evidência).
- **Raridade de 47 cartas** (§3). Ficam sem por falta de fonte; nenhuma foi inventada.
- **NM-187:** imagem de baixa qualidade (§6).
- **NM-123 no clear card set:** lista sem a Ｗ (§4).
- **DMP-000 × DNP-030:** a mesma carta em dois sets. O modelo atual não tem "mesma carta em dois produtos"; a proposta da auditoria anterior (`naruto-dc-distribuicoes.json`) resolveria. Precisa da sua aprovação.
- **Imagem oficial da Bandai** (`carddata/NM-xxx.gif`): o Wayback só guardou a NM-202. Se aparecer outra cópia do site, ela substitui as fotos de loja.

## 8. Testes

- `node --test tests/*.test.mjs`
- `node scripts/check.mjs`
- `node scripts/check-mobile.mjs`
- Novos testes em `tests/naruto-dc-oficial.test.mjs`:
  - o leitor da lista da Mission (carta com Ｗ vira uma linha, carta só de suporte sem nível, rodapé fora);
  - o snapshot com as 291 cartas no set certo e o nome do catálogo igual ao da Bandai em todas;
  - as DMP-000 com a imagem da DNP-030 e as duas cartas mantidas;
  - 287 de 291 com imagem, cada imagem com o arquivo, e só as quatro sem foto na loja sem imagem.

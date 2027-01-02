# Backend — o que existe hoje

O site é **local-first e estático** (Cloudflare Pages). O backend é uma camada
**opcional**: quem não cria conta continua com tudo no `localStorage`, e nenhum
recurso do app depende de login. São três peças independentes:

1. **Supabase** — Auth, Postgres e RLS: conta, sync da coleção, perfil público,
   decks publicados, contadores, push e analytics.
2. **Cloudflare Pages Functions** — API na borda (`functions/`): busca em D1,
   "só as minhas cartas" e o Open Graph do perfil público.
3. **Build-time** — preços e catálogo entram no site como arquivo estático,
   gerados pelo GitHub Actions. Nenhum preço é servido por backend em runtime.

O SQL novo é versionado em [`supabase/migrations/`](../supabase/migrations/) —
o repo é a fonte da verdade, o SQL Editor é só o meio de aplicar. Ver o
[README de lá](../supabase/migrations/README.md) pro que está aplicado.

Projeto: `dlnalopazitfdgnmdguu`. As chaves do front (URL + publishable) são
públicas por design — quem protege é a RLS.

---

## 1. Supabase

### Tabelas

| Tabela | O que guarda | Leitura |
|---|---|---|
| `collections` | PK (`user_id`, `game`); `data` jsonb = o "save" daquele jogo | só o dono |
| `profiles` | identidade e preferências: `handle`, `display_name`, `is_public`, `show_values`, `is_admin` | só o dono |
| `public_profiles` | payload **curado** do perfil público: coleção + vendas (+ preços se `show_values`) | pontual, via RPC |
| `shares` | links publicados: `kind` ∈ {collection, binder, deck} | pública (colunas liberadas) |
| `card_views` | PK (game, card_id); contador de visitas por carta | pública |
| `denuncias` · `bloqueios` · `shares_fora` · `contas_suspensas` | denúncia, bloqueio e moderação (`20261223a`) | trancadas: só pelas RPCs |
| `ia_conexoes` · `ia_chaves` · `ia_mudancas` | IAs ligadas pela pessoa, as chaves (só o SHA-256), a permissão da coleção e o desfazer (`20261223d` e `e`, [CONECTOR-IA.md](CONECTOR-IA.md)) | trancadas: só pelas RPCs |
| `deck_views` | PK `share_id` → `shares`; visitas por deck | pública |
| `community_prices` | 1 ponto por usuário×carta×variante×condição×tipo×[graduadora+nota]×mês, em BRL | **nenhuma** (RLS sem policy; só RPC agrega) |
| `events` | analytics first-party: `name`, `path`, `anon`, `game`, `props` + `uid`/`bot` (preenchidos pelo trigger, nunca pelo cliente). O `props` de gente vai inteiro no índice `events_gente_idx` (20261221a): evento novo precisa caber em ~2,7 KB. A página aberta por robô sem conta sai depois de 30 dias (`robos_limpa`, 20261221b/c): o total por dia fica na `robos_dia` | **nenhuma** (só insert) |
| `card_views_daily` | PK (game, card_id, day); a mesma view de carta, por dia (20260923a) | **nenhuma** (só RPC de admin) |
| `metrics_daily` | PK `day`; retrato diário dos números do painel — visitantes, contas, valor catalogado… (20260923a/20260928a; tarefas e fechamento dos dias atrasados, 20261222a) | **nenhuma** (só RPC de admin) |
| `events_daily` | resumo diário do `events` (quantos, pessoas, por jogo/página); o bruto fica 13 meses, o resumo fica pra sempre (20260928a) | **nenhuma** |
| `robos_dia` | PK `day`; resumo diário dos robôs (páginas, navegadores, quebra por tipo/país/página/jogo em `dados`). Só dia fechado: hoje e o dia que faltar são lidos ao vivo pela `_robos_dias` (20261218a). `limpo_em` = o bruto do dia já saiu do `events`: a conta de robô dele só existe aqui, e refazer o resumo não a zera (20261221b) | **nenhuma** (só RPC de admin) |
| `consent_daily` | PK `day`; só quantos DESLIGARAM/religaram a medição no dia, sem identificador (20260928a) | **nenhuma** |
| `campaign_costs` | custo anotado por campanha (utm_source/utm_campaign) no /admin (20260928a) | **nenhuma** (só RPC de admin) |
| `partner_links` | links privados do portal da loja (`parceiro.html?t=…`), revogáveis (20260928a) | **nenhuma**; a loja lê pela RPC `partner_report` com o token |
| `rate_limits` | janela por IP usada pelas RPCs | interna |
| `push_subs` | PK (user_id, endpoint); assinaturas de web push | só o dono |
| `push_sender_key` | só o **SHA-256** da chave do robô | nenhuma (sem policy, de propósito) |

Regras que valem em todas: RLS ligada, escrita do dono via `auth.uid() = user_id`,
`anon` nunca insere onde há dono. Limites de abuso: 5 MB em `collections.data`,
2 MB em `shares.data` e `public_profiles.data`, e no máximo 100 shares por
usuário (trigger).

**Privacidade do perfil público**: `profiles` (privado) e `public_profiles`
(curado) são tabelas separadas de propósito. O cliente só escreve na segunda
quando `is_public`, e **deleta** a linha quando o perfil volta a privado.
Binders, pastas, histórico e custos nunca entram nela. Desde a migração
`20260727c`, a leitura anônima de `shares` é liberada **coluna a coluna** — o
`user_id` fica de fora.

**Privacidade do Preço da Comunidade**: `community_prices` é a tabela mais
fechada do banco — RLS ligada e **nenhuma policy**, nem SELECT pro próprio dono.
A escrita exige `auth.uid()` (anônimo não contribui) e o `anon` não tem EXECUTE
na RPC: o `grant execute ... to authenticated` da `20260807a` **não** era uma
restrição, porque o Postgres já concede EXECUTE a PUBLIC por padrão — foi por
isso que a `20260807b` teve que fazer `revoke ... from public, anon`. A
contribuição manda só (carta, valor, mês); nunca quem, quantidade ou coleção. O
preço pago ("Paguei") **não** é contribuído — é o dado mais sensível dos três,
porque revela o que a pessoa negociou, e ficaria atrás de um opt-in próprio.

### RPCs

| RPC | Pra quê |
|---|---|
| `handle_available(p_handle)` | valida formato, lista de reservados e unicidade do @ |
| `get_public_profile(p_handle)` | leitura pontual do perfil público (substituiu o SELECT amplo) |
| `find_sellers(p_card_ids)` | cruza a wishlist com quem tem à venda, sobre dados já públicos |
| `increment_card_view(...)` | +1 visita numa carta, com whitelist de jogo e throttle por IP |
| `increment_deck_view(uuid)` | +1 visita num deck; exige share existente com `kind='deck'` |
| `deck_views_for(uuid[])` | lê até 200 contagens numa chamada (ordenação "Mais vistos") |
| `contribute_price(...)` | grava/atualiza o ponto do usuário em `community_prices` (upsert pela PK = 1 voto por pessoa) |
| `community_price_for(game, card_id)` | mediana + média aparada por (variante, tipo, nota, mês), **só bucket com n ≥ 3** |
| `analytics_summary(days)` | painel antigo do `/admin` (criado no dashboard, não versionado); fallback enquanto a `admin_dashboard` não existir |
| `admin_dashboard(days)` | painel 2.0 do `/admin` (migração `20260914a`): overview, série diária, páginas, jogos, cartas, decks, audiência, produto e retenção num jsonb só; null pra quem não é admin |
| `admin_painel(p_agora)` | a foto do Painel do `/admin` (`20261225a`): 3, 7 e 30 dias, países, avisos; refeita a cada 30 min por uma tarefa, ou na hora com `p_agora` |
| `admin_banco()` | tamanho do banco e das tabelas, e as tarefas agendadas (`/admin/saude/banco`) |
| `error_summary(...)` | erros de JS agregados, no mesmo painel |
| `denunciar(tipo, alvo, motivo, detalhe)` | denúncia de perfil ou link público, com ou sem conta; 5/min por IP (`20261223a`) |
| `bloquear` · `desbloquear` · `meus_bloqueios` · `link_bloqueado` | lista de bloqueados da conta; nunca devolve o uid nem diz de quem é um link anônimo |
| `admin_denuncias` · `admin_denuncia_decide` · `admin_denuncia_desfaz` | moderação (`/admin/usuarios/denuncias`): recusar, tirar o link, suspender a conta, desfazer |
| `ia_autoriza` · `ia_painel` · `ia_permite` · `ia_revoga` · `ia_desfaz` | conector de IA, com a conta aberta: permitir, listar, ligar as permissões da coleção e do custo, desligar, desfazer (`20261223d`, `e` e `20261225b`) |
| `ia_troca` · `ia_renova` · `ia_encerra` · `ia_confere` · `ia_colecao` · `ia_pastas` · `ia_grava_pastas` · `ia_grava_colecao` · `ia_custos` · `ia_grava_custos` · `ia_mudancas_da_chave` · `ia_desfaz_da_chave` | conector de IA, chamadas pela borda com a chave da pessoa; de `collections` só gravam o bloco `lists` e, com a permissão da pessoa pra cada um, `collection` e `collectionMeta`, ou `costs` |
| `delete_account()` | apaga tudo da conta de `auth.uid()`: `community_prices`, `public_profiles`, `profiles`, `push_subs`, `shares`, `collections` e o usuário (`20261223c`). Tabela nova com dono: `references auth.users (id) on delete cascade`, senão o dado sobrevive à conta (`tests/apagar-conta.test.mjs` cobra). Pela web, `/delete-account` |

Contadores **nunca** aceitam insert direto: escrever é privilégio da RPC
(`security definer`), com throttle por IP no servidor e 1 view/sessão no cliente.
Sem a tabela ou a RPC, a galeria degrada sozinha em vez de quebrar.

### O que sincroniza

O blob de cada linha de `collections` é montado a partir de `SYNC_KEYS`
([src/shared.js](../src/shared.js)): as chaves **por jogo** (coleção, wishlist,
preços, histórico) mais as **globais** (binders, decks, listas, pastas, vendas,
graded, tags, vendidos, custos, preço-alvo, favoritos, Pokédex "já tenho").
As globais são gravadas
redundantemente em cada linha de jogo e reconciliadas no merge.

O sync é **multi-jogo**: todo pull/push percorre os slugs, não só o jogo da
sessão — senão carta marcada no PC num jogo não chegava no celular. O merge é
last-write-wins por bloco, com tombstones. No primeiro login o local é
**mesclado** com a nuvem, nunca sobrescrito.

**Nenhum envio é às cegas** (2026-12-21): antes de subir, o cliente confere o
`updated_at` da linha; se outro aparelho gravou, baixa, mescla e só então sobe.
Ao fechar a página o envio é um PATCH condicional, que o banco ignora se a linha
já é outra. O que ainda não subiu fica anotado em `tcg-sync-pendente-v1` desde o
ato da edição e só sai dali quando o disco é igual ao que foi enviado. Detalhes
em [PLANO-ROBUSTEZ-2026-12.md](PLANO-ROBUSTEZ-2026-12.md).

**Aparelho com o armazenamento cheio** (2027-01-02): bloco da nuvem que não cabe
fica anotado em `tcg-sync-falta-<conta>`, com a data do pedaço que está aqui, uma
marca curta por item (como a conta o conhece) e a data da última soma confirmada.
Enquanto houver anotação, toda linha desce de novo, e o bloco editado aqui **soma**
ao da nuvem em vez de trocá-lo: cada item fica com quem mexeu nele, e nos dois vale
o do bloco mais novo (`src/sem-espaco.js`, baixado só nesse caso). Conta mais velha
que a última soma confirmada é envio atrasado: soma de novo, e vale o daqui. A marca
usa no máximo metade do lugar que sobra e sai se outra gravação precisar dele. A
anotação some quando o bloco cabe.

Fotos de binder (IndexedDB) **não** sobem: o blob leva só metadados.

---

## 2. API na borda (Cloudflare Pages Functions)

| Rota | O que faz |
|---|---|
| `GET /api/search` | busca no jogo inteiro (ou `game=all`) respondida por D1, em poucos KB — no lugar de baixar o `search-index.json` inteiro (8 MB no Magic). Ordenada por relevância, com o total (`t`) antes do limite. `&full=1` (o Explorar) devolve a busca **completa** — até 10 mil cartas no formato do chunk, com os preços — ver "Busca completa" no README |
| `POST /api/collection` | devolve as cartas e os preços **exatamente dos ids** que a pessoa tem, no lugar dos chunks inteiros dos sets |
| `GET /users/<handle>` | serve a SPA com Open Graph, título e canonical dinâmicos do perfil. Handle inexistente devolve **404 de verdade**; se a consulta ao Supabase falhar, serve a shell com `noindex` (indisponibilidade temporária não pode apagar perfis reais do índice) |
| `POST /mcp` | o conector de IA (MCP): só com a chave que a pessoa deu em `/connect-ai`. Com `/oauth/*` e `/.well-known/oauth-*`, está em [CONECTOR-IA.md](CONECTOR-IA.md) |

Duas regras de projeto:

- **A borda devolve dado, não total.** A fórmula do valor vive só no cliente. Se
  a borda somasse por conta própria existiriam duas fórmulas, e mais cedo ou mais
  tarde elas discordariam — é exatamente o bug de "o valor da Coleção não bate
  com o do Hub" que já custou caro.
- **Degradar, nunca quebrar.** O cliente trata qualquer resposta não-ok
  (inclusive o 503 de "API desligada") como sinal pra cair no caminho estático de
  sempre. Por isso a função pode existir em produção antes do banco.

**Cópia no aparelho (2026-11-27).** A resposta do `POST /api/collection` é
`no-store`, e as telas com as cartas da pessoa a pediam de novo a cada abertura,
com a tela em esqueleto até ela chegar (0,5 a 1,0 s no desktop, cerca de 2 s num
celular lento, medido em produção com 1.464 cartas). Coleção, Painel, Explorar,
Portfólio, Desejos, Badges e os preços dos Fichários passam pelo
`src/colecao-guardada.js`: a última resposta fica no Cache Storage
(`tcg-colecao-v1`, que o `sw.js` mantém entre deploys e o "apagar conta e dados"
apaga), pinta na hora e a rede confere por trás. A cópia vai pra tela marcada
`guardado` e `parcial`: quem grava o ponto do dia do patrimônio ou republica o
perfil público espera a resposta da rede. Se ela vier igual à cópia, a página não
redesenha nada.

São quatro cópias, uma por nome: `colecao` (possuídas + as que estão em slab:
Coleção, Painel, Badges), `desejos` (as de cima + as desejadas: Portfólio, Lista
de Desejos), `explorar` (as mais vistas) e `fichario` (o último fichário
aberto). **Tela que divide um nome tem de fazer o mesmo pedido** (por isso Badges
e Desejos usam o `collectionLoadIds`): com pedidos diferentes, cada tela pinta
só um pedaço da cópia da outra e a regrava a cada abertura. Troca, Blog, Sleeves
e o editor dos Fichários seguem só pela rede.

O D1 é criado e carregado pelo próprio deploy (`build-d1.mjs` + `deploy-d1.mjs`)
a partir do **mesmo** catálogo do site, em dois tempos: `--liga` antes de publicar
(banco e binding) e `--carga` depois (só o que mudou), pra busca nunca mostrar
carta que o site ainda não tem. Se a carga falha, o site continua no ar e o job
`banco` do deploy fica vermelho, com o motivo; o deploy seguinte tenta de novo.

**Carga incremental e orçamento de escrita.** No plano grátis o D1 dá 100 mil
linhas *escritas* por dia (índice conta como linha). Uma carga total são ~6,8
milhões de escritas de catálogo e ~470 mil de preços, e o catálogo muda todo
dia — por isso ela só roda na primeira carga ou quando a versão do esquema
(`ESQUEMA` em `scripts/lib/d1-catalogo.mjs`) sobe. No dia a dia o deploy lê as
impressões digitais remotas (`h` da linha, `hw` das palavras; `h` do preço),
compara com o catálogo local (`scripts/lib/d1-delta.mjs`) e grava só o que
mudou: centenas de cartas e alguns milhares de preços por dia. Tudo dentro de um
orçamento diário registrado em `meta.gasto` — padrão 1 milhão de linhas (a conta
está no Workers Paid desde 10/09/2026); a variável `D1_ROWS_WRITTEN_BUDGET` do
repositório existe pra voltar ao grátis (90000) sem mexer em código.
O que não coube fica pro deploy seguinte: a diferença é sempre recalculada
contra o banco, então uma carga interrompida ou parcial nunca perde nada, só
atrasa. Cartas têm prioridade sobre preços. `tests/d1-delta.test.mjs` prova que
o plano incremental deixa um SQLite real idêntico a uma carga total, em rodadas
de orçamento e retomado de interrupção em qualquer statement.

**Orçamento de leitura.** Ler as impressões remotas também é cobrado — da
*mesma* cota de 5 milhões de linhas lidas por dia que a `/api/search` usa.
Estourou, a busca da borda responde erro até 00:00 UTC e o site inteiro cai no
caminho estático (é o e-mail "D1 row read requests are temporarily blocked").
Um deploy inteiro lê ~250 mil linhas de cartas e ~235 mil de preços, e cada
push no `main` repete a leitura dos jogos ainda pendentes; por isso o deploy
soma o que leu em `meta.leituras` e para em 20 milhões por dia (variável
`D1_ROWS_READ_BUDGET`; 1000000 no grátis). A carga total é a exceção
consciente: medida em 09/09/2026, custou 12,6 milhões de linhas lidas e 8,9
milhões escritas num import só — subir `ESQUEMA` é aceitar um dia com a busca
da borda fora do ar.

## Espelho de imagens (R2, `img.sleevu.app`)

Quase toda imagem de carta era hotlink de terceiro (Scryfall, CDN do
TCGplayer, TCGdex, Lorcast, e o proxy `wsrv.nl` sobre fã-sites nos vintages),
e cada fonte publica um tamanho diferente — nenhuma servia bem grade E popup
em toda tela. O bucket `sleevu-img`, servido em `img.sleevu.app` com CORS pra
`sleevu.app`, guarda **variantes geradas pelo próprio job**: a partir da
melhor imagem de cada fonte (a "matriz", em `scripts/lib/img-mirror.mjs`),
WebP em quatro larguras — 300 (grade em tela 1x), 450 (grade no notebook a
125–150% e no celular 2x), 600 (grade no celular 3x e no desktop 2x) e 1000
(popup), nunca ampliando. A chave é
`<host><caminho da URL do catálogo>@<largura>.webp`; no `wsrv.nl` a base vem
do parâmetro `url`.

- **Job:** `scripts/mirror-r2.mjs`, diário às 14:00 UTC
  (`.github/workflows/mirror-images.yml`), sobre o mesmo catálogo construído
  do deploy (o pacote `catalogo-espelho.tar` que o build completo da `main`
  salva em cache; sem ele o job fica vermelho); o `sharp` é instalado fora do repositório pelo workflow. Guarda o
  índice no próprio bucket (`_index/<host>.json`) e publica
  `_index/status.json` com o que está completo. Retomável, educado com as
  fontes (concorrência e intervalo por host, 429 encerra o host), 404 na
  origem vira "faltando" por 30 dias, e o TCGplayer (que troca a arte na
  mesma URL) é reconferido por HEAD em cartas de set recente. Nada é apagado.
- **Deploy:** `scripts/apply-img-mirror.mjs` lê o status e injeta os hosts
  COMPLETOS no esquema atual no `game.js` (`window.SLEEVU.imgMirrorHosts`).
  Só esses viram URL espelhada no cliente (`mirrorImg` no `shared.js`): grade
  com `srcset` 300w/600w em todas as fontes (300w/450w/600w nos hosts da
  `imgMirror450`, abaixo), popup com a de 1000, e a origem
  logo atrás na cadeia de fallback — carta nova de hoje continua aparecendo.
  Espelho vazio ou fora do ar = lista vazia = site como sempre.
- **Gerações (13/10/2026):** mudar a forma de gerar (matriz, qualidade) não
  pode regravar a chave antiga — navegador, service worker e borda guardam a
  imagem por um ano e a borda ignora a query. Cada geração tem chave própria
  (`…@600.g2.webp`; a 1 é a sem sufixo). O job faz primeiro a manutenção de
  todos os hosts (carta nova, arte trocada) e depois regera as cartas de
  geração antiga; o status publica, por host, a geração COMPLETA, e o deploy
  injeta isso no `game.js` (`window.SLEEVU.imgMirrorGen`). O site segue na
  geração antiga de um host até a nova fechar. A geração 2 tira a compressão
  dupla da TCGdex (matriz `high.png`, não mais o `high.webp`) e faz a 1000
  (popup) em q90 com `smartSubsample` — a grade segue em q80.
- **Largura 450 (14/11/2026):** não é geração nova. Carta gerada daqui em
  diante já sai com as quatro larguras; as que existiam ganham a 450 num passo
  do job depois da manutenção e da regeração, a partir da 1000 que já está no
  bucket (sem bater nas fontes). O índice marca a carta com a 450 (6º campo) e
  o status publica `intermediaria: true` no host quando TODAS as cartas da
  geração servida a têm; o deploy injeta esses hosts no `game.js`
  (`window.SLEEVU.imgMirror450`) e só neles a 450 entra no `srcset`. Com o
  `sizes` da grade (celular 54vw, desktop 300px), tela 1x pega a 300, 125%,
  150% e celular 2x a 450, e 3x a 600: ~33% menos bytes na grade dessas
  telas, ainda 1,3–1,5x o que elas desenham. Custo: ~300 mil objetos de ~40 KB
  (~12 GB).
- **Custo:** ~760 mil objetos, ~45 GB no R2 (os primeiros 10 GB grátis,
  US$ 0,015/GB depois), saída de dados grátis, leituras quase todas no cache
  da Cloudflare. A geração 2 soma outro tanto (~50 GB, o popup ficou maior):
  a geração 1 fica no bucket, sem uso depois da troca, até alguém limpar.
- **robots.txt do img.sleevu.app (16/11/2026):** o objeto `robots.txt` na raiz
  do bucket, gravado pelo job no começo de toda rodada (só quando o texto muda;
  `scripts/lib/robots-espelho.mjs`): buscador indexa a imagem, treino e
  resposta de IA não, porque as imagens são de terceiros. A política inteira
  está no `docs/SEO.md`, "Política de robôs e de uso".
- **Ainda na origem:** as páginas pré-renderizadas (`/set/`, `/card/`,
  `/artist/`) — são HTML estático sem a cadeia de fallback do app, então
  apontá-las pro espelho exige um tratamento de erro próprio. Fica pra depois.

### Índice do scanner (`img.sleevu.app/scan/`)

A "impressão digital" de cada carta, com que o scanner 2 reconhece a foto pela
imagem ([PLANO-SCANNER-2.md](PLANO-SCANNER-2.md)). Quem lê é o
`src/scan-motor.js`, o worker do scanner; ele guarda os
arquivos no cache `tcg-scan-v1` do aparelho e pede trechos do `.bin` com `Range`.

- **Job:** `scripts/scan-indice.mjs` (`.github/workflows/scan-indice.yml`), que
  dispara sozinho quando o do espelho termina. Lê o mesmo pacote do catálogo,
  pega a miniatura de 300 px que já está no bucket e passa pela rede de
  `scripts/scan-rede/` com o `onnxruntime-node`, instalado fora do repositório
  como o `sharp`. Só calcula carta nova ou com arte trocada; a assinatura de
  cada imagem fica em `scan/<rede>/estado/<grupo>.json`. A imagem que mora no
  próprio site (`assets/cards/`, `data/onepiece/vintage-images/`) não passa pelo
  espelho: sai do repositório. Carta sem imagem, ou ainda sem cópia no espelho,
  fica de fora, e o log conta quantas. Jogo novo entra sem mexer em nada.
- **Arquivos:** `scan/atual.json` (sem cache) diz o que vale; o resto tem o hash
  no nome e é imutável. Por grupo (o jogo; no Pokémon, o jogo e o idioma), um
  `.bin` com uma linha de números de 1 byte por carta e um `.json` com os ids na
  mesma ordem. Mais o `todos.<hash>.bin`, compacto, com todos os jogos, e as
  duas redes. Formato e contas em `scripts/lib/scan-indice.mjs`.
- **Rede nova:** muda a `versao` do `rede.json` e o job calcula tudo de novo numa
  pasta nova. O `atual.json` só passa pra ela quando todos os jogos fecharem;
  até lá o site segue inteiro na anterior.
- **Custo:** ~0,1 GB no bucket e uma leitura por carta na primeira rodada (as
  operações cabem na franquia grátis do R2).

---

## 3. Preço

Preço nunca passa por backend em runtime: é puxado no build e gravado em
`data/**/pricing*.js`, servido estático. Mantém o site estático, o token seguro
como secret do CI e o custo previsível.

Fontes: TCGplayer (USD) e Cardmarket (EUR) vindas do sync de cada jogo,
PokemonPriceTracker (preços JP e graded, por crédito) e AwesomeAPI (câmbio).

**MYP (Brasil) — pendente do token.** `scripts/sync-myp.mjs` já lê
`MYP_API_TOKEN` e pagina `/{jogo}/precos`; o front já lê `TCG_PRICING.b` e mostra
a linha "Brasil · MYP", com o BR tendo prioridade no valor em real (em dólar e
euro vale o mercado internacional e o MYP é reserva, desde 28/11/2026). O passo do deploy é
no-op enquanto o secret não existir. O que falta está no [ROADMAP](../ROADMAP.md).

---

## 4. Web push (queda de preço)

`push_subs` guarda as assinaturas; `push_sender_key` guarda **só o hash** da
chave do robô, e as RPCs `push_targets`/`push_prune` são gated por esse hash
(chave errada devolve zero linhas). O sender é `scripts/send-wishlist-push.mjs`,
disparado pelo workflow `push-wishlist.yml` (segunda, 09:00 UTC): cruza quedas
≥5% dos deltas de preço com a wishlist sincronizada, respeita o idioma da
assinatura e limpa endpoints 404/410. VAPID: chave pública no front, privada em
secret.

---

## 5. Analytics e /admin

Anônimo e first-party: `logPageview` manda 1 evento por carregamento com um uuid
de primeira parte do `localStorage`. A tabela `events` **não tem select** — nem o
dono lê evento cru; o que existe é o agregado das RPCs, e só pra quem tem
`is_admin`. Erros de JS entram como `name='jserror'` no mesmo lugar e aparecem no
painel. A política de privacidade divulga essas estatísticas.

Desde a `20260914a` o pageview leva um contexto agregável em `props` (classe do
aparelho, idioma em 2 letras, host de origem quando vem de fora, flag de
`navigator.webdriver`) e, com sessão, o JWT vai no header. O trigger
`events_guard` grava `uid = auth.uid()` e `bot` (user-agent de crawler/monitor,
sem user-agent ou webdriver). É isso que separa no painel **visitante** (uuid
anônimo), **usuário logado** (conta) e **robô** — e é o que responde "quanto do
tráfego medido é gente". Crawler que não executa JS nunca gera evento; esse só o
Cloudflare vê.

### Funil de ativação (`20260919a`)

Os cinco eventos de produto da `20260830a` (`export_done`, `import_done`,
`deck_created`, `backup_done`, `share_created`) medem **ações concluídas** — não
medem caminho. Não respondiam "quanta gente abriu o scanner e desistiu", "quanto
tempo leva pra cadastrar 100 cartas" nem "dos que chegaram, quantos chegaram a
usar" — as três perguntas que tráfego de campanha obriga a responder, e cuja
coorte não volta pra ser medida depois. Daí mais cinco:

| Evento | `props` | Responde |
|---|---|---|
| `scan_open` | `ap` | denominador: quantos abriram o scanner, e em que aparelho (`ios`, `android` ou `pc`, com o app que abriu a página depois dos dois-pontos), desde 2026-12-27 |
| `scan_done` | `n`, `lido`, `achou`, `add`, `ms`, `t1`, `amb`, `vis`, `troca`, `dig`, `auto`, `img`, `imgMs` | o funil inteiro da sessão: tentou → leu o código → achou no catálogo → virou carta; e a precisão (2026-09-28, somada pela `20260928b`): leituras com mais de uma carta pro código (`amb`), as que a foto reordenou (`vis`), as em que a pessoa trocou o 1º resultado (`troca`) e as buscas digitadas (`dig`); as leituras disparadas sozinhas, sem o toque (`auto`); e as do motor da imagem (`img`) com a soma do tempo delas em ms (`imgMs`), 2026-12-23. Desde 25/12/2026 o `img` conta também as que o laço faz sozinho e não mostra (a mesa vazia, a mesma carta relida); elas ficam fora de `n` e de `auto`. Desde 27/12/2026: `ap` (o aparelho), `cam` (`ok`, ou por que a câmera não abriu; vazio = saiu antes), `lt` (até onde o leitor chegou: `jogo`, `abrindo`, `img` ou `cod`), `j` (o jogo escolhido no scanner; o `game` do evento é o da página), `leMs` (a espera somada, do disparo ao resultado), `nImg` (leituras que saíram pela imagem) e `cont` (parte seguinte do mesmo uso). A lista toda é o `CONTAGENS` do `src/scan.js` |
| `card_added` | `via`, `n`, `ms` | ritmo de cadastro por caminho (`n/ms` = cartas por minuto) |
| `collection_first` | — | ativação: a primeira carta da vida daquele navegador |
| `login_gate` | `p` | atrito: quem bateu no portão de login, e em qual página |

**Por que são agregados, e não um evento por carta.** O `events_guard` aceita
**60 eventos por minuto por IP** (desde a `20261006a`, que a `20261009a`
contém: 60 por minuto por VISITANTE e 600 pro IP inteiro) e descarta o resto com `return null` — sem erro,
sem 4xx, sem nada. Um evento por carta (abriu/leu/achou/adicionou) estoura isso
a partir de ~15 cartas/min, ou seja, apagaria justamente a medição de quem abre
um booster inteiro: a pessoa que o funil existe pra enxergar. Então o scanner
manda **um resumo por uso** e o cadastro manda **um resumo por rajada** (20s de
silêncio fecham uma), com os números em `props`. São ~4 eventos/min no pior
caso. `tests/funil-ativacao.test.mjs` trava esse orçamento contra o limite lido
da própria migração.

O `card_added` é disparado no `passouATer` do store da coleção — o gargalo por
onde toda carta entra (scanner, busca, tile, CSV, lista) e que só dispara pra
carta **nova**, não pra cópia a mais.

**O resumo do scanner sai em partes** (2026-12-27). Ele só saía no X, e quase ninguém
fecha: em dezembro, 65 aberturas de visitantes mandaram 17 resumos, e quem sumia da
conta era quem não tinha conseguido ler. Agora sai também quando a página vai pra trás
ou fecha (`visibilitychange` e `pagehide`). Quem volta continua o mesmo uso: a parte
seguinte leva só o que é novo, com `cont: 1`, e a soma das partes é o total. Conta de
USO junta as partes (a `admin_scanner` faz isso); contar linhas de `scan_done` passa
do número de usos.

No painel, o scanner tem tela própria: **Engajamento › Scanner**, da RPC
`admin_scanner(days)` (`20261227a`). Ela só conta de 23/12/2026 em diante, quando a
leitura pela imagem entrou, e deixa de fora os aparelhos em que uma conta de admin já
entrou: de 23 a 27/12 eles eram 40 das 47 aberturas.

O resto está em **Engajamento › Funil**, alimentada pela RPC `admin_funnel(days)` — separada
da `admin_dashboard` de propósito, porque reescrever uma função de 200 linhas
pra somar uns campos é risco sem retorno. Enquanto a migração não for aplicada,
a aba mostra um aviso com o nome do arquivo em vez de zeros (zero aqui se lê
como "ninguém usa o scanner", que é o erro que a `20260830a` já documentava).

**Quem entra no `/admin`**: a conta cuja linha em `profiles` tem `is_admin`. Não
há tela pra isso — é `update profiles set is_admin = true where user_id = …` no
SQL Editor. O trigger `profiles_admin_guard` devolve `is_admin` ao valor
anterior em qualquer escrita que chegue pela API (JWT de anon/authenticated):
sem ele, a policy "dono edita a própria linha" deixava qualquer conta se
promover com um PATCH.

### /admin v3 (`20261009a`): áreas, web × app, descartes

A análise inteira e o plano estão em `docs/PLANO-ANALYTICS-3.md`. O que muda
no contrato:

- **Onde se mede.** A trava "só produção" virou `emProducao()` no shared.js:
  o `sleevu.app` **ou o app das lojas** (Capacitor). Desde 22/12/2026 o app abre
  o próprio `sleevu.app`, então os dois sinais coincidem. `localhost` de
  desenvolvimento segue sem medir.
- **Pageview do app.** `props.pl` = `android` | `ios` (só no app nativo, pela
  ponte do Capacitor) e `props.av` = versão do binário das lojas (pela ponte,
  com teto de 800 ms; sem ela o pageview vai sem `av`). Na web nada muda. O
  `page_time` do app sai no 1º `visibilitychange → hidden` (no app não existe
  `pagehide` ao ir pro segundo plano); na web segue no `pagehide`.
- **Navegador da equipe.** `localStorage['sleevu-equipe-v1'] = '1'` faz o
  `mandaEvento` não mandar nada (erros de JS continuam). O `/admin` marca
  sozinho o navegador em que é aberto pela 1ª vez; Saúde técnica › Medição desfaz.
- **Descartes contados.** O `events_guard` grava em `events_descartes` (dia ×
  motivo × nome) tudo o que descarta: nome fora da lista (até 20 nomes por
  dia com linha própria; o resto em `(outro)`), tamanho, ritmo por visitante
  e por IP. Lido em Saúde técnica › Medição, junto da lista do que o site manda ×
  o que chegou.
- **RPCs novas** (todas com o portão `_is_admin()`): `admin_pulso`,
  `admin_paginas(days, p_areas)` (o mapa página → área vem do `AREAS` do
  admin.js), `admin_plataformas`, `admin_descartes`, `admin_anuncios`,
  `admin_notas`/`admin_nota_save`/`admin_nota_delete`, `admin_app_loja_save`.
  Única porta anônima: `app_store_import(p_key, p_linhas)`, pro robô das
  lojas, que entra pelo SHA-256 da chave em `app_store_robo`.
- **Conta nos eventos × privacidade (`20261009b`).** O `uid` gravado com
  sessão está na política (seção Estatísticas de uso). O trigger
  `eventos_sem_conta` (AFTER DELETE em `auth.users`) zera o `uid` dos eventos
  da conta apagada, e falha ali nunca segura o delete. Com "Contar minhas
  visitas" desligado: sem `anon`, sem pageview nem evento de produto, o erro
  de JS sai sem o token (logo sem `uid`) e o beacon do Cloudflare não carrega.
- **País do visitante (`20261110a`, /admin v4).** O `events_guard` carimba
  `props.co` no pageview com as 2 letras do cabeçalho `cf-ipcountry` (a borda
  do Cloudflare na frente do Supabase). Nunca vem do cliente (um `co` no
  corpo é jogado fora), `XX`/`T1` não são país e o **app das lojas fica sem
  país** (a declaração das lojas diz "sem localização"). O IP segue sem ser
  guardado. `admin_geo(days)` devolve visitantes por país no período e no
  anterior, páginas, logados, ativações, a série por dia dos 5 maiores e a
  cobertura (quantas páginas têm país, desde quando); lida no Resumo, na
  Audiência (mapa-múndi do `src/admin-mundo.js`, gerado pelo
  `scripts/build-mapa-mundo.mjs`) e em Saúde técnica › Medição. Sem histórico: o
  país existe a partir do dia em que a migração entra.
- **Post do blog (`20261121a`).** O `path` de `/blog` e de `/blog/<post>` é o
  mesmo `blog`. Desde 2026-11-21 o `mandaEvento` põe `props.bp` em todo
  evento numa página de post: o que vem depois de `/blog/` no endereço
  (`"<post>"`, ou `"<idioma>/<post>"` na tradução). Vai no pageview, no
  `page_time` (o tempo de leitura por post) e no `card_added` e
  `store_click` feitos no post; o erro de JS fica sem. O guard não muda. A
  `admin_blog(days)` tira a barra do fim e o prefixo de idioma, casa com o
  `slug` de um post publicado (o resto fica de fora) e devolve os números
  por post, por tipo (categoria, jogo, assunto), por origem da visita e por
  país (`post_paises`, desde a `20261231a`) — lida em Divulgação › Blog. Sem histórico de antes do deploy. Ver
  `docs/BLOG.md`, "Quem lê o quê".
- **Linha da página (`20261112b`).** O `game` de um evento junta as linhas
  da marca (o `naruto` é o Card Game 2002~2006, o Data Carddass, o CCG e o
  Shippuden; o `onepiece`, o jogo de hoje, o Carddass e o Card Game 2002).
  Desde 2026-11-12 o `mandaEvento` põe `props.ln` em todo evento numa página
  `/games/<url>` de jogo com linhas (`GAME_LINES`): a chave da linha
  (`nrt-dc`, `op2002`…) ou `""` no jogo principal. Fora de `/games/` (scanner,
  lançamentos) e nos jogos sem linhas, nada. O guard não muda (não filtra
  chave de `props`). A `admin_jogos` devolve `linhas` (jogo × linha, com
  `"?"` = evento sem `ln`), `linhas_desde` e `linhas_comparavel`; o /admin
  mostra as linhas como sub-linhas na tabela Por jogo e numa nota no Resumo.
  Sem histórico: o evento antigo não guardava a linha (o `path` é só
  "sets"/"detail").
- **Plataforma de uma pessoa.** Por pageview, onde a página foi vista; por
  navegador, a de maior prioridade usada no período (ios > android > pwa >
  web). A ponte entre web e app é a conta (`uid`): a mesma conta nos dois
  aparece em `contas_multi`.

---

## Runbooks

### Cópia de segurança do banco

O plano gratuito não faz nenhuma. A rotina `copia-banco.yml` faz uma por dia,
testada e trancada: ligar, abrir e restaurar em [COPIA-BANCO.md](COPIA-BANCO.md).

### Login com Google

O botão só navega pro endpoint do Supabase; os tokens voltam no hash e o
`initAuth` do `shared.js` consome — mesmo caminho do link mágico. Quando o Google
não funciona, o problema é **configuração**, em um destes três lugares:

1. **Google Cloud Console** — tela de consentimento publicada (em "Testing" só
   entram os testadores); credencial de *Aplicativo da Web*; origens autorizadas
   `https://sleevu.app`; **URI de redirecionamento**
   `https://dlnalopazitfdgnmdguu.supabase.co/auth/v1/callback` (é o Supabase que
   recebe a volta do Google, **não** o sleevu.app — o campo que mais se erra).
2. **Supabase → Authentication → Providers → Google** — provedor ligado com o
   Client ID e o Secret. Desligado produz `Unsupported provider` na volta.
3. **Supabase → Authentication → URL Configuration** — Site URL
   `https://sleevu.app` e Redirect URLs cobrindo `https://sleevu.app/**` (mais
   `http://localhost:*/**` pra testar). Fora da allow-list o Supabase **não dá
   erro visível**: redireciona pro Site URL, e parece um login que não fez nada.

O `login.js` mostra o motivo real (captcha, rate-limit, genérico) — é por onde
começar o diagnóstico.

### Atalho da última conta ("Continuar como Fernando")

Quem já entrou pelo Google **neste navegador** volta à tela de login e vê o
próprio nome e e-mail num botão só: um clique e está dentro. É lembrança
**local**, não uma consulta ao Google.

- **Onde mora**: `localStorage["sleevu-ultima-conta-v1"]` —
  `{ email, nome, via, ts }`. Gravada no `consumeAuthRedirect` (shared.js), que
  é por onde TODO login passa e o único ponto em que o `user` vem inteiro (o
  `setSession` enxuga o objeto pra caber no cookie de 4KB).
- **`via`** sai do `app_metadata.provider`: `google` ganha o atalho, `email`
  (link mágico) só ganha o campo de e-mail já preenchido. Oferecer o botão do
  Google a quem nunca usou Google mandaria a pessoa pra um fluxo que pode nem
  existir com aquele endereço.
- **Sobrevive ao logout de propósito** — é justamente o caso que ela serve.
  Some em três situações: "Entrar com outra conta" (o único jeito visível, e o
  que importa em computador compartilhado), exclusão da conta
  (`deleteAccountFlow` chama o `forgetLastAccount`; o wipe genérico varre só
  `tcg-`) e limpeza dos dados do site.
- **`login_hint`**: o clique manda `oauthSignIn("google", { login_hint: email })`
  e o GoTrue repassa pro `/authorize` do Google todo parâmetro de query que não
  seja dele. É o que faz o Google já abrir com a conta certa — e pular o seletor
  pra quem segue logado lá. Se um dia for ignorado, cai no seletor de sempre.
- **Sem foto**: a do Google viria de `lh3.googleusercontent.com` e a CSP é
  `img-src 'self'` — além de virar um ping pro Google só por abrir o login. O
  avatar é a inicial do nome.

Isto **não** é o One Tap do Google (aquele balãozinho que aparece sozinho no
canto). O One Tap exigiria, além do Client ID no front: `script-src` e
`frame-src` liberando `accounts.google.com` na CSP, `Cross-Origin-Opener-Policy`
em `same-origin-allow-popups` (hoje é `same-origin`, que quebra o popup dele),
`https://sleevu.app` nas *origens JavaScript autorizadas* do Google Cloud
Console, o Client ID na lista de *Authorized Client IDs* do provedor Google no
Supabase e a troca do credential por sessão via
`POST /auth/v1/token?grant_type=id_token` (com nonce). O atalho acima entrega o
mesmo clique único sem nada disso.

### Sair: este aparelho e os outros

O "Sair" pede `/auth/v1/logout?scope=local`: cai só a sessão deste aparelho. **Sem o
`scope` o Supabase derruba todas**, e até 01/01/2027 sair no computador tirava o celular
da conta. Os outros saem em Configurações → "Sair dos outros aparelhos"
(`saiDosOutros`, no `settings.js`): apaga as chaves do app (`/auth/v1/passkeys`), pede
`scope=others` e tira as assinaturas de push. As chaves saem todas, e o app refaz a deste
aparelho na tela seguinte. Nos outros a conta ainda abre por até uma hora, que é quanto
dura o token: o banco confere a assinatura dele, não a sessão.

### E-mail do link mágico (SMTP próprio)

Ativo via **Resend** (`login@sleevu.app`, `smtp.resend.com:465`, domínio
verificado com SPF/DKIM). O runbook completo — DNS, credenciais, rate limits e
teste de deliverability — está em
[`supabase/email-templates/README.md`](../supabase/email-templates/README.md).

Pendência: o template de `magic-link.html` está colado no **Confirm signup**, mas
não na aba **Magic Link** — quem já tem conta ainda recebe o padrão em inglês.
O modelo agora tem pt, en e es num arquivo só e escolhe pelo `user_metadata.lang`
(o site grava no pedido do link e, pra quem já tem conta, com a sessão aberta —
`gravaIdiomaDoEmail` no `shared.js`); o que colar em cada aba e no assunto está
no README da pasta.

Armadilha conhecida: endereço `@example.com` é **recusado pelo Resend** e vira um
`500 Error sending confirmation email`, que parece SMTP quebrado e não é. Testar
com um alias `+algo` de um e-mail real.

### Turnstile

Widget `sleevu-login` na conta Cloudflare, sitekey pública no `login.html`,
secret no Supabase (**Authentication → Attack Protection**). Já houve um
incidente em que o secret salvo era inválido e **todo** login falhava com
`captcha_failed` mascarado por mensagem genérica — o diagnóstico foi chamar
`/auth/v1/otp` direto e ler o `error_code`.

---

## Escala e custo

O free do Supabase segura ~1–2k usuários sincronizando; o free do Resend, ~100
logins/dia. Passando disso com folga: Resend Pro (US$ 20/mês) e Supabase Pro
(US$ 25/mês), subindo o rate limit de e-mail junto. Nada disso muda o modelo —
conta e sync continuam grátis pro usuário.

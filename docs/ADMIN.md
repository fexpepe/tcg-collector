# O `/admin` (2.0)

Desde 2026-12-25. A tela de entrada é um painel leve, e cada assunto tem a página
dele, com endereço próprio. Só a conta de admin vê (as consultas do banco respondem
`null` pra qualquer outra).

## As telas

`/admin` é o **Painel**: acessos (3, 7 ou 30 dias), mapa dos países, o que precisa de
atenção e um cartão por categoria. As categorias falam do **uso** (quem visita) ou do
**site** (o que está no ar).

| Endereço | Mostra | De onde vem |
| --- | --- | --- |
| `/admin/acessos` | Resumo do período contra o anterior | `admin_pulso`, `admin_dashboard`, `admin_geo`, `admin_jogos`, `admin_notas` |
| `/admin/acessos/crescimento` | Curvas de meses, estoque e fluxo | `admin_growth`, `admin_notas` |
| `/admin/acessos/audiencia` | Aparelho, idioma, país, dia e hora | `admin_dashboard`, `admin_pulso`, `admin_geo` |
| `/admin/acessos/areas`, `/paginas`, `/caminhos` | Visitas por área, por página e o caminho entre elas | `admin_paginas` |
| `/admin/divulgacao` | Canais de chegada e quanto cada um retém | `admin_retention`, `admin_growth`, `admin_pago` |
| `/admin/divulgacao/campanhas` | Campanhas e links curtos | `admin_campaigns`, `admin_anuncios` |
| `/admin/divulgacao/blog` | Leitura por post e por tipo; de que país se lê cada post | `admin_blog` |
| `/admin/divulgacao/parceiros` | O PDF pra loja e anunciante | várias |
| `/admin/usuarios`, `/colecoes`, `/segmentos` | Perfil das contas, maiores coleções, grupos | `admin_users` |
| `/admin/usuarios/denuncias` | Fila de denúncias e o que saiu do ar | `admin_denuncias` |
| `/admin/engajamento`, `/funil`, `/tempo`, `/produto`, `/experimentos` | Retenção, funil, tempo de uso, uso das funções, testes A/B | `admin_retention`, `admin_funnel`, `admin_engagement`, `admin_dashboard`, `admin_experiments` |
| `/admin/engajamento/scanner` | O scanner: se a câmera abriu, onde a pessoa parou, leituras em dúvida, espera, aparelho e jogo. Sem os aparelhos de quem é admin | `admin_scanner` |
| `/admin/jogos`, `/conteudo`, `/demanda`, `/sets` | Visitas e coleções por jogo, o que se procura | `admin_jogos`, `admin_dashboard`, `admin_demand` |
| `/admin/catalogo`, `/semimagem` | Cartas, sets e imagens por jogo; os sets onde falta mais | `data/admin-catalogo.generated.json` |
| `/admin/precos`, `/sempreco` | O último dia em que o preço de cada jogo mudou; onde falta preço | `data/admin-catalogo.generated.json` |
| `/admin/precos/coletas` | O que coletar em seguida no vintage, e o diário | `data/status-precos.json` (regra em `docs/PRECOS.md`) e `admin_jogos` |
| `/admin/lojas`, `/portal`, `/anuncios` | Cliques por loja, links de parceiros, vitrine | `admin_stores`, `admin_partner_links`, `admin_vitrine` |
| `/admin/app`, `/versoes`, `/lojasapp` | Navegador × app instalado × Android × iOS | `admin_plataformas` |
| `/admin/saude` | Erros de JS, por origem e aparelho | `admin_erros`, `admin_dashboard` |
| `/admin/saude/rotinas` | Rotinas do GitHub, últimas publicações, arquivos publicados | API pública do GitHub, `data/admin-deploy.generated.json` |
| `/admin/saude/banco` | Espaço, tabelas e tarefas agendadas | `admin_banco` |
| `/admin/saude/robos`, `/medicao`, `/marcos` | Robôs, saúde da medição, anotações nos gráficos | `admin_robos`, `admin_health`, `admin_descartes`, `admin_notas` |

O link antigo (`/admin#robos`) leva pra tela nova.

## Por que abre rápido

1. **O Painel lê uma linha pronta.** A tarefa `sleevu-admin-painel` refaz a conta a
   cada 30 minutos e guarda em `admin_foto`; `admin_painel()` devolve. Antes eram seis
   consultas de 60 dias de eventos, feitas com você esperando.
2. **A segunda visita nem espera a rede**: a última foto fica no navegador (só na conta
   que a pediu) e a nova entra por cima.
3. **O código das telas desce quando uma abre.** O Painel é o `src/admin-painel.js`; as
   telas de uso são o `src/admin.js` e as do site, o `src/admin-site.js`.
4. **Catálogo e preços não tocam no banco**: o build escreve um retrato.

## Para uma IA

Três caminhos, do mais simples ao mais completo:

- O botão **Copiar para IA**, no alto de qualquer tela: leva os dados dela em JSON.
- No console da página, com a conta de admin aberta:
  ```js
  await SleevuAdmin.dados()               // a foto do Painel, com a lista de atenção
  await SleevuAdmin.dados("jogos", 30)    // as respostas cruas da tela, em 30 dias
  await SleevuAdmin.dados("nada").telas   // os nomes que valem
  ```
- Sem conta: `https://sleevu.app/data/admin-catalogo.generated.json`,
  `data/admin-deploy.generated.json` e `data/status-precos.json` são abertos.

Abra uma tela por vez. O banco é o plano gratuito: várias telas de 90 dias em
paralelo travam o site pra quem está nele.

### A foto (`SleevuAdmin.dados().foto`)

| Campo | O que é |
| --- | --- |
| `gerado_em`, `levou_ms` | quando a conta foi feita e quanto levou |
| `janelas["3" · "7" · "30"]` | `atual` e `anterior` (o período de mesmo tamanho logo antes, até a mesma hora) |
| `.paises`, `.jogos`, `.canais`, `.plataformas` | listas `[chave, atual, anterior]`, em visitantes |
| `.paises_comparam` | `false` enquanto o período anterior começa antes de o país ser gravado |
| `serie` | 60 dias: visitantes, páginas, logados, novos, contas |
| `horas` | de hora em hora desde cinco dias atrás: `[visitantes, páginas]` |
| `pessoas` | contas, colecionadores e cartas guardadas (retrato do dia `dia`) |
| `medicao` | eventos que pararam de chegar e o último recebido, até a hora do `gerado_em` (não até agora) |
| `denuncias`, `banco` | denúncias abertas e graves; bytes usados e a cota |

Só conta gente: robô e equipe ficam fora, pela mesma régua da `admin_pulso`.

### O retrato do catálogo

`scripts/build-admin-catalogo.mjs`, em todo deploy. Por jogo (ou por linha, no Naruto
e no One Piece):

| Campo | O que é |
| --- | --- |
| `cartas`, `sets`, `semImagem`, `comPreco` | contagens, somando os idiomas; `idiomas` separa |
| `mudou.ultima` | o último dia em que algum preço **mudou**; parado = a busca falhou, mesmo com o build verde |
| `mudou.conta` | quantas cartas mudaram em cada um dos últimos 14 dias, até `mudou.ate` |
| `coletas` | vintage: `[dia, cartas]` de cada coleta à mão |
| `setsSemImagem`, `setsSemPreco` | os dez sets com mais falta, por jogo e idioma |

## Precisa de atenção

As regras ficam em `atencao()`, no `src/admin-painel.js`. **Grave** (vermelho): evento
que parou de chegar, 6 h sem evento, denúncia grave, build completo parado há mais de
2 dias, rotina essencial que falhou ou atrasou, banco acima de 92%, site acima de 95%
do teto de arquivos. **Aviso**: o resto. A lista "em dia" só traz o que foi conferido de
verdade: sem resposta do GitHub, por exemplo, "rotinas" não aparece nela.

## Mexer

- **Tela nova**: uma linha em `CATEGORIAS` (`src/admin-painel.js`). De uso: `NEEDS`,
  `RPC` e `RENDER` no `src/admin.js`. Do site: uma entrada em `TELAS` no
  `src/admin-site.js`, e o nome em `DO_SITE`.
- **Área nova do site**: uma linha no `AREAS` do `src/admin.js`.
- **Rotina nova**: uma linha em `ROTINAS`, com a folga de atraso em horas.
- Os scripts do admin não podem se citar em círculo: o deploy troca cada nome pelo nome
  com hash e não teria por onde começar (`tests/admin-painel.test.mjs` confere).
- O CSP do `/admin` é o do site mais `api.github.com` (`_headers`).

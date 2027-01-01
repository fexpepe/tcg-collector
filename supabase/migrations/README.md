# Migrações do Supabase

O SQL que vive no banco (RLS, RPCs, triggers) passa a ser versionado AQUI antes
de ir pro dashboard — o repo é a fonte da verdade, o SQL Editor é só o meio de
aplicar. (As migrações antigas, criadas direto no dashboard, estão descritas em
`docs/BACKEND.md` e na auditoria de 2026-06-18; o ideal é exportá-las pra cá aos
poucos.)

## Pendentes de aplicar

- `20261231a` — **/admin: o blog por país, post por post**
  (`20261231a_admin_blog_paises.sql`). É a `admin_blog` da `20261121a` com
  `post_paises` (os países de cada post), `paises` sem o corte em 15 e um país só
  por leitor, como na `admin_geo`. Só lê: nenhuma tabela muda. Conta também as
  leituras que já aconteceram (o país é gravado desde a `20261110a`, o post desde a
  `20261121a`). Sem ordem com o JS: sem ela, a tela mostra o mapa do blog inteiro e
  pede a migração. Pode aplicar duas vezes. **Não reaplicar a `20261121a` depois
  desta**: volta a função sem o país por post (é também o jeito de desfazer).
  Ensaiada no PGlite (2026-12-31): casos à mão (quem volta, quem lê de dois países,
  app sem país, robô, rascunho, sigla inválida); 60 mil eventos sorteados com a
  conta refeita fora do banco em 1, 7, 30 e 90 dias, e todo o resto da resposta
  igual ao da versão antiga; conta comum recebe null, visitante é recusado; com
  260 mil eventos, 2,0 s em 30 dias (a antiga, 1,9 s). Conferir:
  ```sql
  select pg_get_functiondef('public.admin_blog(int)'::regprocedure) ~ 'post_paises' as pais_por_post;  -- true
  ```
- `20261229a` — **"Hoje no Sleevu" (/home): as cartas mais vistas da semana**
  (`20261229a_cartas_da_semana.sql`). A `card_views`, pública, só soma desde o
  começo: as mesmas cartas ficam no topo para sempre. A `cartas_da_semana(p_dias,
  p_limite)` soma as visitas por dia (`card_views_daily`, que segue fechada) dos
  últimos dias e devolve só jogo, carta e contagem. De 1 a 30 dias, até 200 cartas,
  sem carta de uma visita só. Nada que já existe muda. Sem ordem com o JS: sem ela a
  página usa a contagem de sempre. Pode aplicar duas vezes. **Aplicada em
  2026-12-29** pelo Claude no SQL Editor: responde para visitante sem conta, e a
  tabela por dia segue recusada para ele.
- `20261227a` — **/admin: a tela do scanner** (`20261227a_admin_scanner.sql`).
  A `admin_scanner(days)` conta, por uso do scanner, se a câmera abriu, se alguma
  carta foi lida, quantas leituras ficaram em dúvida, a espera, o aparelho e o jogo
  escolhido, e onde parou quem não leu nada. Só lê a `events`, de 23/12/2026 (o
  leitor pela imagem) em diante, sem os navegadores em que uma conta de
  administrador já entrou. Nada que já existe muda. Sem ordem com o JS: sem ela a
  tela pede a migração. Pode aplicar duas vezes. Ensaiada no PGlite (2026-12-27):
  casos conhecidos; igual a uma conta feita fora do banco em 1, 2, 3, 7, 30, 90 e
  365 dias; conta comum recebe null, visitante é recusado; reaplicar e desfazer; de
  16 a 25 ms com 380 mil eventos. **Aplicada em 2026-12-27** pelo Claude no SQL
  Editor: 0,3 s na primeira chamada, visitante sem conta recusado, e os números
  iguais aos de uma consulta feita antes, mais a abertura que chegou no meio.
- `20261225b` — **conector de IA, 3ª etapa: quanto a pessoa pagou**
  (`20261225b_ia_custo.sql`). Com uma permissão separada da da coleção, que nasce
  desligada em toda IA, a IA lê e anota o "Paguei". Duas colunas novas
  (`ia_conexoes.custo`, `ia_mudancas.custo`), `ia_custos` e `ia_grava_custos` (com a
  chave). Recria `ia_autoriza`, `ia_painel`, `ia_permite`, `ia_colecao`, `_ia_par` e
  `_ia_volta`, da `20261223e`: **não reaplicar a `e` depois desta**. Em
  `collections` só muda o bloco `costs`, na linha mais recente da conta. O site de
  antes segue funcionando com ela; o de depois, sem ela, só não liga a permissão
  nova. Pode aplicar duas vezes. Ensaiada no PGlite (2026-12-25): permissão,
  conflito, formatos inválidos, outra conta intacta, desfazer inteiro, parcial e em
  sequência, 20 mil custos, limites e o "Desfazer" do cabeçalho; a leitura igual à
  do `mergeData` do site, e o resultado passado por ele, com um aparelho
  desatualizado e com um que tinha edição mais nova; e os roteiros da `d` e da `e`
  por cima. **Aplicada em 2026-12-25** pelo Claude no SQL Editor, com o ok do
  Fernando: 46 linhas "ok", de 128 para 135 funções, nenhuma coleção tocada na hora
  da migração; visitante sem conta recusado nas funções da conta e nas internas.
- `20261225a` — **/admin 2.0: a tela de entrada abre com uma foto pronta**
  (`20261225a_admin_painel.sql`). O /admin pedia seis consultas de 60 dias de
  eventos antes de mostrar qualquer número. Agora a tarefa `sleevu-admin-painel`
  refaz a conta aos 7 e aos 37 minutos de cada hora e guarda numa linha da
  `admin_foto` (trancada); `admin_painel()` só lê essa linha. `admin_banco()` dá
  o tamanho do banco, das tabelas e as tarefas agendadas. As duas respondem só a
  admin. Nada que já existe muda. Sem ordem com o JS: sem ela, o Painel usa a
  `admin_pulso` e a `admin_geo` e avisa, e a tela Banco pede a migração. Pode
  aplicar duas vezes. Ensaiada no PGlite (2026-12-25): os números de 3, 7 e 30 dias
  batem com os da `admin_pulso` e da `admin_geo`; conta comum recebe null.
  **Aplicada em 2026-12-25** pelo Claude no SQL Editor, a pedido do Fernando: a
  primeira foto levou 2,1 s; de 124 para 128 funções, de 35 para 36 tabelas e de 6
  para 7 tarefas; `admin_foto` trancada, visitante sem conta não chama nenhuma das
  duas, e quem não é admin recebe null.
- `20261224a` — /admin: a **consulta de erros** deixa de classificar todo mundo
  (`20261224a_erros_rapido.sql`). A `admin_erros` descobria o aparelho e se era
  robô de todo navegador com página aberta em 60 dias (147 mil), pra usar só os
  5 mil que tinham erro: 12 a 14 s no quadro Qualidade do Resumo. Agora pega
  primeiro os erros de quem não é robô e busca as páginas só dos navegadores
  deles, um por um (o `lateral`: com `anon in (...)` o Postgres preferia ler o
  período inteiro). A regra, o formato e os números são os da `20261003a`. Só
  troca a função; sem ordem com o JS. Ensaiada no PGlite (2026-12-24): resposta
  igual em 10 períodos, conta comum recebe null, anônimo não executa. Comparada
  em produção com a original, na mesma transação: iguais em 1, 7, 30 e 90 dias.
  **Aplicada em 2026-12-24** pelo Claude no SQL Editor, a pedido do Fernando.
  Medida no painel em 30 dias: 4,0 s junto com as outras consultas; sozinha,
  0,7 a 1,2 s, ou 4,2 s quando os dados saíram da memória.
- `20261223f` — **o motivo da retirada** (`20261223f_motivo_da_retirada.sql`).
  Coluna `motivo` em `shares_fora` e `contas_suspensas`, o `p_motivo` em
  `admin_denuncia_decide` (recriada com quatro parâmetros: **não reaplicar a
  `20261223a` depois desta**, senão ficam duas versões) e `minha_moderacao()`, que
  diz a quem pergunta o que é dele e está fora do ar. Sem motivo, sem aviso.
  Pode aplicar duas vezes; o `/admin` anterior segue funcionando. Ensaiada no
  PGlite com o roteiro inteiro da `20261223a` por cima. **Aplicada em 2026-12-23**
  pelo SQL Editor: cinco linhas "ok", as contagens de antes e depois iguais, e
  visitante sem conta recusado nas duas funções.
- `20261223e` — **conector de IA, 2ª etapa: a coleção** (`20261223e_ia_colecao.sql`).
  Com uma permissão separada, que nasce desligada em toda IA, a IA passa a pôr,
  tirar e corrigir cartas da coleção de quem a ligou. Duas colunas novas
  (`ia_conexoes.colecao`, `ia_mudancas.jogo`), `ia_permite` (com a conta) e
  `ia_grava_colecao` (com a chave). Recria `ia_autoriza`, `ia_painel`, `ia_colecao`,
  `_ia_par` e `_ia_volta`, da `20261223d`: **não reaplicar a `d` depois desta**.
  O desfazer agora vale em sequência, também nas Pastas. Em `collections` só mudam
  `collection` e `collectionMeta`, na linha do jogo pedido. Melhor aplicar antes de
  mesclar o JS; fora de ordem, só a permissão nova não funciona. Pode aplicar
  duas vezes. Ensaiada no PGlite (2026-12-23): permissão, conflito, formatos
  inválidos, outra conta intacta, desfazer inteiro, parcial e em sequência,
  coleção de 20 mil cartas, limites e o "Desfazer" do cabeçalho; e o resultado
  passado pelo `mergeData` do site, com um aparelho desatualizado e com um que
  tinha edição mais nova. **Aplicada em 2026-12-23** pelo Claude no SQL Editor, a
  pedido do Fernando, antes de mesclar a #548: as 37 linhas "ok". Conferida no
  mesmo dia pela API: `ia_grava_colecao` responde `{"erro": "chave"}` a uma chave
  inventada, e `ia_permite` e as internas negam acesso sem conta.
- `20261223d` — **conector de IA** (`20261223d_conector_ia.sql`). A pessoa liga o
  Claude, o ChatGPT ou outra IA à conta dela, e a IA lê a coleção e organiza as
  Pastas ([docs/CONECTOR-IA.md](../../docs/CONECTOR-IA.md)). Três tabelas
  trancadas (`ia_conexoes`, `ia_chaves`, só com o SHA-256, e `ia_mudancas`, o
  desfazer) e as RPCs `ia_*`: as de tela pedem conta, as da borda pedem a chave
  da pessoa. Em `collections`, só o bloco `lists` é gravado. Agenda a
  `_ia_faxina` toda madrugada (00:45 de Brasília), que apaga o que passou do
  prazo prometido na política. Nenhuma função que já existe é recriada. Sem
  ordem com o JS: sem ela o conector responde "não disponível" e o resto do site
  não muda. Pode aplicar duas vezes. Ensaiada no PGlite (2026-12-23): login,
  gravação com conflito, desfazer, isolamento entre contas, limites, renovação,
  faxina, conta apagada e o "Desfazer" do cabeçalho. **Aplicada em 2026-12-23**
  pelo Fernando, antes de mesclar a #540; conferida no mesmo dia pela API:
  `ia_confere` responde `{"erro": "chave"}`, tabelas e funções internas negam
  acesso, e o site no ar recusa código e chave inventados.
- `20261223b` — papel `sleevu_copia`, o acesso **só-leitura** da cópia de
  segurança (`20261223b_papel_copia.sql`). O plano gratuito não faz cópia do
  banco; a rotina `copia-banco.yml` faz uma por dia, e entra com este papel em
  vez da senha do `postgres`. Lê o `public`, e as contas pela função
  `copia.contas()`, sem sessões nem códigos de login; não grava.
  A senha é sorteada e aparece uma vez, no resultado: vai pro secret `COPIA_DB_SENHA`. Pode aplicar de novo (troca
  a senha). Ensaiada a cada PR num Supabase de mentira. Os outros passos pra
  ligar a cópia estão em [docs/COPIA-BANCO.md](../../docs/COPIA-BANCO.md).
- `20261223c` — **apagar a conta apaga tudo** (`20261223c_apagar_conta.sql`).
  A `delete_account` só existia em produção (o corpo veio do Fernando em
  23/12/2026) e apagava links, coleções e o usuário. A `community_prices`
  nasceu sem vínculo com `auth.users`, então os preços anotados ficavam no
  banco com o id de uma conta que não existe mais, e a política promete que sai
  tudo. Agora a função apaga tabela por tabela, e as seis tabelas com dono
  ganham o vínculo que apaga junto (quem já tem fica como está): vale também
  pra exclusão feita no painel do Supabase, que é como se atende um pedido por
  e-mail. **APAGA DADO**: só as linhas de contas que já foram apagadas; o
  cabeçalho traz o `select` pra contar antes. Sem ordem com o JS, pode aplicar
  duas vezes. Ensaiada no PGlite (2026-12-23) nos três casos possíveis (sem
  vínculo, vínculo que trava, vínculo certo): exclusão pela pessoa e pelo
  painel, outras contas intactas, aparelho atrasado que tenta regravar e o
  "Desfazer" do cabeçalho. **Aplicada em 2026-12-23** pelo Claude no SQL Editor, a
  pedido do Fernando: as 8 linhas "ok". Só a `community_prices` estava sem
  vínculo e não havia sobra nenhuma, então nada foi apagado (as contagens das
  seis tabelas deram iguais antes e depois).
- `20261223a` — **denunciar, bloquear e moderar**
  (`20261223a_denuncias_bloqueio.sql`). Exigência das lojas de app pra quem
  mostra conteúdo de usuário (perfil, deck, venda e link públicos). Quatro
  tabelas trancadas: `denuncias`, `bloqueios`, `shares_fora` (links tirados do
  ar) e `contas_suspensas`. RPCs: `denunciar` (vale sem conta, 5 por minuto por
  IP), `bloquear`/`desbloquear`/`meus_bloqueios`/`link_bloqueado` (com conta) e
  `admin_denuncias`/`admin_denuncia_decide`/`admin_denuncia_desfaz`. Tirar um
  link ou suspender uma conta é uma policy RESTRITIVA em `shares` mais um
  trigger, então vale pra qualquer leitura, sem apagar nada: dá pra desfazer.
  Bloquear por um link anônimo não diz de quem ele é, e por isso o perfil da
  pessoa continua aparecendo: são duas entradas na lista. Nenhuma função que já
  existe é recriada. Ensaiada no PGlite (2026-12-23): uso por visitante, conta
  e admin, limites, conta apagada, aplicar duas vezes e o "Desfazer" do
  cabeçalho. **Aplicada em 2026-12-23**, antes de mesclar o JS (#526);
  conferida no mesmo dia pela API: funções no lugar, tabelas trancadas e os
  links públicos abrindo.
- `20261221c` — limpeza das páginas antigas de robô, **passo 2: liga**
  (`20261221c_robos_limpeza_liga.sql`). **APAGA DADO E NÃO TEM VOLTA**: só
  depois da `20261221b` e de olhar a prévia dela. Agenda a `robos_limpa` pra
  toda madrugada (00:30 de Brasília) e já roda a primeira leva, de até 20
  dias; repetir `select * from public.robos_limpa(30, 20);` até voltar vazio
  termina no mesmo dia. Apagar não encolhe o arquivo, só faz a `events` parar
  de crescer: pra encolher, os dois `vacuum` do cabeçalho, um de cada vez.
  **Aplicada em 2026-12-23** pelo Fernando; no mesmo dia o Claude, a pedido
  dele, terminou a fila no SQL Editor e rodou os dois `vacuum`. Saíram 151.701
  páginas de 148 dias (28/06 a 22/11), em levas de no máximo 17 s, e 107 foram
  poupadas. Banco: 372 MB antes dos dois passos, 323 sem o índice repetido,
  243 no fim (`events`: 301, 252 e 172). Conferido antes e depois: páginas de
  gente, os outros eventos, os robôs dos últimos 30 dias, a `robos_dia` e a
  `events_daily` idênticos; as 33 abas do /admin abrem sem erro.
- `20261221b` — limpeza das páginas antigas de robô, **passo 1: prepara**
  (`20261221b_robos_limpeza.sql`). Não apaga evento nenhum. Em 21/12 o banco
  tinha 385 MB dos 500 do plano gratuito, 300 deles na `events`, e 93% das
  páginas dela são de robô, já resumidas por dia na `robos_dia`. Tira o
  índice `events_anon_ts_idx` (49 MB, repetido do `events_anon_idx` e fora de
  qualquer migração), cria a `robos_limpa` sem ligar e mostra a prévia. E
  conserta uma armadilha antes que ela exista: refazer o resumo de um dia
  limpo contaria zero robô e gravaria por cima. Agora a `robos_dia` marca o
  dia (`limpo_em`), e a `robos_rollup` e a `events_rollup` respeitam.
  Sai só a página de robô, sem conta, com mais de 30 dias; fica a do
  navegador com `jserror` sem marca de robô, porque a `admin_erros` depende
  dela. **Não reaplicar a `20261218a` depois do passo 2**: ela traz as
  rotinas sem a proteção. **Aplicada em 2026-12-23** pelo Fernando.

  Ensaiadas no PGlite (2026-12-21) com 378 mil eventos: 27 RPCs do painel em
  1, 7, 30, 90 e 365 dias (107 respostas) iguais antes, depois do passo 1,
  depois da limpeza e depois de refazer o resumo de todos os dias; só o
  "Eventos guardados" da aba Medição cai. 125 mil páginas em 6 levas de menos
  de 0,1 s. Com a rotina antiga, um dia limpo ia de 1.304 páginas de robô pra
  2. Se o resumo não bate com o bruto, nada é apagado.
- `20261221a` — /admin: **índices** pro painel abrir com o banco frio
  (`20261221a_painel_indices.sql`). Em 19/12, na 1ª abertura em mais de um
  dia, a `admin_dashboard` levou 27,4 s (o limite é 30) e, recarregando, 1,9:
  era tudo leitura de disco. As páginas de gente ficam espalhadas entre as dos
  robôs (93% do `events`), e a `card_views` era lida inteira pra um top 20.
  Cria três índices, um deles com as colunas do painel dentro
  (`events_gente_idx`), e faz o vacuum do `events` passar a cada ~1% de linhas
  novas. Nenhuma função é recriada. No ensaio (PGlite, 380 mil eventos) as
  respostas de 5 RPCs em 1, 7, 30 e 90 dias saíram idênticas; leitura com o
  cache vazio: `admin_dashboard(30)` 45 → 11 MB, `admin_pulso` 55 → 6,
  `admin_jogos` 53 → 5, `admin_geo` 39 → 3,5, `admin_retention` 72 → 17.
  Limite novo: evento de gente com `props` acima de ~2,7 KB que não comprima é
  recusado (o maior do site tem ~1 KB). Aditiva, sem ordem com o JS.
  **Aplicada em 2026-12-21**; conferida no mesmo dia: gente e robô do painel
  batem com a `admin_robos` em 7, 30 e 90 dias. Falta medir com o banco frio.
- `20261222a` — /admin: o **retrato diário** volta a sair todo dia
  (`20261222a_retrato_diario.sql`). Em 21/12 a série de crescimento estava
  parada em 16/12, sem aviso, e a foto da coleção de um dia perdido não volta.
  A tarefa fazia ontem e hoje numa transação só, lia o save de todas as contas
  7 vezes e relia todas as páginas já abertas. Agora são duas tarefas, duas
  vezes por dia; a `metrics_snapshot` lê a coleção uma vez; e a
  `metrics_fecha` (nova) fecha os dias que faltam, inclusive o que ficou só
  com a foto das 00:05. O resultado mostra o que o pg_cron registrou.
  Ensaiada no PGlite (2026-12-21): mesmos números em 13 dias comparados, e a
  foto de hoje foi de 7,1 s pra 1,0 s com 120 saves. **Aplicada em 2026-12-22**:
  a foto do dia saiu em 1,8 s e 11 dias foram fechados em 1,5 s; 15/12 e 17 a
  20/12 ficam sem a foto da coleção (visitas e contas voltaram). Aditiva, sem ordem com o
  JS nem com a `20261221b/c`.
- `20261218a` — /admin: robô sai de um **resumo por dia**, não do `events`
  inteiro (`20261218a_robos_rapido.sql`). Em 17/12 a aba Robôs de 30 dias
  levou 32 s pra abrir a frio, e uma chamada passou dos 30 s (57014): a
  `admin_robos` relia ~204 mil pageviews a cada abertura, e a
  `admin_dashboard` (o portão do painel, que toda aba espera) relia as ~135
  mil páginas de robô só pra contar por dia. Tabela nova `robos_dia`
  (trancada), uma linha por dia fechado, guardada pela `events_rollup` das
  00:10; hoje e o dia que faltar são lidos ao vivo, pela mesma regra
  (`_robos_do_dia`). A `admin_robos` soma os dias, com as mesmas chaves; a
  `admin_dashboard` é a cópia da 20260914a com só as páginas de robô vindo do
  resumo. Navegadores do período = soma dos de cada dia (em produção, 18/12,
  os dois caminhos davam o mesmo número em 1, 7 e 30 dias). Depende da
  `20261217a`. ADITIVA e sem ordem com o JS. Pode aplicar duas vezes. Lê o
  `events` inteiro uma vez pra encher o passado: espere até um minuto.

  Ensaiada no PGlite (2026-12-18) com 378 mil eventos em 150 dias (259 mil
  páginas de robô): as duas RPCs respondem o mesmo de antes em 1, 7, 30, 90 e
  365 dias (só muda a ordem de empate no corte de uma lista). Lido do banco em
  30 dias: `admin_robos` 301 MB → 1,4 MB (1.203 → 18 ms), `admin_dashboard`
  185 → 44 MB (702 → 176 ms). Com dia faltando ou com o resumo vazio, mesma
  resposta; a correção retroativa seguida de `events_rollup` refaz o dia; se a
  conta de robô falhar, o `events_daily` é gravado do mesmo jeito; não admin
  recebe null e os ajudantes ficam sem execute.

  **Conferir depois de aplicar:** a consulta do fim do cabeçalho do arquivo
  (o guardado × a conta na hora: nenhuma linha), e no /admin › Técnico ›
  Robôs os 30 dias abrindo em poucos segundos com os mesmos números.

  **Aplicada em 2026-12-18** pelo Fernando ("Apliquei o SQL") e conferida no
  mesmo dia. Sem login, as RPCs e os ajudantes dão 401 e a tabela, 42501. Os
  dias já fechados batem com o medido antes de aplicar (58.833 páginas nos 30
  anteriores, 33.660 de `webdriver`), e a série soma o total.
  `admin_robos(30)`: 10 a 17 s → 0,3 a 1,4 s; `admin_dashboard(30)`: 3,0 s a
  quente e 12,2 s a frio → 1,3 a 3,0 s; a aba inteira, 32 s → 7 s. O banco
  estava quente (a migração tinha acabado de ler o `events`): falta ver uma
  abertura a frio. A `admin_dashboard(90)` ainda leva de 4 a 12 s, e o que
  resta dela não é robô.

- `20261217a` — robô: o **guard grava o motivo** de cada evento ter virado
  robô (`20261217a_robo_motivo.sql`). Em 16/12 os ~34 mil "Automatizados" de
  30 dias da aba Robôs eram quase todos o OAI-SearchBot (a busca do ChatGPT):
  diz quem é no user-agent, mas abre as cartas com o webdriver ligado, e a
  `admin_robos` testava o webdriver antes porque o user-agent nunca foi
  gravado. O `events_guard` é a cópia da 20261216a com o teste de
  user-agent e o de webdriver em duas variáveis (as mesmas expressões) e,
  em todo evento de robô, `props.bt` = `declarado` (o user-agent manda) /
  `webdriver` / `raspador`; o bt que o cliente mandar sai sempre, e gente
  nunca leva bt. A `admin_robos` usa o `bt` quando existe, recalcula como
  antes quando não, e devolve `sem_motivo` (o painel avisa enquanto houver).
  Não é retroativa: o user-agent antigo não existe. Sem tabela nova e sem
  update. ADITIVA e sem ordem com o JS. Pode aplicar duas vezes.

  Ensaiada no PGlite (2026-12-17) por cima da 16a + 16b: roda duas vezes;
  OAI-SearchBot e HeadlessChrome com webdriver saem `declarado`, Chrome comum
  com webdriver `webdriver`, o raspador `raspador` (com webdriver, `webdriver`;
  com user-agent de robô, `declarado`); sem user-agent e Googlebot seguem
  robô `declarado`; props nulo ganha `{bt}`, props em lista segue lista; o
  `bt` forjado sai da gente e é sobrescrito no robô; país, whitelist e as
  regras de gente (Singapura em inglês, iPhone, logado) intactos. Na
  `admin_robos`, o evento antigo segue a regra velha e entra no
  `sem_motivo`, e a série soma o total.

  **Conferir depois de aplicar:** a consulta do fim do cabeçalho do arquivo
  (os robôs novos chegam com `bt`; nenhum evento de gente com `bt`), e no
  /admin › Técnico › Robôs a nota de "Que tipo de robô" diz quantas páginas
  do período ainda vêm de antes.

  **Aplicada em 2026-12-17** pelo Fernando ("Subi o SQL") e conferida no
  mesmo dia: `rpc/admin_robos` anônimo segue 401 (e um nome inventado, 404);
  logado como admin, ela devolve o `sem_motivo`. Em ~1 min de observação,
  todo pageview de robô novo chegou com motivo (o `sem_motivo` do dia parou
  em 2.459 enquanto o total subia), e os novos foram para `declarado` e
  `raspador`, nenhum para `webdriver`. A de 30 dias, a frio, passou do
  tempo-limite uma vez (33 s) e respondeu em 23 s e 9 s nas seguintes; o
  painel já tenta de novo sozinho no 57014.

- `20261216b` — /admin: aba **Técnico › Robôs** (`20261216b_admin_robos.sql`).
  Aplicar **depois da `20261216a`** (usa a `_raspador_sg_cn` e a
  `robos_raspador`). Só a função nova `admin_robos(days)`, só leitura: páginas
  e navegadores-robô no período e no anterior, a parte do que foi aberto, o
  tipo de cada página (se identificam / automatizados / disfarçados de gente,
  recalculado na leitura), a série por dia, países, páginas e jogos. Sem
  tabela nova; execute só pro authenticated, que passa pelo `_is_admin()`.
  ADITIVA e sem ordem com o JS: sem ela, a aba mostra o aviso e o resumo
  antigo (Gente × robôs, robôs por dia). Pode aplicar duas vezes.

  Ensaiada no PGlite (2026-12-16) junto da 20261216a: devolve null pra quem
  não é admin; a série tem todos os dias do período e soma o total; os três
  tipos saem certos (o que a 20261216a marcou conta como disfarçado); o
  período anterior e o de 30 dias pegam o que devem.

  **Conferir depois de aplicar:** /admin › Técnico › Robôs (7 dias) mostra o
  raspador como "Disfarçados de gente" em 13–16/12 e Singapura/China no topo
  dos países.

  **Aplicada em 2026-12-16** pelo Fernando ("subi o SQL") junto da 16a:
  `rpc/admin_robos` anônimo responde 401 (`42501`), e a aba no ar (JS da PR
  #501, main d6388486) mostrou os dados de 30 dias logado como admin.

- `20261216a` — o **raspador de Singapura/China** de dez/2026 passa a contar
  como robô (`20261216a_robo_raspador_sg_cn.sql`). De 13/12 em diante, um
  navegador automático em data centers de SG/CN abriu dezenas de milhares de
  páginas de carta (borda: ~1,1 mil req/dia em 11–12/12 → 32 mil em 15/12),
  executando o nosso JS mas não o beacon do Cloudflare Web Analytics, com o
  user-agent girando entre 8 versões de Chrome/Edge. No /admin apareceu como
  ~1.000 visitas "Direto / app" por dia em `detail`, 98% de rejeição.
  Regra nova `_raspador_sg_cn` (os cinco juntos: país da borda CN/SG,
  navegador em chinês, computador, sem site de origem, sem conta), usada pelo
  `events_guard` (cópia da 20261110a + essa regra; whitelist e país do
  pageview intactos) e pela correção pra trás: navegador cujas páginas TODAS
  batem e que não fez nenhuma ação de produto, desde 01/12, vai pra
  `robos_raspador` (trancada) e os eventos dele viram `bot=true`; nada é
  apagado. Refaz `metrics_daily` (até hoje) e `events_daily` (até ontem) dos
  dias atingidos e devolve o antes × depois. Pode aplicar duas vezes (a 2ª
  devolve o relatório vazio). Prévia e desfazer no cabeçalho do arquivo.

  Ensaiado no PGlite (2026-12-16) com o guard da 20261110a e o
  `events_rollup` reais: marca só os navegadores que batem nos cinco sinais
  (o `page_time` deles junto), deixa de fora quem buscou, quem veio do
  Google, quem está logado, o celular, Singapura em inglês, o Brasil em
  chinês e o de antes de 01/12; reaplicar não muda nada; no guard novo, o
  `props` em lista não quebra o insert e as regras antigas (sem user-agent,
  Googlebot, webdriver, whitelist) seguem iguais.

  **Conferir depois de aplicar:** a contagem por dia da `robos_raspador`
  (consulta no fim do arquivo); na hora seguinte, os pageviews novos com
  `props->>'co' in ('CN','SG')` chegam com `bot = true`; e no /admin ›
  Audiência (7 dias) Singapura e China voltam pro tamanho de antes (22 e 2
  visitantes por semana).

  **Aplicada em 2026-12-16** pelo Fernando ("subi o SQL"): `robos_raspador`
  e `_raspador_sg_cn_candidatos` anônimos respondem 401; no /admin ›
  Audiência (7 dias), Singapura caiu de 732 para 49 visitantes e a China de
  488 para 70; na aba Robôs, o raspador aparece em 13–16/12.

- `20261208a` — /admin: o tráfego **pago** separado do orgânico, com a
  quebra por campanha e por anúncio (Aquisição › Canais;
  `20261208a_admin_pago.sql`). Só funções novas: `_pago(props)` (utm_medium
  de mídia paga — `paid_social`, `cpc`… — ou clique do Google Ads) e
  `admin_pago(days)`, pela 1ª página de cada visita. Sem tabela nova e sem
  mexer no `events_guard`: o `utm_medium` chega em `props.m` do pageview, que
  o shared.js grava desde o deploy do JS, com ou sem esta migração. ADITIVA e
  sem ordem com o JS: sem ela, a seção nova mostra o aviso. Pode aplicar duas
  vezes. Conferir com as consultas do cabeçalho do arquivo.

  **Aplicada em 2026-12-09** pelo Fernando ("SQL feito") e conferida por
  curl anônimo no mesmo dia: `rpc/admin_pago` e `rpc/_pago` respondem 401
  (`42501 permission denied for function …`), ou seja, existem e estão
  fechadas pro anon; um nome inventado (`admin_pago_nao_existe`) responde
  404 (`PGRST202`). O painel só mostra a seção quando o JS da PR #453 for pro
  ar.

- `20261130a` — libera os slugs `pcd` (Pokémon Carddass, Bandai, 1996–1997)
  e `pcda` (Pokémon Carddass Anime Collection, Bandai, 1998–1999, o jogo
  vintage das Partes 1–8 da série do anime) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261130a_add_pcda.sql`). Cópia da `20261129a` com o `pcda` a mais:
  **ela cobre a 20261129a**, que em 30/11 ainda não tinha sido aplicada
  (nenhuma linha do `pcd` no `card_views`), e, por ela, a `20261122b` e todas
  as de jogo anteriores. Só a lista muda. **Aplicar só esta**: qualquer uma
  das anteriores rodada depois dela tiraria o `pcda` (e a `20261122b`, também
  o `pcd`). Conferir com os `curl` do fim do arquivo: as views de `pcda-001`
  e de `pcd-p3-025` têm de **criar a linha** no `card_views` (o 204 sozinho
  não prova nada). **A próxima migração de jogo copia esta.**

- `20261129a` (Pokémon Carddass) — **NÃO aplicar: a `20261130a` já cobre o
  `pcd`.** Fica no repositório porque a PR #336 a publicou; rodada depois da
  `20261130a`, ela tiraria o `pcda`. O texto abaixo é o de quando ela era a
  pendente.

  Libera o slug `pcd` (Pokémon Carddass, Bandai, 1996–1997, o
  jogo vintage das Partes 1–4) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261129a_add_pcd.sql`). Cópia da `20261122b` (Rush of Ikorr, a última
  aplicada) com o `pcd` a mais: **ela cobre a 20261122b** e, por ela, todas as
  de jogo anteriores. Só a lista muda. Qualquer uma das anteriores rodada
  **depois** desta tiraria o `pcd`. Sem ela, a view de carta e o Preço da
  Comunidade do jogo novo são descartados em silêncio. Conferir com o par de
  `curl` do fim do arquivo: a view de `pcd-p3-025` tem de **criar a linha** no
  `card_views` (o 204 sozinho não prova nada). Substitui a `20261116a` da
  mesma PR (#336), que nunca foi aplicada e saiu do repositório: escrita antes
  do `herorush`, do `fma` e do `ikorr`, rodada hoje ela tiraria os três.
  **A próxima migração de jogo copia esta.**

- `20261122b` — libera o slug `ikorr` (Rush of Ikorr, Upper Deck, 2025+) nas
  duas whitelists de jogo (`card_views`/`increment_card_view` e
  `contribute_price`; `20261122b_add_ikorr.sql`). Cópia da `20261122a`
  (Fullmetal Alchemist Carddass, a última aplicada) com o `ikorr` a mais:
  **ela cobre a 20261122a** e, por ela, todas as de jogo anteriores. Só a
  lista muda. Qualquer uma das anteriores rodada **depois** desta tiraria o
  `ikorr`. Sem ela, a view de carta e o Preço da Comunidade do jogo novo são
  descartados em silêncio. Conferir com o par de `curl` do fim do arquivo:
  a view de `ikr-723958` tem de **criar a linha** no `card_views` (o 204
  sozinho não prova nada). O bloco de verificação foi copiado do da
  `20261122a` (o gerado à parte quebrou o SQL Editor naquela). A `20261116a`
  do Pokémon Carddass (PR #336), quando entrar, precisa do `ikorr` também.
  **A próxima migração de jogo copia esta.**

  **Aplicada em 2026-11-22** pelo Fernando ("feito") e conferida por curl
  anônimo no mesmo dia: antes não havia linha do `ikorr` no `card_views`; a
  view de `ikr-723958` respondeu 204 e criou a linha (`views: 1`); o
  `contribute_price` anônimo segue 401; um jogo inventado responde 204 e não
  cria linha; a linha do `fma` (`fma-f1-c-001`) continua lá.

- `20261122a` — libera o slug `fma` (Fullmetal Alchemist Carddass, Bandai
  2004–2005: o Alchemic Card Battle e as placas da Jumbo Carddass) nas duas
  whitelists de jogo (`card_views`/`increment_card_view` e
  `contribute_price`; `20261122a_add_fma.sql`). Cópia da `20261119a` (Marvel
  Hero Rush, a última aplicada) com o `fma` a mais: **ela cobre a 20261119a**
  e, por ela, todas as de jogo anteriores. Só a lista muda. Qualquer uma das
  anteriores rodada **depois** desta tiraria o `fma`. O Carddass Masters do
  FMA é o `cdm`, que já está na lista. Sem ela, a view de carta e o Preço da
  Comunidade do jogo novo são descartados em silêncio. Conferir com o par de
  `curl` do fim do arquivo: a view de `fma-f1-c-001` tem de **criar a linha**
  no `card_views` (o 204 sozinho não prova nada). A `20261116a` do Pokémon
  Carddass (PR #336, aberta) é anterior à `20261119a` e não tem nem o
  `herorush`: quando ela entrar, a lista dela precisa do `herorush` e do
  `fma`. **A próxima migração de jogo copia esta.**

  **Aplicada em 2026-11-22** pelo Fernando e conferida por curl anônimo no
  mesmo dia: a view de `fma-f1-c-001` respondeu 204 e criou a linha no
  `card_views` (`views: 1`); o `contribute_price` anônimo segue 401; um jogo
  inventado responde 204 e não cria linha. A view de `mhr-bp01-001-mr` também
  criou a linha do `herorush`, o que confere a lista inteira e fecha a
  verificação que faltava na `20261119a`. A primeira tentativa falhou no SQL
  Editor (42601, linha 105) porque o bloco de verificação do fim tinha saído
  quebrado na geração do arquivo; o erro de sintaxe barra o script inteiro, e
  nada foi aplicado até a versão corrigida.

- `20261121a` — /admin: o BLOG post por post (`20261121a_admin_blog.sql`).
  A `20261231a` refaz esta função: não reaplicar depois dela.
  O `path` do evento é o 1º segmento do endereço, então `/blog` (a lista) e
  `/blog/<post>` viravam o mesmo "blog": o painel sabia quanta gente passou
  pelo blog e nada de qual post. Desde o deploy da mesma PR o cliente manda
  `props.bp` em todo evento de página de post (`"<post>"`, ou
  `"<idioma>/<post>"` na tradução). Esta cria a `admin_blog(days)`, que cruza
  o `bp` com a tabela `posts`: por post, leitores e leituras nos dois
  períodos, visitas que começaram nele, leitores que seguiram pra fora do
  blog, tempo mediano, cartas marcadas e cliques em loja na página e contas
  criadas depois de ler; o mesmo por categoria, jogo e assunto; o canal e a
  origem da visita (no blog e por post); país, aparelho e idioma da versão
  lida; a lista `/blog` → post; a série por dia; `desde` e `comparavel`. Só
  conta endereço que é de post publicado. O guard não muda (não filtra chave
  de `props`, só o tamanho). **Sem histórico**: só existe post a partir do
  deploy. Aditiva e sem ordem com o JS: sem ela, a aba Conteúdo › Blog mostra
  o aviso amarelo, e o `bp` que chegar até lá aparece quando ela entrar
  (dentro do período).

  Ensaiada em 2026-11-21 no PGlite com as funções reais do repo (`_canal`,
  `_is_admin`, `_int`) e a tabela `posts` da 20260930b, aplicada três vezes.
  Sem evento: os 4 publicados zerados, rascunho e agendado fora. Com 28
  eventos montados à mão, mais de 70 conferências: leitor que volta (2 leituras, 1
  leitor), visita que começa no post × que vem da home, barra no fim do
  endereço, tradução (`pt/<post>` de um post em inglês conta na versão pt),
  canal da 1ª página da visita (busca, social, campanha, IA, direto), quem
  seguiu pro catálogo, conta criada depois de ler (a criada ANTES não
  conta), carta marcada e clique em loja no post, mediana do tempo com o
  teto de 30 min, período anterior, robô fora, endereço que não é post
  (inexistente, rascunho, agendado, 500 letras) fora, `props` número/lista
  sem erro, `comparavel` falso e verdadeiro, `days` fora do intervalo,
  não-admin/sem JWT/`anon` barrados e os 30 s no `proconfig`. Com 200 mil
  eventos, `admin_blog(30)` levou 1,1 s no PGlite (a `admin_blog(7)`, 0,3 s).

  Conferir depois de aplicar:
  ```sql
  select proname, proconfig from pg_proc where proname = 'admin_blog';  -- statement_timeout=30s
  -- uns minutos depois de abrir um post no site (medição ligada, e num
  -- navegador que não seja o da equipe):
  select props->>'bp' as post, name, count(*) from events
   where path = 'blog' and ts > now() - interval '1 hour' group by 1, 2 order by 3 desc;
  ```
  E, logado como admin: `/admin` › Conteúdo › Blog troca o aviso pela tabela
  dos posts.

  **Aplicada em 2026-11-21** pelo Fernando ("feito") e conferida por curl
  anônimo no mesmo dia: `POST /rest/v1/rpc/admin_blog` respondeu 401 com
  `42501` ("permission denied for function admin_blog": a função existe e
  está fechada pro `anon`), e um nome inventado respondeu 404 `PGRST202`.
  Falta o que só o dono vê: abrir Conteúdo › Blog logado depois do deploy e,
  com uma leitura de verdade, rodar a consulta do `bp` acima.

- `20261119a` — libera o slug `herorush` (Marvel Hero Rush, 2026+, edição em
  inglês) nas duas whitelists de jogo (`card_views`/`increment_card_view` e
  `contribute_price`; `20261119a_add_herorush.sql`). Cópia da `20261114c`
  (Dragon Ball Super Masters, a última aplicada) com o `herorush` a mais:
  **ela cobre a 20261114c** e, por ela, todas as de jogo anteriores. Só a
  lista muda. Qualquer uma das anteriores rodada **depois** desta tiraria o
  `herorush`. Sem ela, a view de carta e o Preço da Comunidade do jogo novo
  são descartados em silêncio. Conferir com o par de `curl` do fim do
  arquivo: a view de `mhr-bp01-001-mr` tem de **criar a linha** no
  `card_views` (o 204 sozinho não prova nada). **A próxima migração de jogo
  copia esta.**

  **Aplicada em 2026-11-19** pelo Fernando ("feito, SQL subido"). A
  verificação por curl anônimo ficou pra 2026-11-22, depois da `20261122a`
  (que reescreve a lista com o `herorush` junto): a view de
  `mhr-bp01-001-mr` respondeu 204 e criou a linha no `card_views`.

- `20261114c` — libera o slug `dbs` (Dragon Ball Super Card Game Masters,
  Bandai, 2017+, edição em inglês) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261114c_add_dbs.sql`). Cópia da `20261114b` (Shadowverse, a última
  aplicada) com o `dbs` a mais: **ela cobre a 20261114b** e, por ela, todas
  as de jogo anteriores. Só a lista muda. Qualquer uma das anteriores rodada **depois**
  desta tiraria o `dbs`. Sem ela, a view de carta e o Preço da Comunidade do
  jogo novo são descartados em silêncio. Conferir com o par de `curl` do fim
  do arquivo: a view de `dbs-650759` tem de **criar a linha** no
  `card_views` (o 204 sozinho não prova nada). **A próxima migração de jogo
  copia esta.**

  **Aplicada em 2026-11-14** pelo Fernando e verificada por curl anônimo no
  mesmo dia: a view de `dbs-650759` respondeu 204 e criou a linha no
  `card_views` (game `dbs`, 1 view); `contribute_price` anônimo segue 401;
  o `shadowverse` continua na lista.

- `20261113g` — libera o slug `hololive` (hololive OFFICIAL CARD GAME,
  Bushiroad/COVER, edição em inglês, 2025+) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261113g_add_hololive.sql`). Cópia da `20261113f` (narutotc, a última
  aplicada) com o `hololive` a mais: **ela cobre a 20261113f** e, por ela,
  todas as do dia 13. Só a lista muda. Qualquer uma das anteriores rodada
  **depois** desta tiraria o `hololive`. Sem ela, a view de carta e o Preço
  da Comunidade do jogo novo são descartados em silêncio. Conferir com o par
  de `curl` do fim do arquivo: a view de `holo-645575` tem de **criar a
  linha** no `card_views` (o 204 sozinho não prova nada). **A próxima
  migração de jogo copia esta.**

  **Aplicada em 2026-11-13** pelo Fernando e verificada por curl anônimo no
  mesmo dia: a view de `holo-645575` respondeu 204 e criou a linha no
  `card_views` (game `hololive`, 1 view); um jogo inventado (`hololivex`)
  respondeu 204 e não criou linha; `contribute_price` anônimo segue 401; as
  linhas do `narutotc` e do `grandarchive` continuam lá.

- `20261113e` — liberou o slug `duelmasters` (Duel Masters, Takara Tomy, o
  jogo japonês desde 2002; `20261113e_add_duelmasters.sql`). **Aplicada em
  2026-11-13** pelo Fernando, antes da `20261113f`, e verificada por `curl`
  no mesmo dia (a view de `dm-dm26rp3-s001` criou a linha; jogo inventado
  não cria; `contribute_price` anônimo segue 401; reconferida depois da
  `20261113g`: a view segue contando). **Não rodar de novo**: a lista dela
  para no `duelmasters`, e rodada hoje tiraria o `narutotc` e o `hololive`.
  A `20261113f` e a `20261113g` já levam o `duelmasters`.

- `20261113f` — libera o slug `narutotc` (Naruto Trading Cards, as cartas de
  coleção japonesas da Amada e da Ensky, 2004–2005) nas duas whitelists de
  jogo (`card_views`/`increment_card_view` e `contribute_price`;
  `20261113f_add_narutotc.sql`). Cópia da `20261113d` (grandarchive, a
  última aplicada; o arquivo dela está na PR #306) com o `narutotc` a mais:
  **ela cobre a 20261113d** e, por ela, a 13a, a 13b e a 13c. Só a lista
  muda. Qualquer uma das anteriores rodada **depois** desta tiraria o
  `narutotc`; e a `20261113e` (Duel Masters, em preparação; por isso a letra
  aqui é "f") precisa levar o `narutotc` se for aplicada depois. Sem ela, a
  view de carta e o Preço da Comunidade do jogo novo são descartados em
  silêncio. Conferir com o par de `curl` do fim do arquivo: a view de
  `ntc-ecc1-1` tem de **criar a linha** no `card_views` (o 204 sozinho não
  prova nada). **A próxima migração de jogo copia esta.**

  **Aplicada em 2026-11-13** pelo Fernando e verificada por curl anônimo no
  mesmo dia: a view de `ntc-ecc1-1` respondeu 204 e criou a linha no
  `card_views` (game `narutotc`, 1 view); um jogo inventado (`narutotcx`)
  respondeu 204 e não criou linha; `contribute_price` anônimo segue 401; as
  linhas do `vanguard` e do `grandarchive` continuam lá. Com ela ficam
  liberados os quatro jogos do Naruto de 13/11 (`narutoboruto`,
  `narutomythos`, `narutokayou` e `narutotc`). Depois dela, nenhuma das
  anteriores pode rodar de novo.

- `20261113d` — libera o slug `grandarchive` (Grand Archive TCG, Weebs of
  the Shore, 2023+) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261113d_add_grandarchive.sql`). Cópia da `20261113c` (vanguard, já
  aplicada) com o `grandarchive` a mais; só a lista muda, e ela continua
  sendo a **união do dia** (leva os slugs da 20261113a e da 20261113b, das
  PRs abertas). Leva também o `duelmasters`, da 20261113e que está sendo
  preparada: com o slug nas duas, a ordem entre elas não importa. A 20261113a, a 20261113b ou a 20261113c aplicadas **depois**
  desta tirariam o `grandarchive`. Sem ela, a view de carta e o Preço da
  Comunidade do jogo novo são descartados em silêncio. Conferir com o par de
  `curl` do fim do arquivo: a view de `ga-494129` tem de **criar a linha**
  no `card_views` (o 204 sozinho não prova nada).

  **Aplicada em 2026-11-13** pelo Fernando e verificada por curl anônimo no
  mesmo dia: a view de `ga-494129` respondeu 204 e criou a linha no
  `card_views` (game `grandarchive`, 1 view); um jogo inventado
  (`grandarchivex`) respondeu 204 e não criou linha; `contribute_price`
  anônimo segue 401; as linhas do `vanguard` continuam lá.

- `20261113c` — libera o slug `vanguard` (Cardfight!! Vanguard, Bushiroad,
  edição inglesa desde 2011) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261113c_add_vanguard.sql`). Cópia da `20261111f` (fftcg); só a lista
  muda. A lista é a **união do dia**: leva também `narutomythos`,
  `narutokayou` e `narutoboruto` (a 20261113a) e `dbsb`, `dbva` e `dbbw`
  (a 20261113b), das PRs abertas em 13/11 — ela cobre as duas. O contrário
  não vale: a 20261113a ou a 20261113b aplicadas **depois** desta tirariam o
  `vanguard`. Aplicar esta por último, ou só esta. Sem ela, a view de carta
  e o Preço da Comunidade do jogo novo são descartados em silêncio. Conferir
  com o par de `curl` do fim do arquivo: a view de `vg-727149` tem de
  **criar a linha** no `card_views` (o 204 sozinho não prova nada). **A
  próxima migração de jogo copia esta.**

  **Aplicada em 2026-11-13** pelo Fernando e verificada por curl anônimo no
  mesmo dia: a view de `vg-727149` respondeu 204 e criou a linha no
  `card_views` (game `vanguard`, 1 view); um jogo inventado respondeu 204 e
  não criou linha; `contribute_price` anônimo segue 401. Depois dela, nem a
  `20261113a` nem a `20261113b` podem rodar (tirariam o `vanguard`): os
  slugs das duas já estão na lista desta.

- `20261112b` — /admin: as LINHAS de cada jogo (`20261112b_admin_jogos_linhas.sql`;
  o `b` porque a 20261112a do mesmo dia é a dos erros). O jogo `naruto` junta
  o Card Game 2002~2006, o Data Carddass, o CCG e o Shippuden (o `onepiece`, o
  jogo de hoje, o Carddass e o Card Game 2002), e o evento só guardava o jogo:
  a aba Jogos dava tudo como "Naruto". Desde o deploy da mesma PR o cliente
  manda `props.ln` em todo evento de página `/games/<url>` de jogo com linhas
  (a chave da linha, ou `""` no principal). Esta refaz a `admin_jogos(days)`
  **igual** à 20261111g e soma `linhas` (jogo × linha nos dois períodos:
  visitantes, páginas, cartas, quem cadastrou, quem interagiu, cliques em loja,
  tempo; `"?"` = o evento sem `ln`), `linhas_desde` e `linhas_comparavel`. O
  guard não muda (não filtra chave de `props`, só o tamanho). **Sem
  histórico**: só existe linha a partir do deploy. Aditiva e sem ordem com o
  JS: sem ela, a aba Jogos mostra o aviso amarelo no lugar das sub-linhas, e o
  `ln` que chegar até lá aparece quando ela entrar (dentro do período).

  Ensaiada em 2026-11-12 no PGlite, em cima de TODAS as migrações do repo,
  aplicada três vezes: com os dados do ensaio da 20261111g, a nova devolve o
  MESMO que a velha (com 1, 7, 30 e 365 dias) fora as chaves novas, e
  `linhas` vazio. Com eventos do Naruto, 24 conferências à mão: principal
  (`ln` vazio), Data Carddass com o período anterior, CCG com clique em loja,
  "sem linha" (JS velho e scanner), clique de carta do One Piece numa página
  do Naruto indo pro `onepiece` sem puxar linha, `ln` comprido cortado em 16,
  robô fora, `props` número/lista sem erro, `linhas_comparavel` falso e
  verdadeiro, não-admin/sem JWT/`anon` barrados e os 30 s no `proconfig`. Com
  190 mil eventos, `admin_jogos(30)` levou o mesmo que a velha no PGlite.

  Conferir depois de aplicar:
  ```sql
  select pg_get_functiondef('public.admin_jogos(int)'::regprocedure) ~ '20261112b' as tem_linhas;  -- true
  select proname, proconfig from pg_proc where proname = 'admin_jogos';  -- statement_timeout=30s
  -- uns minutos depois de abrir /games/naruto-ccg no site:
  select props->>'ln' as linha, count(*) from events
   where game = 'naruto' and ts > now() - interval '1 hour' group by 1 order by 2 desc;
  ```

- `20261110a` — /admin: de onde vêm os visitantes (`20261110a_admin_geo.sql`).
  O painel não tinha país nenhum (só o Cloudflare via). O `events_guard`
  (cópia fiel da 20261009a) passa a carimbar `props.co` no pageview com as 2
  letras do cabeçalho `cf-ipcountry`: nunca o que o cliente manda, nada pra
  `XX`/`T1`, e **nada no app das lojas** (a declaração de dados delas diz
  "sem localização"). O IP continua sem ser guardado. RPC nova
  `admin_geo(days)`: visitantes por país no período e no anterior (cada
  visitante num país só), páginas, celular, logados, ativações, a série por
  dia dos 5 maiores e a cobertura. Lê só a janela (2 × days) e nasce com
  `statement_timeout = 30s`. **Sem histórico**: o mapa enche a partir do dia
  em que a migração entra, e a régua contra o período anterior só aparece
  quando ele inteiro tiver país. A política de privacidade (pt/en/es) ganhou
  o país na lista do que o pageview leva. Aditiva e sem ordem com o JS: sem
  ela, Resumo e Audiência mostram o aviso no lugar do mapa.

  **Não conferido em produção:** que o `cf-ipcountry` chega ao PostgREST (é o
  mesmo caminho do `cf-connecting-ip` que o `_client_ip` lê, mas o banco de
  produção não é lido pelas sessões). A 3ª consulta abaixo responde; Técnico ›
  Medição › País do visitante mostra a cobertura. Se não chegar, o plano B
  está no cabeçalho do arquivo.

  Ensaiada em 2026-11-10 no PGlite, em cima de TODAS as migrações do repo,
  aplicada três vezes. Guard, pelo trigger e como `anon`: carimba e mantém o
  resto do `props`; minúsculas viram maiúsculas; pageview sem `props` ganha
  só o país; o cabeçalho vence o `co` do cliente e, sem cabeçalho, o `co` do
  cliente some; `XX`, `T1`, vazio, 3 letras e lixo não carimbam; app Android
  e iOS ficam sem país; outro evento não leva; `props` que não é objeto
  (número, texto, lista) entra como antes, sem erro (o ensaio pegou isto: a
  1ª versão recusava o insert); robô segue robô, WebView do Android não vira
  robô, nome fora da lista segue descartado e contado, e o 61º evento do
  minuto segue barrado. `admin_geo` com números conferidos à mão: viajante
  (2 páginas em PT, 1 no BR) conta em PT com as 3 páginas; robô e app fora;
  ativação de antes do período não conta; país que sumiu aparece com zero;
  cobertura 8 de 9 páginas; período anterior sem país → `comparavel` falso;
  banco sem país nenhum → listas vazias; não-admin e sem JWT recebem null e
  o `anon` nem executa. Com 191 mil eventos em 200 dias: `admin_geo(30)`
  0,26 s (a `admin_pulso(30)`, 1,1 s) no PGlite.

  Conferir depois de aplicar:
  ```sql
  select pg_get_functiondef('public.events_guard()'::regprocedure) ~ 'cf-ipcountry' as carimba_pais;  -- true
  select proname, proconfig from pg_proc where proname = 'admin_geo';   -- statement_timeout=30s
  -- uns minutos depois, com uma visita de verdade no site:
  select props->>'co' as pais, count(*) from events
   where name = 'pageview' and ts > now() - interval '1 hour' group by 1 order by 2 desc;
  ```

- `20261109b` — fim do apoiador sem anúncio (`20261109b_sem_apoiador.sql`; o
  `b` porque a `20261109a` do mesmo dia é a do Carddass Masters).
  Decisão de 2026-11-09: o Sleevu fica 100% grátis e se paga só com anúncio,
  sem período pago sem anúncio. Desfaz a `20260928c`: `drop` da
  `apoio_status()`, da `admin_apoiador(text, int)`, da `admin_apoiadores()` e
  da tabela `apoiadores`. **Destrutiva:** a lista de quem apoiou some — o
  cabeçalho do arquivo tem o `select` pra guardar antes, se quiser. Sem ordem
  com o JS: o front novo não chama mais nada disto, e o antigo (cache do SW)
  recebe 404 na `apoio_status` e trata todo mundo como "não apoia", que é o
  comportamento novo.

  Conferir depois de aplicar:
  ```sql
  select to_regclass('public.apoiadores');                      -- null
  select proname from pg_proc
   where proname in ('apoio_status', 'admin_apoiador', 'admin_apoiadores');  -- 0 linhas
  ```

- `20261104a` — alarme de medição parada conta PESSOAS, não eventos
  (`20261104a_sentinela_pessoas.sql`). Em 2026-11-04 a aba Medição e o
  healthcheck acusaram "parou" em `card_added` (27,5 esperados) e
  `store_click` (8,2) sem nada quebrado: o site manda os dois, o guard aceita,
  `events_descartes` zerado, visitas logadas chegando. Em 31/10 UMA pessoa
  cadastrou a coleção numa noite (109 rajadas) e puxou a média pra 13,6/dia;
  um visitante fez 22 dos cliques em loja. As 4–5 contas que faziam esses
  eventos não voltaram depois de 31/10. A unidade do alarme passa a ser
  visitante × dia (a mesma pessoa conta uma vez por dia, faça 1 ou 100), com
  a mesma regra e os mesmos limites (3+/dia, zero em 48h, 6+ esperados), e o
  tráfego que escala o esperado também vira pessoas. A `_sentinela` ganha
  `pessoas48h`, `pessoas_dia` e `esperado_pessoas` (drop + create) e o
  `alerta` sai delas; as colunas em eventos ficam iguais, então o /admin de
  antes segue certo. Troca o índice `events_humano_ts_idx` pelo
  `events_humano_ts_anon_idx (ts, name, anon) where not bot` (a passada por
  nome precisa do anon e segue só no índice) e recria a `admin_health` com o
  `statement_timeout = 30s` da 20261031a. A `analytics_sentinela` não é
  tocada (mantém os 15 s). Aditiva e sem ordem com o JS; o `create index`
  segura os inserts no `events` por alguns segundos. Ensaiada no PGlite em
  cima da 20261004a → 17a → 31a, aplicada duas vezes, velha × nova lado a
  lado em 6 cenários: o caso de 04/11 sai do alarme (card_added 1,4
  pessoa/dia, store_click 2,1); page_time e vitrine parando com tráfego
  normal acendem nas duas; script fora do ar acende o pageview nas duas; fim
  de campanha não acende em nenhuma; store_click de 6 pessoas/dia zerado
  acende nas duas; banco vazio dá []. As colunas em eventos saem idênticas às
  da velha em todos. Com 270 mil linhas em 16 dias (~8× o de hoje): 213 ms
  (a velha, 79 ms), Index Only Scan no índice novo; anon segue sem acesso à
  `_sentinela`, `admin_health` null pra não-admin.

  Conferir depois de aplicar:
  ```sql
  select public.analytics_sentinela();   -- [] (card_added e store_click saem)
  select alvo, ultimas48h, pessoas48h, pessoas_dia, esperado_pessoas, alerta
    from public._sentinela() order by pessoas_dia desc;
  select indexname from pg_indexes
   where indexname in ('events_humano_ts_anon_idx', 'events_humano_ts_idx');  -- só o _anon_
  select proname, proconfig from pg_proc
   where proname in ('analytics_sentinela', 'admin_health');  -- 15s e 30s
  ```

- `20261006a` — blog em três idiomas (`20261006a_blog_traducoes.sql`;
  `docs/BLOG.md`, seção "Idiomas"). **Depende da `20260930b`**: aplicar as
  duas, nesta ordem (b primeiro). O post continua uma linha só: as colunas de
  sempre são a versão no idioma original e a coluna `traducoes` guarda as
  outras (pt/en/es); o trigger da 20260930b é refeito pra limpar as
  traduções, montar `versoes` (o resumo leve que a lista lê) e juntar as
  cartas de todas as versões em `card_refs`, e o histórico passa a guardar as
  traduções. Aditiva e sem ordem com o JS: antes dela, a borda e o `blog.js`
  pedem de novo sem as colunas novas e o blog segue só com as originais; o
  editor avisa pra aplicar. Ensaiada em 2026-10-06 no PGlite em cima da
  20260930b, aplicada duas vezes: 19 cenários — só pt/en/es e nunca o
  idioma original, campo desconhecido fora, versão vazia some, teto = 23514,
  `versoes`/`card_refs` forjados recalculados, cartas de todas as versões,
  histórico com a tradução anterior, anon lê só o publicado, conta comum não
  altera, 301 do endereço antigo segue.

  Conferir depois de aplicar:
  ```sql
  select column_name from information_schema.columns
   where table_schema = 'public' and table_name = 'posts'
     and column_name in ('traducoes', 'versoes');                      -- 2 linhas
  select column_name from information_schema.columns
   where table_name = 'post_revisions' and column_name = 'traducoes';  -- 1 linha
  ```
  E, logado: no `/blog-editor`, o post mostra as abas Português · English ·
  Español em cima do título.

- `20261004a` — alarme de medição parada leva o tráfego em conta
  (`20261004a_sentinela_trafego.sql`). Em 2026-10-04 o healthcheck ficou
  vermelho com "parou de chegar: scan_open" sem nada quebrado: a campanha paga
  acabou em 01/10, os visitantes caíram de ~250 pra ~15 por dia e o esperado
  de aberturas do scanner em 48h passou a menos de 1. Agora o zero só alarma se
  a contagem dos 14 dias anteriores, escalada pela razão de pageviews (48h ÷
  14 dias), esperava 6 ou mais — o `pageview` fica na regra antiga, senão ele
  nunca acusaria a própria queda. Recria `_sentinela` (drop + create: ganhou
  `esperado48h` e `alerta`), `analytics_sentinela` e `admin_health`; o retorno
  anônimo segue só com nomes. **Até aplicar, o healthcheck fica vermelho todo
  dia até ~11/10.** Aditiva e sem ordem com o JS. Testada no PGlite em cima
  das funções da 20260928a, aplicada duas vezes: a regra velha reproduz o
  falso alarme; a nova não acende com a campanha acabada (esperado 0,2),
  acende com o evento zerado e o tráfego normal (7,6), acende o `pageview`
  quando ele para, por loja no `store_click`, ignora robô e devolve null pra
  não-admin no `admin_health`.

  Conferir depois de aplicar:
  ```sql
  select public.analytics_sentinela();   -- [] (o scan_open sai)
  select alvo, ultimas48h, media_dia, esperado48h, alerta
  from public._sentinela() order by media_dia desc;
  ```

- `20261003a` — erros de JS v2 no /admin (`20261003a_erros_v2.sql`;
  docs/PLANO-TECNICO.md, D0/D3). Cria a `admin_erros(days)`, só leitura, com o
  portão de admin de sempre: os erros separados em **celular × desktop**, sem
  robô, com o mesmo bug numa linha só entre levas (a `error_summary` agrupava
  pela fonte com o hash do arquivo — uma linha por deploy). O aparelho vem do
  próprio evento quando ele traz (`props.d`, o envio v2 de 2026-10-03) e, nos
  eventos de antes, do pageview do mesmo navegador anônimo — vale
  **retroativo**, a campanha inteira aparece separada. Aditiva e sem ordem com
  o JS: sem ela, a aba Técnico › Qualidade mostra a tabela antiga com o aviso
  pra aplicar. Testada no PGlite (aplicada duas vezes) com eventos v1 e v2,
  robô por webdriver, duas levas do mesmo bug e não-admin (devolve null).

  Conferir depois de aplicar (no app, logado como admin, a aba Qualidade
  troca a tabela antiga pela chave Todos | Celular | Desktop), ou aqui:
  ```sql
  select proname from pg_proc where proname = 'admin_erros';  -- 1 linha
  ```

- `20260930b` — blog (`20260930b_blog.sql`; o `b` porque a `20260930a` do mesmo
  dia é a do Star Wars). Cria o papel de editor do blog (`blog_editores`,
  tabela trancada, SEPARADA do `is_admin`), a tabela `posts` com RLS
  (visitante lê só o publicado com data passada; editor lê e escreve tudo), o
  histórico (`post_revisions`), o redirecionamento de endereço antigo
  (`post_redirects`) e o bucket público `blog-media` no Storage, com escrita
  só de editor. A semente põe a conta com `is_admin` (a do dono) como editor.
  Aditiva e sem ordem com o JS: antes dela, `/blog` diz "nenhum post ainda" e
  o `/blog-editor` pede pra aplicar. Ver `docs/BLOG.md`.

  Testada em 2026-09-30 no PGlite com esqueleto do Supabase (papéis
  anon/authenticated, `auth.uid()`, `profiles`, `storage.buckets/objects`),
  aplicada duas vezes seguidas: 18 cenários — semente, `blog_me`, tabela de
  editores ilegível, só editor cria/edita/apaga, rascunho e agendado
  invisíveis pro anon, `card_refs` do corpo (forjado ignorado), histórico
  podado em 40, 301 só pra endereço que já foi ao ar, Storage só no bucket
  do blog, e admin tirado da lista vira leitor comum (papéis desconectados).

  Conferir depois de aplicar:
  ```sql
  select count(*) from public.blog_editores;                                  -- 1 (o dono)
  select to_regclass('public.posts'), to_regclass('public.post_revisions');   -- não nulos
  select public, file_size_limit from storage.buckets where id = 'blog-media'; -- t | 5242880
  ```
  E, logado: `/blog-editor` abre a lista de posts (vazia) em vez do aviso.
  Pra pôr outra pessoa como editora: `docs/BLOG.md`, seção "Quem escreve".

- `20260928b` — precisão do scanner (`20260928b_scanner_precisao.sql`; o `b` porque
  a `20260928a` do mesmo dia é a do Analytics 2.1): recria a `admin_funnel` da `20260923a`
  com todas as chaves de antes e mais `ambiguas`, `pela_foto`, `trocou` e
  `digitou` (em `scan`) e `ambiguas`/`trocou` (em cada linha de
  `scan_jogos`), somando os contadores novos do `scan_done` (`amb`, `vis`,
  `troca`, `dig` — ver docs/BACKEND.md). Aditiva e sem ordem com o JS: o
  `scan_done` já está na whitelist e props novas passam; até ela entrar, o
  `/admin` mostra o aviso "aplique a 20260928b" na seção Precisão do scanner.
  Quem aplicou pelo link da branch, quando o arquivo ainda se chamava
  `20260928a_scanner_precisao.sql`, já está com ela: o SQL é o mesmo.

  Testada em 2026-09-28 no PGlite (Postgres em WASM) com um esqueleto
  (auth.uid, profiles, events): sem admin devolve null; com admin, as chaves
  antigas continuam e as novas somam; `scan_done` do JS antigo (sem os campos)
  conta zero; valor forjado (`"x"`, `"<script>"`, `-1`) é ignorado sem
  derrubar a RPC.

  Conferir depois de aplicar:
  ```sql
  select p.prosrc like '%pela_foto%' from pg_proc p where p.proname = 'admin_funnel'; -- true
  ```
  E, logado como admin, abrir `/admin` › Funil: a seção "Precisão do scanner"
  troca o aviso pelos números.

- `20260914a` — painel `/admin` 2.0. Três coisas num arquivo só, todas
  aditivas: (1) `events.uid`/`events.bot` preenchidos pelo `events_guard`
  (mesma whitelist de nomes da `20260830a`); (2) trigger `profiles_admin_guard`,
  que impede uma conta de marcar o próprio `is_admin` pela API; (3) RPC
  `admin_dashboard(days)`, que alimenta as abas novas. O front já está
  preparado pra ausência dela: sem a RPC, o `/admin` mostra o painel antigo com
  um aviso amarelo; com ela, as abas aparecem sozinhas.

  Testada em 2026-09-14 num PostgreSQL 16 local com um esqueleto do esquema
  (auth.users, profiles, collections, shares, deck_views, card_views, events):
  nome fora da whitelist descartado; `Googlebot/`, `HeadlessChrome` e
  `props.wd=1` viram `bot=true` e `CUBOT_X18` (celular) não; JWT de usuário
  preenche `uid`; UPDATE/INSERT de `is_admin` com JWT `authenticated` não sobe e
  pelo SQL sobe; RPC devolve null pra não-admin e o jsonb completo pra admin.

  Conferir depois de aplicar:
  ```sql
  select column_name from information_schema.columns
   where table_name = 'events' and column_name in ('uid', 'bot');   -- 2 linhas
  select tgname from pg_trigger where tgname in ('events_guard', 'profiles_admin_guard'); -- 2
  ```
  E, logado como admin, abrir `/admin`: as abas aparecem e o aviso amarelo some.

### Já aplicadas (verificado em produção)

- `20261114b` — libera o slug `shadowverse` (Shadowverse: Evolve,
  Bushiroad/Cygames, edição em inglês, 2023+) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261114b_add_shadowverse.sql`). Cópia da `20261113h` (Saint Seiya, numa
  PR ainda aberta) com o `shadowverse` a mais: **ela cobre a 20261113h e a
  20261113g**, então dispensa a 13h se esta rodar primeiro. Só a lista muda.
  Qualquer uma das anteriores rodada **depois** desta tiraria o
  `shadowverse`. Conferida antes de escrever: nenhuma linha do `card_views`
  em produção tem jogo fora da lista nova (GET anônimo, 14/11/2026).
  Conferir depois de aplicar com o par de `curl` do fim do arquivo: a view
  de `shv-502257` tem de **criar a linha** no `card_views`.

  **Aplicada em 2026-11-14** pelo Fernando e verificada por curl anônimo no
  mesmo dia: a view de `shv-502257` respondeu 204 e criou a linha no
  `card_views` (game `shadowverse`, 1 view); um jogo inventado
  (`shadowversex`) respondeu 204 e não criou linha; `contribute_price`
  anônimo segue 401; a linha do `hololive` continua lá. Com ela, a
  `20261113h` (Saint Seiya) **não precisa mais rodar**: os três slugs dela
  já estão aqui, e rodada agora tiraria o `shadowverse`.
  Era `20261114a` até o merge: outra sessão aplicou no mesmo dia a
  `20261114a_erros_sem_ruido`, e a letra mudou pra não confundir as duas (o
  conteúdo é o mesmo que rodou).
  **A próxima migração de jogo copia esta.**

- `20261113h` — libera os slugs dos três jogos vintage de Saint Seiya
  (`seiya` = Saint Seiya Carddass, `seiyatc` = Trading Collection da Amada,
  `seiyacr` = Crusade) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261113h_add_seiya.sql`). Cópia da `20261113g` (hololive, a última
  aplicada) com os três slugs a mais: **ela cobre a 20261113g** e todas as
  anteriores (o `duelmasters` da 13e, o `narutotc` da 13f e o `hololive` da
  13g). Só a lista muda. Qualquer uma das anteriores rodada **depois** desta tiraria os
  três. A primeira versão, como 20261113g, falhou no SQL Editor (23514, o
  CHECK violado pela linha do `hololive` que já existia): esta substitui
  aquela, e rodá-la de novo é seguro. Sem ela, a view de carta e o Preço da
  Comunidade dos jogos são descartados em silêncio (a coleção não depende
  dela). Conferir com o par de `curl` do fim do arquivo: a view de
  `ss-cd02-1` tem de **criar a linha** no `card_views` (o 204 sozinho não
  prova nada), um jogo inventado não cria, e o `contribute_price` anônimo
  segue 401. A `20261114b` (Shadowverse) já copiou esta.

  **Aplicada em 2026-11-13** pelo Fernando e verificada por curl anônimo no
  mesmo dia: as views de `ss-cd02-1`, `sstc-2000-001` e `sscr-01-b-u-001`
  responderam 204 e criaram as linhas no `card_views` (games `seiya`,
  `seiyatc` e `seiyacr`, 1 view cada); um jogo inventado (`seiyax`) respondeu
  204 e não criou linha; `contribute_price` anônimo segue 401; as linhas do
  `hololive`, do `narutotc` e do `grandarchive` continuam lá.

- `20261114a` — /admin: "Erros a cada mil páginas" sem o ruído que o site
  deixou de mandar (`20261114a_erros_sem_ruido.sql`). Em 14/11 o Resumo
  marcou 102,5 (antes 35,1); dos 551 erros dos 30 dias, 460 eram quatro
  ruídos que não quebram nada e que o cliente parou de mandar na mesma PR
  (#312): falha da AwesomeAPI que a reserva de câmbio cobriu (187), preload
  da fonte/prefetch de preço que não carregou (104, quase tudo robô),
  transição entre páginas pulada pelo navegador (87) e carteira de cripto
  (80, um navegador). A `admin_pulso` tira os quatro do histórico também,
  pra régua de antes e de depois ser a mesma, e passa a contar o jserror v1
  sem `k`, que o filtro de CSP da 20261112a descartava por NULL. Só o
  `erros` muda; o resto sai idêntico (ensaio PGlite 12a × 14a). **Cobre a
  20261112a**: rodar a 12a depois desta traz o ruído de volta. Conferir com
  `select pg_get_functiondef('public.admin_pulso(int)'::regprocedure) ~ 'json-rpc'`
  (true) e o Resumo do /admin com 30 dias (esperado perto de 17).

  **Aplicada em 2026-11-14** pelo Fernando, antes do merge da PR #312 (a
  ordem não importa: o admin.js não lê o `migration` que volta).

- `20261112a` — /admin: "Erros a cada mil páginas" com a mesma régua
  (`20261112a_erros_mesma_regua.sql`). Em 12/11 o Resumo marcou 413,7 (antes
  96,7), sem o site quebrar (144 páginas de produção abertas: zero erro de
  JS). Causa principal: o monitor de scripts do Cloudflare (Page Shield) põe
  numa amostra das respostas um CSP **Report-Only** com `connect-src 'none'`,
  que acusa o próprio site e o Supabase sem barrar nada, e o `theme.js`
  mandava cada acusação como `jserror` k=csp (até 8 por página). O cliente
  agora larga o só-relatório e marca o bloqueio de verdade com `cb`; a
  `admin_pulso` conta CSP só com a marca. Causa secundária: a conta dividia
  todo `jserror` não-robô pelas páginas de gente, e três públicos entravam só
  no numerador: o navegador automatizado com user-agent comum (a página vira
  bot pelo `wd`, o erro não levava a marca — agora leva), o navegador da
  equipe (não manda página) e quem desligou a medição (erro sem `anon`).
  Agora o `erros` (atual, anterior e série) conta só o erro de navegador com
  página de gente na janela. Retroativo, sem mexer em dado. Nasce com
  `statement_timeout = 30s`. Aditiva e sem ordem com o JS.

  Ensaiada em 2026-11-12 no PGlite: a velha (20261009a) × a nova nos mesmos
  dados (gente, robô com e sem a marca, equipe, sem `anon`, CSP com e sem
  `cb`, período anterior), aplicada três vezes. Tudo idêntico menos `erros`;
  no cenário, 400,0 → 66,7 por mil; `proconfig` com os 30 s e execução só
  pra `authenticated`.

  Aplicada pelo Fernando em 2026-11-12, conferida no SQL Editor:
  `pg_get_functiondef('public.admin_pulso(int)'::regprocedure) ~ 'er_dia'`
  deu `true`.

- `20261111g` — /admin: o conteúdo por jogo (`20261111g_admin_jogos.sql`).
  O painel não dizia quais jogos são mais acessados, onde as pessoas mais
  interagem nem quantas cartas entram nas coleções de cada jogo: o que havia
  era o mosaico de páginas por jogo e o ESTOQUE das coleções salvas. RPC nova
  `admin_jogos(days)`, na janela da `admin_pulso` (período × anterior do
  mesmo tamanho, cortado na mesma hora do dia): por jogo, visitantes,
  páginas, logados, cartas cadastradas e quem cadastrou, ativações, quem
  interagiu (visitante do jogo que fez alguma ação de produto), scanner,
  cliques em loja, decks, importações, links, o tempo mediano por visitante
  e as cartas abertas (`card_views_daily`); por onde as cartas entraram
  (manual, scanner, planilha, lista); e as séries por dia dos 6 jogos com
  mais visitantes e dos 6 com mais cartas. **Retroativa**: só lê o que já
  chega (todo evento leva o jogo da página; o `card_added` existe desde a
  20260919a), então o histórico aparece inteiro quando ela entrar. O jogo é
  o da PÁGINA em que a pessoa estava; o clique em loja leva o da carta
  (`props.g`), como na `admin_demand`. Lê só a janela (2 × days) e nasce
  com `statement_timeout = 30s`. Aditiva e sem ordem com o JS: sem ela, a
  aba Conteúdo › Jogos mostra o aviso, o Resumo cai no recorte antigo
  (páginas por jogo) e o kit Para parceiros sai sem as cartas cadastradas.

  Ensaiada em 2026-11-11 no PGlite, em cima de TODAS as migrações do repo
  (só as duas do blog falham ali, por falta do `storage`), aplicada duas
  vezes. 20 conferências com números feitos à mão: visitante, páginas,
  logado, cartas (com `n` lixo virando 0 e via desconhecida virando
  manual), quem cadastrou, quem interagiu (ação sem página do jogo não
  entra), o clique em loja indo pro jogo da carta, o teto de 30 min no
  tempo, o vão entre o corte do período anterior e o começo do atual, robô
  e evento de antes da janela fora, cartas abertas por dia inteiro, jogo só
  com cartas abertas, totais sem somar jogo (quem viu dois jogos é um
  visitante), séries e topos; não-admin e sem JWT recebem null, o `anon`
  nem executa, e o banco vazio devolve listas vazias. Com 52 mil eventos em
  120 dias: `admin_jogos(30)` 1,5 s (a `admin_pulso(30)`, 19 s) no PGlite.

  **Aplicada em 2026-11-12** pelo Fernando e verificada por curl anônimo no
  mesmo dia: `admin_jogos` respondeu 401 / 42501 ("permission denied": existe
  e é fechada pro `anon`), contra o PGRST202 de uma função que não existe.
  Os números só se leem logado como admin, em Conteúdo › Jogos.

- `20261111f` — libera o slug `fftcg` (Final Fantasy Trading Card Game,
  Square Enix, os Opus desde 2016) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261111f_add_fftcg.sql`). Cópia da `20261111e` (palworld) com o `fftcg`
  a mais; só a lista muda. **Aplicada em 2026-11-12** pelo Fernando e
  verificada por curl no mesmo dia: `increment_card_view` com `fftcg` e
  `fftcg-132375` respondeu 204 e criou a linha no `card_views` (game
  `fftcg`, 1 view); um jogo inventado (`fftcgx`) respondeu 204 e não criou
  linha; `contribute_price` anônimo segue 401. Depois dela, nem a
  `20261111e` nem as anteriores podem rodar de novo (tirariam o `fftcg`).

- `20261111e` — libera o slug `palworld` (Palworld OFFICIAL CARD GAME,
  Bushiroad/Pocketpair, 2026) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261111e_add_palworld.sql`). Cópia da `20261111d` (godzilla) com o
  `palworld` a mais; só a lista muda. **Aplicada em 2026-11-12** pelo
  Fernando e verificada por curl no mesmo dia: `increment_card_view` com
  `palworld` e `pal-713882` respondeu 204 e criou a linha no `card_views`
  (game `palworld`, 1 view); `contribute_price` anônimo segue 401; um jogo
  inventado não cria linha. Depois dela, a `20261111d` não pode rodar de novo
  (tiraria o `palworld`).

- `20261111d` — libera o slug `godzilla` (Godzilla Card Game, Bushiroad,
  edição inglesa desde 2025) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261111d_add_godzilla.sql`). Cópia da `20261111c` com o `godzilla` a
  mais; só a lista muda. **Aplicada em 2026-11-11** pelo Fernando e
  verificada por curl no mesmo dia: `increment_card_view` com `godzilla` e
  `gzc-645821` respondeu 204 e criou a linha no `card_views` (game
  `godzilla`, 1 view); `contribute_price` anônimo segue 401. Copiada pela
  `20261111e` (palworld).

- `20261111c` — libera o slug `narutocg` (NARUTO CARD GAME, Bandai, 2027;
  até 2026-11-11 a linha `nrt-ncg` do `naruto`) nas duas whitelists de jogo
  (`card_views`/`increment_card_view` e `contribute_price`;
  `20261111c_add_narutocg.sql`). Cópia da `20261111b` com o `narutocg` a mais;
  só a lista muda. **Aplicada em 2026-11-11** pelo Fernando e verificada por
  curl no mesmo dia: `increment_card_view` com `narutocg` e `nrt-ncg-cp-001`
  respondeu 204 e criou a linha no `card_views` (game `narutocg`, 1 view);
  `contribute_price` anônimo segue 401.

- `20261111b` — libera os slugs `gcd` (Gundam Carddass) E `gw` (Gundam War)
  nas duas whitelists de jogo (`card_views`/`increment_card_view` e
  `contribute_price`; `20261111b_add_gw.sql`). Cópia da `20261111a` com o `gw`
  a mais. **Aplicada em 2026-11-11** pelo Fernando. Verificação por curl
  ainda não registrada: o par do fim do arquivo (view de `gw-s01-b-u-1` cria a
  linha; contribuição anônima segue 401). **Não aplicar a `20261111a`**: esta
  já a cobre, e aplicada depois ela tiraria o `gw` das whitelists.

- `20261109a` — libera o slug `cdm` (Carddass Masters, Bandai 1996–2009, a
  linha de cartas de coleção de várias IPs; entrou com o HUNTER×HUNTER) nas
  DUAS whitelists de jogo: `card_views`/`increment_card_view` e
  `contribute_price`. Cópia da `20261101a` com o `cdm` a mais; só a lista
  muda, conferido por diff. **Aplicada em 2026-11-09** pelo Fernando e
  verificada por curl no mesmo dia: `increment_card_view` com `cdm` responde
  204 **e cria a linha** (`{"card_id":"cdm-hxh-p1-29","views":1}`); o jogo
  inventado dá 204 sem criar nada; a contribuição anônima segue **401**; e a
  lista inteira continua valendo (as views de `dbz-s1-1` e `mb-db01-01`
  subiram de 1 pra 2). Sem prova direta, como nas anteriores: o
  `contribute_price` logado.

- `20261017a` — alarme de medição parada sem estourar o tempo do anônimo
  (`20261017a_sentinela_rapida.sql`). **Aplicada em 2026-10-17** pelo
  Fernando; de fora, a `analytics_sentinela` passou a responder 200 em
  ~0,6 s, e o healthcheck voltou a ficar verde. O motivo: o healthcheck
  ficava vermelho com "HTTP 500", que era o Postgres cancelando a consulta
  (57014) nos 3 s do anon, com a `_sentinela` lendo 16 dias de `events` três
  vezes na tabela. Criou o índice `events_humano_ts_idx` (que a `20261104a`
  troca pelo `_anon_`), reescreveu a `_sentinela` em duas passadas e pôs
  `statement_timeout = 15s` na `analytics_sentinela`.

- `20261101a` — libera o slug `dbz` (Dragon Ball Z CCG da Score, 2000–2006)
  nas DUAS whitelists de jogo: `card_views`/`increment_card_view` e
  `contribute_price`. Cópia da `20261001e` com o `dbz` a mais; só a lista
  muda, conferido por diff. A lista é a INTEIRA, com o `mbc`. **Aplicada em
  2026-11-02** pelo Fernando, sozinha, e verificada por curl no mesmo dia:
  `increment_card_view` com `dbz` responde 204 **e cria a linha**
  (`{"card_id":"dbz-s1-1","views":1}`); o Miracle Battle, que estava pendente
  na `20261001e`, também passou a contar (`mb-db01-01` criou a dele); o jogo
  inventado dá 204 sem criar nada; a contribuição anônima segue **401**. Sem
  prova direta, como nas anteriores: o `contribute_price` logado.

- `20261001e` (Miracle Battle) — **NÃO aplicar: a `20261101a` já cobre o
  `mbc`.** A lista dela é a da `20261101a` sem o `dbz`: rodada agora, tiraria
  o DBZ CCG das duas whitelists sem erro nenhum. O arquivo fica como registro,
  com o aviso no topo.

- `20261031a` — 30 s de tempo-limite nas RPCs do /admin
  (`20261031a_admin_tempo_limite.sql`). **Aplicada em 2026-10-31** pelo
  Fernando, no mesmo dia em que ele contou que "quase todas as vezes" o
  /admin abria em "Acesso restrito" na conta de admin e só aparecia depois de
  vários F5. O `authenticated` tem 8 s de `statement_timeout`, e a
  `admin_dashboard` (que é o portão do painel) é a consulta mais pesada do
  banco: com o cache frio ela passa do limite, o Postgres cancela (57014), o
  PostgREST devolve 500 e o JS lia isso como "não é admin". O JS foi
  corrigido na mesma PR (diz o motivo e tenta de novo sozinho no 5xx); esta
  migração dá a folga do lado do banco. Não há lista feita à mão: ela põe
  `statement_timeout = 30s` em toda `admin_*` que existia no banco, mais a
  `error_summary` e a `analytics_summary`, como a 20261017a fez com a
  `analytics_sentinela`. **Função criada ou recriada (`create or replace`)
  depois disto volta aos 8 s**: repita o SET no próprio create, ou rode esta
  migração de novo (é idempotente). Ensaiada no PGlite e aplicada duas vezes:
  o `search_path` e o grant ficam, `partner_report`/`apoio_status` não são
  tocadas e quem não é admin segue recebendo null. O tempo real da consulta
  com o cache frio NÃO foi medido (sem acesso ao banco daqui); a medição está
  no cabeçalho do arquivo.

  Conferência:
  ```sql
  select proname, proconfig from pg_proc
   where left(proname, 6) = 'admin_' or proname in ('error_summary', 'analytics_summary')
   order by 1;   -- toda linha com statement_timeout=30s
  ```

- `20261009b` — apagar a conta tira a conta das estatísticas
  (`20261009b_eventos_sem_conta.sql`). **Aplicada em 2026-10-09** pelo
  Fernando: a conferência de órfãs voltou **0** (nenhum evento ligado a
  conta que não existe mais). Desde a `20260914a` o `events_guard`
  grava em cada evento a conta do JWT (`uid`), e a política de privacidade
  revisada em 2026-10-09 (achado A11 do docs/PLANO-ANALYTICS-3.md) diz isso
  e promete que, ao apagar a conta, o vínculo some junto. A
  `delete_account` (fora do repo) não mexia em `events`. O que entra:
  - trigger `eventos_sem_conta` AFTER DELETE em `auth.users` → `events.uid =
    null` da conta que saiu (vale pra `delete_account`, pro painel do
    Supabase e qualquer outro caminho). Falha ali nunca impede apagar a conta;
  - índice parcial `events_uid_idx`;
  - limpeza retroativa das contas já apagadas.

  O evento fica (com o id aleatório do navegador): as visitas do passado não
  mudam, só deixam de contar aquela conta como logada. Aditiva, sem ordem com
  o JS, pode aplicar duas vezes. Testada no PGlite em cima de todas as
  migrações de analytics + a 20261009a, aplicada duas vezes: apagar a conta
  tira o uid dos 3 eventos dela e só dela, o evento continua, a conta órfã
  de antes sai na limpeza, e um erro forçado dentro da limpeza não impede o
  delete da conta.

  Conferir depois de aplicar:
  ```sql
  select tgname from pg_trigger where tgname = 'eventos_sem_conta';       -- 1 linha
  select count(*) from public.events e where e.uid is not null
    and not exists (select 1 from auth.users u where u.id = e.uid);       -- 0
  ```

- `20261009a` — /admin v3 (`20261009a_admin_v3.sql`;
  docs/PLANO-ANALYTICS-3.md). **Aplicada em 2026-10-09** (o Fernando rodou no
  SQL Editor). **Verificado em produção, sem login:** as seis RPCs de
  leitura (`admin_pulso`, `admin_paginas`, `admin_plataformas`,
  `admin_descartes`, `admin_notas`, `admin_anuncios`) respondem **401
  permission denied** (42501) pro anon — contra **404 PGRST202** de uma
  função inventada, o que prova que existem e estão fechadas — e a tabela
  `events_descartes` também volta 42501 pelo REST. **Contém a `20261006a` inteira** (o
  `events_guard` dela, com o limite por visitante): aplicada esta, a 06a não
  precisa rodar — e **não rode a 06a DEPOIS desta**, que ela tiraria o
  contador de descartes (sem quebrar mais nada). Aditiva e sem ordem com o
  JS: sem ela, as telas novas do `/admin` mostram o aviso "aplique a
  20261009a" e o resto do painel segue igual. O que entra:
  - `admin_pulso(days)` — o Resumo com o período ANTERIOR do mesmo tamanho,
    cortado na mesma hora do dia, a série dos dois, o que mais mudou (página,
    jogo, canal, origem, plataforma), as campanhas que começaram (viram
    marco no gráfico) e o cruzamento hora × dia da semana;
  - `admin_paginas(days, p_areas)` — páginas e ÁREAS do site (o mapa
    página → área vem do `AREAS` do admin.js): entradas, saídas, rejeição
    por visita, caminhos de área pra área, porta de entrada por canal;
  - `admin_plataformas(days)` — navegador × app da web instalado × Android ×
    iOS e a soma, com ativação, retenção, tempo e erros por plataforma,
    versões do app (`av`) e os números das lojas (`app_store_daily`);
  - `admin_anuncios()` — o `utm_content` (peça do anúncio) e o tipo de
    clique pago (`k`), que chegam desde 06/10 e nada lia;
  - `admin_descartes(days)` + tabela `events_descartes` — o guard passa a
    CONTAR o que descarta (nome fora da lista, tamanho, ritmo por visitante,
    ritmo por IP). Nome fora da lista ganha linha própria se parece nome de
    evento, até 20 por dia; o resto cai em `(outro)`;
  - marcos dos gráficos: tabela `admin_notas` + `admin_notas()`,
    `admin_nota_save`, `admin_nota_delete`;
  - números das lojas de app: tabela `app_store_daily` +
    `admin_app_loja_save` (do painel) e `app_store_import(p_key, p_linhas)`
    pro robô futuro, que entra pelo SHA-256 da chave guardado na tabela
    trancada `app_store_robo` (vazia = ninguém importa; mesmo desenho do
    `push_sender_key`).

  Testada em 2026-10-09 no PGlite, em cima de TODAS as migrações de
  analytics do repo (20260723a → 20261006a, com o esqueleto do Supabase),
  aplicada duas vezes seguidas. Cenário com números conferidos à mão:
  visitantes, visitas (30 min), novos, ativações, cartas, contas, erros e
  tempo mediano do período atual × anterior; entrada/saída/rejeição por
  página; visitantes DISTINTOS por área (quem viu Sets e uma carta conta
  uma vez); caminhos; plataforma por pageview e por navegador (Android >
  PWA > web), retenção D1/D7 por plataforma, conta logada em duas
  plataformas, versões; anúncios e clique pago; descartes (nome inventado
  com linha própria, `<script>` no balde, teto de 20 nomes por dia, tamanho,
  o 61º evento do mesmo visitante no minuto); `search_hit` passa no guard;
  WebView do Android (`; wv`) não vira robô; não-admin e sem JWT recebem
  null em tudo; marcos e números de loja validam dia, loja, métrica e
  faixa; o robô sem chave, com chave errada e com linhas ruins no lote.
  Carga: 200 mil eventos em 120 dias, 20 mil navegadores — `admin_pulso(90)`
  2,6 s, `admin_paginas(90)` 2,1 s, `admin_plataformas(90)` 1,5 s no PGlite
  (Postgres em WASM, bem mais lento que o do Supabase).

  Conferir depois de aplicar:
  ```sql
  select proname from pg_proc where proname in ('admin_pulso', 'admin_paginas',
    'admin_plataformas', 'admin_descartes', 'admin_notas', 'admin_anuncios') order by 1;  -- 6 linhas
  select pg_get_functiondef('public.events_guard()'::regprocedure) ~ '_descarta' as conta_descartes;  -- true
  select pg_get_functiondef('public.events_guard()'::regprocedure) ~ 'events:' as por_visitante;      -- true
  ```
  E, logado como admin, abrir `/admin`: o Resumo ganha a régua do período
  anterior, e Páginas, App e plataformas e Técnico › Marcos saem do aviso.

  Pra ligar o robô das lojas um dia (a chave crua fica SÓ no GitHub Secret):
  ```sql
  insert into public.app_store_robo values (encode(sha256(convert_to('<chave>', 'UTF8')), 'hex'));
  ```

- `20261006a` — limite de eventos por VISITANTE, não por IP
  **(no ar desde 2026-10-09 pela `20261009a`, que a contém: NÃO rodar
  esta sozinha agora — ela tiraria o contador de descartes do guard).**
  (`20261006a_eventos_por_visitante.sql`). O `events_guard` descartava calado o
  que passasse de 60 eventos/min por IP, e celular no Brasil sai por CGNAT
  (muita gente atrás do mesmo IPv4): na campanha paga, visitantes diferentes
  dividiam o mesmo balde e o excedente sumia sem erro (docs/PLANO-TECNICO.md,
  L10). Agora são 60/min por (IP, anon) e um teto de 600/min pro IP inteiro.
  O resto do guard é cópia fiel da 20260928a (o teste
  `tests/eventos-por-visitante.test.mjs` compara). Aditiva e sem ordem com o JS.

  Conferir depois de aplicar:
  ```sql
  select pg_get_functiondef('public.events_guard()'::regprocedure) ~ 'events:' as por_visitante;  -- true
  ```

- `20261001d` — libera o slug `weiss` (Weiß Schwarz) nas DUAS whitelists de
  jogo: `card_views`/`increment_card_view` e `contribute_price` (cópia da
  `20261001c` com o `weiss` a mais; só a lista muda, conferido por diff). A
  lista é a inteira, com o `sorcery` e o `harrypotter`: aplicada SOZINHA em
  2026-10-01, ela liberou também os jogos da `20261001b` e da `20261001c`,
  que não chegaram a rodar. Verificada por curl no mesmo dia:
  `increment_card_view` com `weiss` responde 204 **e cria a linha**
  (`{"card_id":"ws-674019","views":1}`); `sorcery` (`sor-522747`) e
  `harrypotter` (`hp-bs-8`) também criam a delas, e `wow`/`lotr` seguem
  contando; o jogo inventado dá 204 sem criar nada; a contribuição anônima
  segue **401**. Sem prova direta, como nas anteriores: o `contribute_price`
  logado. (A próxima migração de jogo copia a `20261001e`, que tem esta
  lista e mais o `mbc`.)

- `20261001c` (Harry Potter) e `20261001b` (Sorcery) — **NÃO aplicar: a
  `20261001d` já cobre as duas.** As listas delas são a da `d` sem o `weiss`
  (e a da `b` também sem o `harrypotter`): rodadas agora, tirariam esses
  jogos das whitelists em silêncio, e view de carta e Preço da Comunidade
  deles passariam a ser descartados (as funções só dão `return`). Os
  arquivos ficam como registro, com o aviso no topo.

- `20260929a` — robôs retroativos (`20260929a_robos_retroativos.sql`): tira da
  série de crescimento a rajada de julho/agosto. O "visitantes únicos em 30
  dias" do `/admin` (e do kit de parceiros) tinha um platô de exatos 30 dias
  (~28/07 a ~27/08, perto de 4.300 contra algumas centenas de verdade): milhares
  de navegadores que apareceram de uma vez e nunca voltaram — a assinatura de
  robô que executa JavaScript, em que cada página num navegador limpo nasce
  com um uuid novo. Entraram como gente porque antes da `20260914a` não havia
  `bot` e o pageview não levava contexto nenhum (nem aparelho, nem idioma, nem
  webdriver; user-agent nunca é guardado), então a regra é de comportamento:
  navegador **de passagem** (toda a história em 30 minutos, nunca voltou), que
  **não fez nada** além de ver página, com a 1ª visita numa **avalanche** (hora
  acima de max(25, 5 × a mediana das horas vizinhas), ou dia que, fora essas
  horas, ainda passa de max(150, 5 × a mediana dos dias vizinhos) — vizinhos =
  14 dias pra cada lado), e só **antes de 2026-09-15**. Até **27/07** a régua é
  mais apertada (10 por hora, 60 por dia): até o commit `09aa548` o localhost
  contava como visita, inclusive os navegadores automáticos de teste e de
  captura de tela, que abrem cada página num contexto limpo. Os eventos deles
  viram `bot=true` — nada é apagado —, a lista fica em `robos_retro` (trancada,
  pra desfazer) e a `metrics_daily` é refeita do 1º dia atingido até 30 dias
  depois do último, junto com a `events_daily`. O `card_views` (contador sem
  navegador) não tem como ser corrigido. Aplicada em 2026-09-29.
  **Verificado em produção, sem login:** a tabela `robos_retro` e a função
  `_robos_retro_candidatos` respondem **401 permission denied** (42501) pro
  anon — igual à `apoiadores` de controle e contra o **404** de antes (PGRST205
  na tabela, PGRST202 na função) —, então existem e estão fechadas. O SQL
  Editor avisa "destructive operations" e "table without RLS" pro
  `_serie_antes`: é a tabela TEMPORÁRIA do relatório (só existe naquela
  execução e a API não enxerga) e o update só liga o `bot` — o botão é **Run
  without RLS**; o "enable RLS" acrescenta um comando que o arquivo não
  precisa.

  Testada em 2026-09-29 no PGlite com as funções reais da `20260928a`
  (`metrics_snapshot`, `events_rollup`) e 120 dias sintéticos — base humana
  com gente que volta e que usa, uma rajada de 3.600 robôs em horas de 28/07,
  outra de 520 diluída no dia 20/08 (abaixo do piso por hora), três sessões de
  dev em julho (42 navegadores em 3 horas, 90 diluídos num dia, 48 em 6 horas
  abaixo das duas réguas), dois picos de gente de verdade (um dia cheio em
  julho, um viral em agosto) e robôs já marcados depois do corte: marcou os
  4.252 robôs das rajadas e das duas primeiras sessões (da terceira, 11 de 48
  — é o limite: abaixo de 10 por hora e 60 por dia não se separa de gente) e 42
  humanos de passagem das horas e dias de avalanche (nenhum que voltou, usou o
  site ou veio dos picos de gente); o MAU corrigido ficou a no máximo 4% do
  real e os dias fora das rajadas não mudaram; o robô depois do corte ficou
  intacto; reaplicar mudou zero dias; colar por cima da 1ª versão do arquivo
  (a de 4 parâmetros, sem a régua de dev) funcionou; a receita de desfazer
  devolveu a série de antes, dia a dia.

  A lista do que foi marcado, por dia (só leitura):
  ```sql
  select (primeira at time zone 'America/Sao_Paulo')::date as dia, motivo,
         count(*) as navegadores, sum(pageviews) as pageviews
    from public.robos_retro group by 1, 2 order by 1;
  ```
  No `/admin` › Visão geral › Crescimento (e no kit de parceiros), o platô sai
  da curva; em Técnico › Qualidade, esses dias aparecem como robô. Se um dia
  marcado tiver sido gente de verdade (campanha, post que viralizou), a receita
  de desfazer do cabeçalho devolve tudo, e o bloco 3 aceita limites mais
  apertados — `_robos_retro_candidatos(date '2026-09-15', 60, 300, 5)` — ou
  sem a régua de dev — `_robos_retro_candidatos(p_trava => date '2026-06-01')`.

- `20260928c` — apoiador sem anúncio (`20260928c_apoiador.sql`; **desfeita
  pela `20261109b`**, o apoiador saiu em 2026-11-09): tabela
  `apoiadores` (user_id, ate) TRANCADA pra API (RLS sem policy, sem grant),
  `apoio_status()` (a data da própria conta, pro `ads.js` e as
  Configurações), `admin_apoiador(quem, dias)` e `admin_apoiadores()` (aba
  Mercado › Vitrine do `/admin`). Aplicada em 2026-09-29. **Verificado em
  produção, sem login:** as três RPCs respondem **401 permission denied**
  (42501) pro anon — contra **404** de uma função inexistente, o que prova
  que existem e estão fechadas — e ler a tabela `apoiadores` pelo REST também
  volta 42501 (nenhum privilégio pro anon). Antes de aplicar, a mesma
  `apoio_status` dava 404 e o site tratava todo mundo como "não apoia".

  Antes, testada no PGlite com um esqueleto (auth.users, auth.uid, profiles,
  _is_admin): não-admin recebe null; soma no fim quando ainda vale e recomeça
  de hoje quando venceu; acha pelo e-mail (conta sem @, sem linha em
  `profiles`) ou pelo @ sem diferenciar maiúscula; 0 dias encerra; e-mail
  desconhecido e dias fora de 0..366 voltam erro; anon/authenticated não têm
  privilégio na tabela; apagar o auth.users leva a linha; reaplicar o arquivo
  é inofensivo.

- `20260927a` — vitrine (o espaço de anúncio das páginas de catálogo,
  `src/ads.js`, docs/PLANO-ADS.md): a whitelist do `events_guard` ganha
  `ad_view` e `ad_click` (cópia fiel da `20260923a`) e entra a RPC
  `admin_vitrine(days)` da aba Mercado › Vitrine do `/admin`. Aplicada em
  2026-09-28. **Verificado com as probes do `verifica-setup.mjs`** (com
  `user-agent` de robô, pra linha de teste nascer `bot=true` e ficar fora dos
  painéis): `ad_view` e `ad_click` gravam (42501 no RETURNING, igual ao
  `pageview` de controle), o nome inventado é descartado (`201 []`), e a RPC
  responde **401 permission denied** pro anon — contra **404 PGRST202** de uma
  função inexistente, o que prova que ela existe e está fechada.

  Antes, testada no PGlite (Postgres em WASM): a RPC soma servidos, vistos e
  cliques por criativo, posição, página, jogo e dia, e um POST forjado (prop
  que não é array, item-objeto, `<script>`, rótulo de 500 caracteres) é
  ignorado sem derrubar a RPC.

  Ficou registrado o tropeço da primeira tentativa: o texto colado no SQL
  Editor chegou cortado na linha 100 (de 164) e o Postgres respondeu
  `unterminated dollar-quoted string at or near "$$"` — o `end $$;` que fecha a
  função estava no pedaço que não veio. Nada foi aplicado pela metade (o
  Postgres analisa o lote inteiro antes de executar). Copiar pelo botão "Copy
  raw file" do GitHub trouxe o arquivo inteiro.

- `20260830a` — amplia a whitelist do trigger `events_guard` com cinco eventos
  de produto (E6). Aplicada em 2026-08-30. **Verificado por três probes** do
  `scripts/verifica-setup.mjs`: `export_done` grava, um nome inventado é
  descartado, e `pageview` (que sempre funcionou) serve de controle positivo.

  Fica registrado o erro que quase virou uma migração desnecessária: o teste
  usava `Prefer: return=representation`, que vira `INSERT ... RETURNING`, e o
  PostgreSQL aplica as políticas de **SELECT** à linha retornada. A tabela
  `events` não tem política de SELECT — isso é o desenho, não um defeito: nem o
  dono lê evento cru. Então a linha entra e o RETURNING não consegue lê-la de
  volta, e o erro é `42501 new row violates row-level security policy`, que
  parece recusa e é o **oposto**: só acontece se houve linha. Eu li isso como
  "existe uma segunda whitelist na política de RLS" e cheguei a escrever a
  migração `20260830b` pra consertar o que não estava quebrado. O dump completo
  das políticas (uma só: `events_insert_anyone`, INSERT, PERMISSIVE, PUBLIC,
  `with check (true)`) derrubou a teoria, e o controle positivo com `pageview`
  fechou. A `20260830b` foi apagada.

- `20261001a` — libera os slugs `wow` (World of Warcraft TCG) **e** `lotr`
  (The Lord of the Rings TCG, Decipher 2001–2007) nas DUAS whitelists de jogo:
  `card_views`/`increment_card_view` e `contribute_price` (cópia da
  `20260930d` com o `lotr` a mais; só a lista muda, conferido por diff).
  Aplicada em 2026-10-01, DEPOIS da `20260930d` (abaixo), que já tinha
  liberado o `wow`; esta reescreveu a lista por cima com os dois. Aplicada
  e verificada por curl: `increment_card_view` com `lotr` responde 204 **e
  cria a linha** (`{"card_id":"lotr-1r1","views":1}`); o jogo inventado também
  dá 204 mas não cria nada; o `wow` já tem a linha dele (`wow-16485`); a
  contribuição anônima segue **401**. Sem prova direta, como nas anteriores:
  o `contribute_price` logado com `lotr`. **Não rodar de novo depois da
  `20261001b`** (Sorcery): ela é esta com o `sorcery` a mais, e esta,
  rodada depois, tiraria o `sorcery` das duas whitelists em silêncio.

- `20260930d` — libera o slug `wow` (World of Warcraft TCG) nas DUAS
  whitelists de jogo: `card_views`/`increment_card_view` e `contribute_price`
  (cópia da `20260930c`, só a lista muda, conferido por diff). Aplicada em
  2026-10-01, ANTES da `20261001a`, e verificada por curl:
  `increment_card_view` com `wow` responde 204 **e cria a linha**
  (`{"card_id":"wow-16485","views":1}`); o jogo inventado também dá 204
  mas não cria nada; o `cyberpunk` segue com as linhas dele; a contribuição
  anônima segue **401**. **Não rodar de novo**: o WoW e o LOTR entraram em
  sessões paralelas, cada migração de jogo reescreve a lista INTEIRA
  (`docs/CATALOGO.md`, 4.5 e 5.5), e esta, rodada agora, tiraria o `lotr`
  das duas whitelists em silêncio. A próxima migração de jogo copia a
  `20261001a`.

- `20260930c` — libera o slug `cyberpunk` (Cyberpunk TCG) nas DUAS whitelists
  de jogo: `card_views`/`increment_card_view` e `contribute_price` (cópia da
  `20260930a`; fora do cabeçalho e dos exemplos de `curl`, só a lista muda,
  conferido por diff). A lista é a inteira e contém o `swu`. Aplicada em
  2026-09-30 e verificada por curl: `increment_card_view` com `cyberpunk`
  responde 204 **e cria a linha** (`{"card_id":"cpk-714162","views":1}`); o
  jogo inventado também dá 204 mas não cria nada; o `swu` segue com as linhas
  dele; a contribuição anônima segue **401**. Sem prova direta, como nas
  anteriores: o `contribute_price` logado com `cyberpunk`.

- `20260930a` — libera o slug `swu` (Star Wars: Unlimited, 15º jogo) nas DUAS
  whitelists de jogo: `card_views`/`increment_card_view` e `contribute_price`
  (cópia da `20260924a`, corpo idêntico conferido por diff). Aplicada em
  2026-09-30 e verificada por curl: `increment_card_view` com `swu` responde
  204 **e cria a linha** (`{"game":"swu","card_id":"swu-540407","views":1}`); o
  jogo inventado também dá 204 mas não cria nada; a contribuição anônima segue
  **401**. Sem prova direta, como nas anteriores: o `contribute_price` logado
  com `swu` (fecha contribuindo um preço numa carta do Star Wars pelo site).

- `20260924a` — **NÃO aplicar: a `20260930a` já cobre o `dbc`.** Ela liberaria
  o slug `dbc` (Dragon Ball Carddass) nas DUAS whitelists de jogo, mas a
  `20260930a` (Star Wars), aplicada em 2026-09-30, reescreve as mesmas três
  coisas (o CHECK de `card_views`, `increment_card_view` e `contribute_price`)
  com a lista completa, que já tem o `dbc` e o `swu`. Conferido por diff no
  mesmo dia: fora o `'swu'` nas três listas, o SQL executável das duas é
  idêntico. A lista da `20260924a` é essa mesma sem o `swu`, então aplicá-la
  agora tiraria o Star Wars das duas whitelists, e view de carta e Preço da
  Comunidade do `swu` passariam a ser descartados em silêncio (as funções só
  dão `return`). Colada inteira, hoje ela deve parar no CHECK (a linha
  `swu-540407` do teste de 30/09 viola a lista sem `swu`) e o SQL Editor
  desfazer o lote todo, mas é proteção por acaso: rodada em pedaços, as
  funções trocam sem erro nenhum. Ficou em "Pendentes de aplicar" até
  2026-09-30 porque as duas nasceram em sessões paralelas e cada migração de
  jogo reescreve a lista inteira (`docs/CATALOGO.md`, seção 5.5). O arquivo
  fica como registro, com o mesmo aviso no topo; a próxima migração de jogo
  copia a `20260930a`. O teste local de 2026-09-24 (PostgreSQL 16 com
  esqueleto: `dbc` grava; jogo inventado e id com `$` ou com quebra de linha
  no fim são descartados) vale pro corpo que está no ar, que é o mesmo.

  Em produção, em 2026-09-30, o `card_views` ainda não tinha linha do `dbc`
  (e do `swu`, só a do teste): com poucas horas de whitelist, a ausência não
  prova nada. A primeira linha do `dbc` fecha a prova, só lendo:
  ```bash
  curl -s "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/card_views?game=eq.dbc&select=card_id,views&limit=5" \
    -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL"
  ```

- `20260807c` — libera o slug `unionarena` (Union Arena, 13º jogo) nas DUAS
  whitelists de jogo: `card_views`/`increment_card_view` e `contribute_price`.
  Aplicada em 2026-08-07. Verificado: `increment_card_view` com
  `p_game=unionarena` responde 204 **e cria a linha** (`{"game":"unionarena",
  "card_id":"ua-576966","views":1}`); o controle com um jogo inventado também
  responde 204 mas **não** cria linha nenhuma — é isso que prova que a whitelist
  está filtrando, e não que a função virou passa-tudo. A contribuição anônima
  segue **401**, então o fechamento da `20260807b` sobreviveu ao
  `create or replace` (como esperado: replace preserva a ACL).
  O que ficou SEM prova direta: a whitelist do `contribute_price` para
  `unionarena` — testá-la exige um JWT de usuário logado. Fecha contribuindo um
  preço em qualquer carta do Union Arena pelo site.

- `20260807b` — revoga de PUBLIC/anon o EXECUTE de `contribute_price`.
  Aplicada em 2026-08-07: chamada anônima passou de HTTP 204 (executava e
  caía na guarda) pra **401 / 42501 permission denied**; a RPC de leitura
  continua 200 `[]` pra visitante sem conta.

- `20260807a` — base do Preço da Comunidade (`community_prices` +
  `contribute_price` + `community_price_for`). Aplicada em 2026-08-07:
  o agregado anônimo responde `[]`, a tabela crua devolve `[]` (RLS sem policy
  filtra tudo — é o comportamento certo, apesar de o comentário do arquivo
  dizer "negado") e a escrita anônima não grava. Ver a `b`, que fecha o EXECUTE
  que o PostgreSQL dá a PUBLIC por padrão.

- `20260804a` — visitas por deck (`deck_views` + `increment_deck_view` +
  `deck_views_for`). Aplicada e testada em 2026-08-04: a RPC de leitura
  responde `[]`, a leitura anônima da tabela funciona, INSERT direto é negado
  pela RLS (42501) e uuid inexistente não cria linha. É o que faz o "Em
  destaque" da galeria de decks ser por popularidade.

- `20260723a` — rate limit por IP em `events`/`increment_card_view`,
  `get_public_profile`, `error_summary`. Confirmado: as tabelas respondem e o
  guard de `events` descarta nome fora da whitelist.
- `20260723b` — lockdown de `public_profiles`. Confirmado: leitura anônima
  devolve `[]`.
- `20260724a` — slugs de YGO/Digimon/Riftbound no CHECK de `card_views`.
- `20260727a` — `kind='deck'` liberado em `shares` (destravou o publicar).
- `20260727b` — policy de UPDATE (e DELETE) do dono em `shares`. Aplicada em
  2026-08-04; republicar deixa de duplicar o deck na galeria. O teste de
  comportamento é logado (curl anônimo não exercita policy de
  `authenticated`): republicar um deck deve manter UMA linha por deck.
- `20260727c` — `user_id` fora da leitura ANÔNIMA de `shares`. Aplicada e
  verificada em 2026-08-04: pedir `user_id` devolve 42501, e as duas queries
  REAIS do app seguem funcionando pra visitante sem conta — o select da
  galeria (com os `data->>`) e o do viewer de deck (`data` inteiro). Conferir
  essas duas importa: o `revoke select` derruba o acesso amplo, então uma
  coluna esquecida no `grant` quebraria a galeria sem que o teste do
  `user_id` percebesse.

Como aplicar: SQL Editor do dashboard (colar o arquivo inteiro) ou
`supabase db push` com o CLI ligado ao projeto `dlnalopazitfdgnmdguu`.

## Verificação pós-aplicação

```bash
# Depois da B: paginar a tabela deve voltar VAZIO (antes voltava todo mundo)
curl -s "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/public_profiles?select=handle&limit=5" \
  -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL"
```

```bash
# A RPC pontual deve continuar respondendo (troque o handle por um real)
curl -s "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/get_public_profile?p_handle=fexpepe" \
  -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL"
```

E no site: abrir um perfil público deslogado, a wishlist ("quem tem à venda")
e o /admin (seção "Erros de JS" aparece depois da A).

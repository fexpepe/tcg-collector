-- ============================================================================
-- 20261221a — /admin: índices pro painel abrir com o banco frio
--
-- POR QUE: em 19/12, na 1ª abertura em mais de um dia, a `admin_dashboard`
-- (o portão do painel) levou 27,4 s, perto do limite de 30 s, mesmo depois da
-- 20261218a tirar dela a conta dos robôs. Recarregando logo em seguida, 1,9 s:
-- o tempo é todo de LEITURA DE DISCO. Medido num banco de ensaio com o volume
-- de produção (~380 mil eventos) e o cache vazio:
--   * 26 dos 45 MB são as páginas de GENTE dos 30 dias. São poucas linhas, mas
--     espalhadas entre as dos robôs (93% da tabela): quase cada uma custa uma
--     leitura separada, porque os índices de hoje não levam o `props` e o
--     banco tem que buscar a linha inteira;
--   * 12 MB são a `card_views` lida inteira (142 mil cartas) pra tirar um top
--     20 e uma soma.
-- A `admin_pulso`, a `admin_jogos` e a `admin_geo` (o Resumo) leem as mesmas
-- linhas espalhadas, e a `admin_retention` também.
--
-- O QUE MUDA: só índices e um ajuste do vacuum. NENHUMA função é recriada e
-- nenhum número muda.
--   1. `events_gente_idx`: os eventos de gente por nome e data, com todas as
--      colunas que o painel usa DENTRO do índice. As linhas ficam vizinhas e a
--      tabela nem é aberta.
--   2. `events_gente_anon_idx`: as páginas de gente por visitante, pra 1ª
--      visita e pro "voltou em 7+ dias".
--   3. `card_views_top_idx`: o top 20 lê 20 linhas; a soma lê só o índice.
--   4. Vacuum do `events` a cada ~1% de linhas novas (o padrão é 20%, umas
--      duas semanas daqui). Sem ele o banco não confia no índice pras páginas
--      recentes e volta a abrir a tabela. É barato: só passa pelo que entrou.
--
-- Leitura com o cache vazio, no ensaio:
--   admin_dashboard(30)  45,3 → 10,8 MB     admin_pulso(30)      55,3 → 6,3 MB
--   admin_dashboard(90)  75,5 → 12,9 MB     admin_jogos(30)      53,0 → 4,8 MB
--   admin_geo(30)        38,9 →  3,5 MB     admin_retention(30)  71,7 → 17,0 MB
--   admin_health()       16,3 → 10,4 MB
--
-- O LIMITE NOVO: uma linha de índice tem no máximo ~2,7 KB (já comprimida), e
-- o `events_guard` deixa entrar `props` de até 4 KB. Um evento de GENTE maior
-- que isso, e que não comprima, passa a ser recusado. O site não manda nada
-- perto: o maior é o jserror, com ~1 KB (300 da mensagem + 200 da origem + 3
-- quadros de 120). Evento novo com texto comprido precisa caber nisso.
--
-- ADITIVA e sem ordem com o JS. Pode aplicar duas vezes. Enquanto os índices
-- são criados (alguns segundos, até um minuto com o banco frio), a gravação de
-- evento espera: um ou outro desse intervalo pode se perder.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostrado no fim são os 3 índices com o tamanho de cada um.
--
-- Desfazer:
--   drop index if exists public.events_gente_idx, public.events_gente_anon_idx,
--     public.card_views_top_idx;
--   alter table public.events reset (autovacuum_vacuum_insert_scale_factor);
-- ============================================================================

-- ── 1) Os eventos de gente, com as colunas do painel dentro do índice ───────
create index if not exists events_gente_idx on public.events (name, ts)
  include (anon, uid, path, game, props) where not bot;

-- ── 2) As páginas de gente por visitante ────────────────────────────────────
create index if not exists events_gente_anon_idx on public.events (anon, ts)
  where name = 'pageview' and not bot and anon is not null;

-- ── 3) As cartas mais vistas ────────────────────────────────────────────────
create index if not exists card_views_top_idx on public.card_views (views desc);

-- ── 4) Vacuum mais frequente, pro índice valer também nos dias recentes ─────
alter table public.events set (autovacuum_vacuum_insert_scale_factor = 0.01);

-- O que ficou (o SQL Editor mostra o resultado do último comando).
select c.relname as indice, pg_size_pretty(pg_relation_size(c.oid)) as tamanho, i.indisvalid as valido
from pg_class c join pg_index i on i.indexrelid = c.oid
where c.relnamespace = 'public'::regnamespace
  and c.relname in ('events_gente_idx', 'events_gente_anon_idx', 'card_views_top_idx')
order by 1;

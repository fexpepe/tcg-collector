-- ============================================================================
-- 20261218a — /admin: robô sai de um resumo por dia, não do `events` inteiro
--
-- POR QUE: em 17/12 a aba Técnico › Robôs de 30 dias levou 32 s pra abrir com
-- o banco frio, e uma chamada passou do tempo-limite (57014, 30 s). A conta
-- refazia tudo a cada abertura: pra mostrar 30 dias e comparar com os 30
-- anteriores, a `admin_robos` lia ~204 mil pageviews do `events`, com o
-- `props` de cada um, quase tudo robô (93%). Medido em 18/12, da tela:
--   admin_robos(30)      15,1 s / 10,4 s / 17,4 s   (7 dias: 1,7 a 4,2 s)
--   admin_dashboard(30)  12,2 s a frio, 3,0 s a quente
-- A `admin_dashboard` entra na conta porque é o portão do painel: nenhuma aba
-- aparece antes dela, e ela também relia as ~135 mil páginas de robô do
-- período só pra contar quantas foram por dia. E o `events` só cresce.
--
-- Dia que já fechou não muda. Então ele é contado UMA vez, de madrugada, e
-- guardado pronto (o mesmo modelo do `metrics_daily`).
--
-- O QUE MUDA:
--   1. Tabela `robos_dia` (trancada): uma linha por dia de Brasília, com as
--      páginas e os navegadores de robô, as páginas de gente, quantas não têm
--      motivo gravado e, em `dados`, a quebra por tipo, país, página e jogo.
--   2. `_robos_do_dia(dia)`: a conta de UM dia direto do `events`. A regra do
--      tipo mora aqui, e é a da 20261217a sem mudar nada. Quem guarda e quem
--      lê ao vivo usam esta mesma função.
--   3. `robos_rollup(dia)` guarda um dia fechado. A `events_rollup` (a rotina
--      das 00:10) passa a chamá-la no fim: assim a correção retroativa que
--      refaz o resumo de um dia (20260929a, 20261216a) refaz o de robô junto.
--      Se a parte de robô falhar, o resumo dos eventos fica de pé.
--   4. `_robos_dias(de, até)`: os dias prontos da tabela e, AO VIVO, hoje e
--      qualquer dia que falte nela. Noite em que a rotina não rodou deixa a
--      tela mais lenta, nunca errada.
--   5. `admin_robos` soma esses dias. Mesmas chaves, mesmos números.
--   6. `admin_dashboard`: cópia da 20260914a em que só as páginas de robô
--      passam a vir do resumo, com o `statement_timeout = 30s` da 20261031a
--      no próprio create (create or replace apaga o ajuste). O cifrão do fim
--      da expressão numérica virou \Z, como na 20260923a (a regra abaixo).
--
-- NAVEGADORES: o do período passa a ser a SOMA dos de cada dia. Robô abre um
-- navegador novo a cada visita e não volta em outro dia: em 18/12, 1, 7 e 30
-- dias davam o mesmo número pelos dois caminhos (134.688 em 30 dias). Se um
-- dia algum voltar, ele conta uma vez por dia, e o painel diz isso.
--
-- ADITIVA e sem ordem com o JS. Depende da 20261217a (aplicada em
-- 2026-12-17). Pode aplicar duas vezes: o enchimento do passado só conta os
-- dias que faltam. Ele lê o `events` inteiro UMA vez, então esta demora mais
-- que as outras (espere até um minuto).
--
-- REGRA de sempre: nenhum cifrão dentro de corpo de função (o SQL Editor do
-- Supabase se perde, 24/09/2026).
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostrado no fim são os últimos 10 dias guardados.
--
-- Conferir depois de aplicar:
--   -- o guardado × a conta na hora, dia a dia: nenhuma linha
--   select r.day from public.robos_dia r
--     cross join lateral public._robos_do_dia(r.day) x
--    where r.day > current_date - 8
--      and (r.pageviews, r.navegadores, r.gente, r.sem_motivo, r.dados)
--          is distinct from (x.pageviews, x.navegadores, x.gente, x.sem_motivo, x.dados);
-- ============================================================================

-- ── 1) O resumo (trancado: só as RPCs de admin leem) ────────────────────────
create table if not exists public.robos_dia (
  day         date primary key,
  pageviews   int not null,
  navegadores int not null,
  gente       int not null,
  sem_motivo  int not null,
  -- {"tipos": {tipo: [páginas, navegadores]}, "paises": {UF: [páginas,
  --  navegadores]}, "paginas": {path: páginas}, "jogos": {jogo: páginas}}
  dados       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);
alter table public.robos_dia enable row level security;
revoke all on public.robos_dia from public, anon, authenticated;

-- ── 2) A conta de um dia, direto do events (sempre devolve UMA linha) ───────
create or replace function public._robos_do_dia(p_dia date)
returns table (pageviews int, navegadores int, gente int, sem_motivo int, dados jsonb)
language sql stable security definer set search_path = public as $$
  with
  pv as (
    select e.anon, e.uid, e.path, e.game, e.bot,
           case when jsonb_typeof(e.props) = 'object' then e.props else '{}'::jsonb end as p
    from events e
    where e.name = 'pageview'
      and e.ts >= p_dia::timestamp at time zone 'America/Sao_Paulo'
      and e.ts < (p_dia + 1)::timestamp at time zone 'America/Sao_Paulo'
  ),
  -- Daqui pra frente só colunas curtas: o `props` não passa adiante.
  rb as (
    select pv.anon, coalesce(pv.path, '') as path, coalesce(pv.game, '') as game,
      coalesce(nullif(upper(pv.p->>'co'), ''), '??') as co,
      coalesce(pv.p->>'bt' in ('declarado', 'webdriver', 'raspador'), false) as com_motivo,
      case
        -- Desde a 20261217a o guard grava o motivo: vale ele.
        when pv.p->>'bt' in ('declarado', 'webdriver', 'raspador') then pv.p->>'bt'
        -- Antes, recalculado (a regra da 20261216b).
        when pv.anon in (select r.anon from robos_raspador r)
          or _raspador_sg_cn(pv.p->>'co', pv.p->>'l', pv.p->>'d' = 'd', pv.p->>'r', pv.uid is not null) then 'raspador'
        when pv.p->>'wd' = '1' then 'webdriver'
        else 'declarado'
      end as tipo
    from pv
    where pv.bot
  )
  select
    (select count(*) from rb)::int,
    (select count(distinct rb.anon) from rb)::int,
    (select count(*) from pv where not pv.bot)::int,
    (select count(*) from rb where not rb.com_motivo)::int,
    jsonb_build_object(
      'tipos', (select coalesce(jsonb_object_agg(x.k, jsonb_build_array(x.n, x.nav)), '{}'::jsonb) from (
        select rb.tipo as k, count(*) as n, count(distinct rb.anon) as nav from rb group by 1) x),
      'paises', (select coalesce(jsonb_object_agg(x.k, jsonb_build_array(x.n, x.nav)), '{}'::jsonb) from (
        select rb.co as k, count(*) as n, count(distinct rb.anon) as nav from rb group by 1) x),
      'paginas', (select coalesce(jsonb_object_agg(x.k, x.n), '{}'::jsonb) from (
        select rb.path as k, count(*) as n from rb group by 1) x),
      'jogos', (select coalesce(jsonb_object_agg(x.k, x.n), '{}'::jsonb) from (
        select rb.game as k, count(*) as n from rb group by 1) x)
    )
$$;
revoke all on function public._robos_do_dia(date) from public, anon, authenticated;

-- ── 3) Guardar um dia, e a rotina da madrugada chamando ─────────────────────
create or replace function public.robos_rollup(p_dia date)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Hoje ainda não fechou. E antes do 1º evento não há o que contar: depois
  -- da limpeza dos 13 meses, refazer zeraria o dia que só existe aqui.
  if p_dia >= (now() at time zone 'America/Sao_Paulo')::date
     or p_dia < coalesce((select (min(ts) at time zone 'America/Sao_Paulo')::date from events), p_dia + 1) then
    return;
  end if;
  insert into robos_dia (day, pageviews, navegadores, gente, sem_motivo, dados, updated_at)
  select p_dia, x.pageviews, x.navegadores, x.gente, x.sem_motivo, x.dados, now()
  from _robos_do_dia(p_dia) x
  on conflict (day) do update set
    pageviews = excluded.pageviews, navegadores = excluded.navegadores, gente = excluded.gente,
    sem_motivo = excluded.sem_motivo, dados = excluded.dados, updated_at = excluded.updated_at;
end $$;
revoke all on function public.robos_rollup(date) from public, anon, authenticated;

-- A da 20260928a, com a parte de robô no fim.
create or replace function public.events_rollup(p_day date)
returns void language plpgsql security definer set search_path = public as $$
declare
  ini timestamptz := p_day::timestamp at time zone 'America/Sao_Paulo';
  fim timestamptz := (p_day + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
  delete from events_daily where day = p_day;
  insert into events_daily (day, name, game, path, n, pessoas, usuarios, bots)
  select p_day, name, coalesce(game, ''), case when name = 'pageview' then coalesce(path, '') else '' end,
         count(*) filter (where not bot), count(distinct anon) filter (where not bot),
         count(distinct uid) filter (where not bot), count(*) filter (where bot)
  from events where ts >= ini and ts < fim
  group by 1, 2, 3, 4;
  -- O resumo de robô não derruba o de eventos: o dia que faltar em
  -- `robos_dia` é lido ao vivo pela `_robos_dias`.
  begin
    perform robos_rollup(p_day);
  exception when others then
    raise warning 'robos_rollup(%): %', p_day, sqlerrm;
  end;
end $$;
revoke all on function public.events_rollup(date) from public, anon, authenticated;

-- ── 4) Os dias de um período: prontos da tabela, ao vivo o que faltar ───────
create or replace function public._robos_dias(p_de date, p_ate date)
returns table (dia date, pageviews int, navegadores int, gente int, sem_motivo int, dados jsonb)
language sql stable security definer set search_path = public as $$
  with
  hoje as (select (now() at time zone 'America/Sao_Paulo')::date as dia),
  prontos as (
    select r.day, r.pageviews, r.navegadores, r.gente, r.sem_motivo, r.dados
    from robos_dia r
    where r.day >= p_de and r.day <= p_ate and r.day < (select h.dia from hoje h)
  ),
  -- Antes do 1º evento não há o que ler. MATERIALIZED: a lista fica pronta
  -- antes da conta ao vivo, que assim só roda pros dias que faltam.
  faltam as materialized (
    select g.i::date as dia
    from generate_series(
      greatest(p_de, (select (min(e.ts) at time zone 'America/Sao_Paulo')::date from events e))::timestamp,
      least(p_ate, (select h.dia from hoje h))::timestamp, interval '1 day') g(i)
    where g.i::date not in (select p.day from prontos p)
  )
  select p.day, p.pageviews, p.navegadores, p.gente, p.sem_motivo, p.dados from prontos p
  union all
  select f.dia, x.pageviews, x.navegadores, x.gente, x.sem_motivo, x.dados
  from faltam f cross join lateral _robos_do_dia(f.dia) x
$$;
revoke all on function public._robos_dias(date, date) from public, anon, authenticated;

-- ── 5) admin_robos: soma os dias ────────────────────────────────────────────
create or replace function public.admin_robos(days int default 30)
returns jsonb language plpgsql stable security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  d    int;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ini  date;
  ant  date;
  res  jsonb;
begin
  if not _is_admin() then return null; end if;
  d   := greatest(1, least(coalesce(days, 30), 365));
  ini := hoje - (d - 1);
  ant := hoje - (2 * d - 1);

  with
  tudo as materialized (select x.* from _robos_dias(ant, hoje) x),
  atual as (select * from tudo t where t.dia >= ini),
  -- Por tipo, [páginas, navegadores] de cada dia.
  tipo_dia as (
    select a.dia, t.key as tipo, (t.value->>0)::int as n, (t.value->>1)::int as nav
    from atual a cross join lateral jsonb_each(a.dados->'tipos') t
  ),
  por_dia as (
    select t.dia,
           sum(t.n) filter (where t.tipo = 'declarado') as declarado,
           sum(t.n) filter (where t.tipo = 'webdriver') as webdriver,
           sum(t.n) filter (where t.tipo = 'raspador') as raspador
    from tipo_dia t group by t.dia
  )
  select jsonb_build_object(
    'days', d,
    'total', (select jsonb_build_object('pageviews', coalesce(sum(a.pageviews), 0), 'navegadores', coalesce(sum(a.navegadores), 0)) from atual a),
    'anterior', (select jsonb_build_object('pageviews', coalesce(sum(t.pageviews), 0), 'navegadores', coalesce(sum(t.navegadores), 0)) from tudo t where t.dia < ini),
    'gente', (select coalesce(sum(a.gente), 0) from atual a),
    'sem_motivo', (select coalesce(sum(a.sem_motivo), 0) from atual a),
    'tipos', (select coalesce(jsonb_agg(x order by x.pageviews desc), '[]'::jsonb) from (
        select t.tipo, sum(t.n) as pageviews, sum(t.nav) as navegadores
        from tipo_dia t group by t.tipo) x),
    'serie', (select coalesce(jsonb_agg(jsonb_build_object(
        'day', g.i::date,
        'declarado', coalesce(s.declarado, 0), 'webdriver', coalesce(s.webdriver, 0), 'raspador', coalesce(s.raspador, 0),
        'navegadores', coalesce(a.navegadores, 0), 'gente', coalesce(a.gente, 0)) order by g.i), '[]'::jsonb)
        from generate_series(ini::timestamp, hoje::timestamp, interval '1 day') g(i)
        left join por_dia s on s.dia = g.i::date left join atual a on a.dia = g.i::date),
    'paises', (select coalesce(jsonb_agg(x order by x.pageviews desc), '[]'::jsonb) from (
        select t.key as co, sum((t.value->>0)::int) as pageviews, sum((t.value->>1)::int) as navegadores
        from atual a cross join lateral jsonb_each(a.dados->'paises') t group by 1 order by 2 desc limit 20) x),
    'paginas', (select coalesce(jsonb_agg(x order by x.views desc), '[]'::jsonb) from (
        select t.key as path, sum(t.value::int) as views
        from atual a cross join lateral jsonb_each_text(a.dados->'paginas') t where t.key <> '' group by 1 order by 2 desc limit 15) x),
    'jogos', (select coalesce(jsonb_agg(x order by x.views desc), '[]'::jsonb) from (
        select t.key as game, sum(t.value::int) as views
        from atual a cross join lateral jsonb_each_text(a.dados->'jogos') t where t.key <> '' group by 1 order by 2 desc limit 10) x)
  ) into res;
  return res;
end $$;
revoke all on function public.admin_robos(int) from public, anon;
grant execute on function public.admin_robos(int) to authenticated;

-- ── 6) admin_dashboard: a da 20260914a com os robôs vindo do resumo ─────────
create or replace function public.admin_dashboard(days int default 30)
returns jsonb language plpgsql stable security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  d     int;
  ini   timestamptz;
  hoje  timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  res   jsonb;
begin
  if not exists (select 1 from profiles where user_id = auth.uid() and is_admin) then
    return null;
  end if;
  d   := greatest(1, least(coalesce(days, 30), 365));
  ini := hoje - make_interval(days => d - 1);

  with
  -- Pageviews humanos da janela — a base de quase tudo.
  pv as (
    select ts, anon, uid, path, game, props
    from events
    where name = 'pageview' and not bot and ts >= ini
  ),
  -- Robôs por dia, do resumo (20261218a): relia o período inteiro do events.
  pvb as materialized (
    select x.dia, x.pageviews, x.dados
    from _robos_dias((ini at time zone 'America/Sao_Paulo')::date, (hoje at time zone 'America/Sao_Paulo')::date) x
  ),
  -- Coleção aberta em (usuário, jogo, carta) → cópias. Tolera os dois formatos
  -- que já existiram: v3 (carta → variante → condição → qty) e o antigo
  -- (carta → variante → qty).
  cartas as (
    select c.user_id, c.game, e1.key as card_id,
      (select coalesce(sum(
         case
           when jsonb_typeof(e2.value) = 'object' then
             (select coalesce(sum(t.v::numeric), 0)
              from jsonb_each_text(e2.value) t(k, v)
              where t.v ~ '^[0-9]+(\.[0-9]+)?\Z')
           when jsonb_typeof(e2.value) = 'number' then (e2.value)::text::numeric
           else 0
         end), 0)
       from jsonb_each(e1.value) e2) as copias
    from collections c
    cross join lateral jsonb_each(c.data->'collection') e1
    where jsonb_typeof(c.data->'collection') = 'object'
      and jsonb_typeof(e1.value) = 'object'
  ),
  cartas_pos as (select * from cartas where copias > 0),
  desejos as (
    select c.user_id, c.game, k as card_id
    from collections c
    cross join lateral jsonb_object_keys(c.data->'wishlist') k
    where jsonb_typeof(c.data->'wishlist') = 'object'
  ),
  primeira as (
    select anon, min(ts) as first_ts
    from events
    where name = 'pageview' and not bot and anon is not null
    group by anon
  )
  select jsonb_build_object(
    'generated_at', now(),
    'days', d,
    'since', ini,
    'migration', '20260914a',

    'overview', (
      select jsonb_build_object(
        'dau', (select count(distinct anon) from events where name = 'pageview' and not bot and anon is not null and ts >= hoje),
        'wau', (select count(distinct anon) from events where name = 'pageview' and not bot and anon is not null and ts >= hoje - interval '6 days'),
        'mau', (select count(distinct anon) from events where name = 'pageview' and not bot and anon is not null and ts >= hoje - interval '29 days'),
        'dau_users', (select count(distinct uid) from events where name = 'pageview' and uid is not null and ts >= hoje),
        'wau_users', (select count(distinct uid) from events where name = 'pageview' and uid is not null and ts >= hoje - interval '6 days'),
        'mau_users', (select count(distinct uid) from events where name = 'pageview' and uid is not null and ts >= hoje - interval '29 days'),
        'pageviews', (select count(*) from pv),
        'pageviews_bot', (select coalesce(sum(pvb.pageviews), 0) from pvb),
        'visitors', (select count(distinct anon) from pv where anon is not null),
        'users_active', (select count(distinct uid) from pv where uid is not null),
        'total_users', (select count(*) from auth.users),
        'new_users', (select count(*) from auth.users where created_at >= ini),
        'signed_in_30d', (select count(*) from auth.users where last_sign_in_at >= now() - interval '30 days'),
        'collections_users', (select count(distinct user_id) from collections),
        'public_profiles', (select count(*) from public_profiles),
        'shares', (select count(*) from shares),
        'decks', (select count(*) from shares where kind = 'deck'),
        'deck_views', (select coalesce(sum(views), 0) from deck_views),
        'card_views', (select coalesce(sum(views), 0) from card_views),
        'push_subs', (select count(*) from push_subs),
        'price_points', (select count(*) from community_prices),
        'errors', (select count(*) from events where name = 'jserror' and ts >= ini)
      )
    ),

    'daily', (
      select coalesce(jsonb_agg(row_to_json(x) order by x.day), '[]'::jsonb) from (
        select to_char(g.day at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day,
          (select count(*) from pv where pv.ts >= g.day and pv.ts < g.day + interval '1 day') as views,
          (select coalesce(sum(pvb.pageviews), 0) from pvb where pvb.dia = (g.day at time zone 'America/Sao_Paulo')::date) as bots,
          (select count(distinct anon) from pv where anon is not null and pv.ts >= g.day and pv.ts < g.day + interval '1 day') as visitors,
          (select count(distinct uid) from pv where uid is not null and pv.ts >= g.day and pv.ts < g.day + interval '1 day') as users,
          (select count(*) from auth.users u where u.created_at >= g.day and u.created_at < g.day + interval '1 day') as signups
        from generate_series(ini, hoje, interval '1 day') g(day)
      ) x
    ),

    'paths', jsonb_build_object(
      'top', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select path, count(*)::int as views, count(distinct anon)::int as visitors
        from pv group by path order by views desc limit 20) x),
      'bots', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select nullif(t.key, '') as path, sum(t.value::int)::int as views
        from pvb cross join lateral jsonb_each_text(pvb.dados->'paginas') t
        group by 1 order by views desc limit 10) x)
    ),

    'games', jsonb_build_object(
      'views', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select coalesce(game, 'hub') as game, count(*)::int as views, count(distinct anon)::int as visitors
        from pv group by 1 order by views desc) x),
      'collection', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select game, count(distinct user_id)::int as users, count(distinct card_id)::int as cards,
               sum(copias)::bigint as copies
        from cartas_pos group by game order by users desc, copies desc) x),
      'wishlist', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select game, count(distinct user_id)::int as users, count(*)::int as wants
        from desejos group by game order by wants desc) x),
      'decks', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select coalesce(game, '?') as game, count(*)::int as decks
        from shares where kind = 'deck' group by 1 order by decks desc) x)
    ),

    'cards', jsonb_build_object(
      'top', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select game, card_id, count(distinct user_id)::int as users, sum(copias)::bigint as copies
        from cartas_pos group by game, card_id
        order by users desc, copies desc limit 40) x),
      'by_game', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select game, card_id, users, copies from (
          select game, card_id, count(distinct user_id)::int as users, sum(copias)::bigint as copies,
                 row_number() over (partition by game order by count(distinct user_id) desc, sum(copias) desc) as rn
          from cartas_pos group by game, card_id
        ) r where rn <= 8 order by game, rn) x),
      'wanted', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select game, card_id, count(distinct user_id)::int as users
        from desejos group by game, card_id order by users desc limit 20) x),
      'viewed', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select game, card_id, views from card_views order by views desc limit 20) x)
    ),

    'decks', jsonb_build_object(
      'top', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select s.id, s.title, s.game, s.created_at, v.views
        from deck_views v join shares s on s.id = v.share_id and s.kind = 'deck'
        order by v.views desc limit 15) x),
      'by_kind', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select kind, count(*)::int as n from shares group by kind order by n desc) x)
    ),

    'audience', jsonb_build_object(
      'devices', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select coalesce(props->>'d', '?') as k, count(*)::int as views
        from pv group by 1 order by views desc) x),
      'langs', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select coalesce(props->>'l', '?') as k, count(distinct anon)::int as visitors, count(*)::int as views
        from pv group by 1 order by views desc limit 8) x),
      'referrers', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
        select props->>'r' as k, count(*)::int as views, count(distinct anon)::int as visitors
        from pv where coalesce(props->>'r', '') <> '' group by 1 order by views desc limit 15) x),
      'hours', (select coalesce(jsonb_agg(row_to_json(x) order by x.h), '[]'::jsonb) from (
        select extract(hour from ts at time zone 'America/Sao_Paulo')::int as h, count(*)::int as views
        from pv group by 1) x),
      'weekdays', (select coalesce(jsonb_agg(row_to_json(x) order by x.dow), '[]'::jsonb) from (
        select extract(dow from ts at time zone 'America/Sao_Paulo')::int as dow, count(*)::int as views
        from pv group by 1) x)
    ),

    'product', (select coalesce(jsonb_agg(row_to_json(x)), '[]'::jsonb) from (
      select name, count(*)::int as n, count(distinct anon)::int as visitors, count(distinct uid)::int as users
      from events
      where ts >= ini and name in ('export_done', 'import_done', 'deck_created', 'backup_done', 'share_created')
      group by name order by n desc) x),

    'retention', (
      select jsonb_build_object(
        'visitors', (select count(distinct anon) from pv where anon is not null),
        'engaged', (
          select count(*) from (
            select anon from pv where anon is not null group by anon having count(*) >= 2
            union
            select distinct anon from events
            where ts >= ini and anon is not null
              and name in ('export_done', 'import_done', 'deck_created', 'backup_done', 'share_created')
          ) e
        ),
        'logged', (select count(distinct anon) from pv where anon is not null and uid is not null),
        'signups', (select count(*) from auth.users where created_at >= ini),
        -- Voltou em OUTRO dia dentro da janela.
        'returning', (
          select count(*) from (
            select anon from pv where anon is not null
            group by anon having count(distinct date_trunc('day', ts at time zone 'America/Sao_Paulo')) >= 2
          ) r
        ),
        -- Coorte: primeira visita há pelo menos 7 dias (e dentro da janela +
        -- 7). "Voltou" = tem pageview 7+ dias depois da primeira.
        'cohort', (select count(*) from primeira where first_ts >= ini - interval '7 days' and first_ts < now() - interval '7 days'),
        'cohort_back7', (
          select count(*) from primeira p
          where p.first_ts >= ini - interval '7 days' and p.first_ts < now() - interval '7 days'
            and exists (select 1 from events e where e.name = 'pageview' and not e.bot
                        and e.anon = p.anon and e.ts >= p.first_ts + interval '7 days')
        ),
        'new_visitors', (select count(*) from primeira where first_ts >= ini)
      )
    )
  ) into res;

  return res;
end $$;
revoke all on function public.admin_dashboard(int) from public, anon;
grant execute on function public.admin_dashboard(int) to authenticated;

-- ── 7) O passado, só os dias que faltam ─────────────────────────────────────
do $$
declare
  v_dia date;
begin
  for v_dia in
    select g.i::date
    from generate_series(
      (select (min(e.ts) at time zone 'America/Sao_Paulo')::date from public.events e)::timestamp,
      ((now() at time zone 'America/Sao_Paulo')::date - 1)::timestamp, interval '1 day') g(i)
    where not exists (select 1 from public.robos_dia r where r.day = g.i::date)
  loop
    perform public.robos_rollup(v_dia);
  end loop;
end $$;

-- O que ficou guardado (o SQL Editor mostra o resultado do último comando).
select day as dia, pageviews as paginas_de_robo, navegadores, gente as paginas_de_gente, sem_motivo, dados->'tipos' as tipos
from public.robos_dia order by day desc limit 10;

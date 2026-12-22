-- ============================================================================
-- 20261222a — O retrato diário do /admin volta a sair todo dia
-- ============================================================================
--
-- Em 21/12/2026 a série de crescimento (metrics_daily) estava parada em 16/12.
-- Ninguém foi avisado, e colecionadores, cópias e valor catalogado só existem
-- se forem fotografados no dia: dia perdido não volta.
--
-- O QUE FACILITAVA A FALHA:
--   1. O pg_cron rodava "fecha ontem" e "fotografa hoje" num comando só, ou
--      seja, numa transação: falhou um, perderam-se os dois.
--   2. A foto lia o save inteiro de TODAS as contas 7 vezes, uma por número.
--   3. "Visitantes novos" relia todas as páginas já abertas por gente.
--   4. Dia fotografado às 00:05 e nunca fechado parecia completo: a linha
--      existia, com cinco minutos de dados.
--   5. Abrir a aba Crescimento refazia todos os buracos de uma vez, dentro do
--      limite de 30 s: muitos buracos derrubavam a aba e não gravavam nenhum.
-- A causa exata do dia 17 é suposição (tempo esgotado); o resultado desta
-- migração mostra o que o pg_cron registrou.
--
-- O QUE MUDA:
--   1. metrics_snapshot: as mesmas chaves com os mesmos números, lendo a
--      coleção uma vez e só o passado de quem veio no dia.
--   2. metrics_fecha (nova): fecha os dias sem retrato ou fotografados antes de
--      terminarem, do mais novo pro mais velho, até um tanto de dias e de
--      segundos. O que sobrar fica pra próxima vez.
--   3. Duas tarefas separadas, e cada uma roda duas vezes por dia (00h e 12h de
--      Brasília): se a primeira falha, a segunda salva o dia.
--   4. admin_growth usa a metrics_fecha, então abrir a aba nunca pesa demais.
--
-- Os dias perdidos voltam com visitas, contas e cliques. Colecionadores, cópias
-- e valor desses dias não voltam.
--
-- ADITIVA e sem ordem com o JS nem com a 20261221b/c. Pode aplicar duas vezes.
-- Depende da 20261221a (aplicada em 2026-12-21).
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostra as últimas execuções da tarefa antiga (com o erro, se
-- houve), quanto a foto de hoje demorou e os últimos dias da série.
--
-- Desfazer:
--   select cron.unschedule(jobid) from cron.job
--    where jobname in ('sleevu-metrics-daily', 'sleevu-metrics-fecha');
--   e reaplicar a metrics_snapshot da 20260928a, a admin_growth e a agenda da
--   20260923a; depois: drop function public.metrics_fecha(int, int);
--   alter function public.admin_growth(int) set statement_timeout = '30s';
-- ============================================================================

-- ── 1) A foto do dia ────────────────────────────────────────────────────────
create or replace function public.metrics_snapshot(p_day date default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  dia  date := coalesce(p_day, (now() at time zone 'America/Sao_Paulo')::date);
  ini  timestamptz;
  fim  timestamptz;
  dados jsonb;
begin
  if dia > hoje then return; end if;
  ini := dia::timestamp at time zone 'America/Sao_Paulo';
  fim := least(now(), (dia + 1)::timestamp at time zone 'America/Sao_Paulo');

  with pv as (
    select anon, uid, ts from events
    where name = 'pageview' and not bot and ts >= ini - interval '29 days' and ts < fim
  ),
  ev as (
    select name, anon, props from events
    where ts >= ini and ts < fim and not bot
      and name in ('collection_first', 'scan_done', 'card_added', 'store_click',
                   'share_created', 'share_open', 'signup', 'search_empty', 'pwa_install',
                   'page_time', 'search_hit')
  )
  select jsonb_build_object(
    'dau',        (select count(distinct anon) from pv where anon is not null and ts >= ini),
    'wau',        (select count(distinct anon) from pv where anon is not null and ts >= ini - interval '6 days'),
    'mau',        (select count(distinct anon) from pv where anon is not null),
    'dau_users',  (select count(distinct uid) from pv where uid is not null and ts >= ini),
    'mau_users',  (select count(distinct uid) from pv where uid is not null),
    'pageviews',  (select count(*) from pv where ts >= ini),
    -- Veio no dia e nunca antes. Só procura o passado de quem veio.
    'novos',      (select count(*) from (
                     select distinct anon from pv where anon is not null and ts >= ini) z
                   where not exists (
                     select 1 from events e
                     where e.name = 'pageview' and not e.bot and e.anon is not null
                       and e.anon = z.anon and e.ts < ini)),
    'contas',     (select count(*) from auth.users where created_at < fim),
    'contas_novas', (select count(*) from auth.users where created_at >= ini and created_at < fim),
    'ativacoes',  (select count(*) from ev where name = 'collection_first'),
    'scans',      (select count(*) from ev where name = 'scan_done'),
    'cartas_scan',(select coalesce(sum(_int(props->>'add')), 0) from ev where name = 'scan_done'),
    'cartas_add', (select coalesce(sum(_int(props->>'n')), 0) from ev where name = 'card_added'),
    'cliques_loja', (select count(*) from ev where name = 'store_click'),
    'valor_encaminhado', (select coalesce(sum(_int(props->>'v')), 0) from ev where name = 'store_click'),
    'shares_criados', (select count(*) from ev where name = 'share_created'),
    'shares_abertos', (select count(*) from ev where name = 'share_open'),
    'buscas',        (select count(*) from ev where name in ('search_hit', 'search_empty')),
    'buscas_vazias', (select count(*) from ev where name = 'search_empty'),
    'instalacoes',   (select count(*) from ev where name = 'pwa_install'),
    'tempo_ms',      (select coalesce(sum(least(_int(props->>'ms'), 1800000)), 0) from ev where name = 'page_time')
  ) into dados;

  if dia = hoje then
    -- Uma leitura só: a _colecao_usuarios abre o save inteiro de cada conta.
    select dados || jsonb_build_object(
      'colecionadores',   count(*) filter (where u.copias > 0),
      'copias',           coalesce(sum(u.copias), 0)::bigint,
      'cartas_distintas', coalesce(sum(u.distintas), 0)::bigint,
      'valor_catalogado', round(coalesce(sum(u.valor), 0))::bigint,
      'valor_graded',     round(coalesce(sum(u.valor_graded), 0))::bigint,
      'valor_desejos',    round(coalesce(sum(u.valor_desejos), 0))::bigint,
      'desejos',          coalesce(sum(u.desejos), 0)::bigint,
      'decks',            (select count(*) from shares where kind = 'deck'),
      'shares',           (select count(*) from shares),
      'price_points',     (select count(*) from community_prices),
      'push_subs',        (select count(*) from push_subs)
    ) into dados from _colecao_usuarios() u;
  end if;

  insert into metrics_daily (day, data, updated_at) values (dia, dados, now())
  on conflict (day) do update set data = metrics_daily.data || excluded.data, updated_at = now();
end $$;
revoke all on function public.metrics_snapshot(date) from public, anon, authenticated;

-- ── 2) Fecha os dias que ficaram pra trás ───────────────────────────────────
create or replace function public.metrics_fecha(p_dias int default 10, p_segundos int default 20)
returns int language plpgsql security definer set search_path = public as $$
declare
  hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio timestamptz := clock_timestamp();
  dia    date;
  feitos int := 0;
begin
  for dia in
    select g::date
    from generate_series((hoje - 119)::timestamp, (hoje - 1)::timestamp, interval '1 day') g
    where not exists (
      select 1 from metrics_daily m
      where m.day = g::date
        and m.updated_at >= (g + interval '1 day') at time zone 'America/Sao_Paulo')
    order by g desc
    limit greatest(0, p_dias)
  loop
    exit when clock_timestamp() - inicio > make_interval(secs => p_segundos);
    perform metrics_snapshot(dia);
    feitos := feitos + 1;
  end loop;
  return feitos;
end $$;
revoke all on function public.metrics_fecha(int, int) from public, anon, authenticated;

-- ── 3) A aba Crescimento ────────────────────────────────────────────────────
-- VOLATILE de propósito: antes de ler, refaz hoje e fecha até 5 dias.
create or replace function public.admin_growth(days int default 30)
returns jsonb language plpgsql volatile security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  d    int;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ini  date;
  res  jsonb;
begin
  if not _is_admin() then return null; end if;
  d   := greatest(1, least(coalesce(days, 30), 365));
  ini := hoje - (d - 1);

  perform metrics_snapshot(hoje);
  perform metrics_fecha(5, 8);

  with
  so as (
    select anon, coalesce(props->>'nv', '') = '1' as novo, coalesce(props->>'k', '?') as k
    from events
    where name = 'share_open' and not bot
      and ts >= ini::timestamp at time zone 'America/Sao_Paulo'
  ),
  novos as (select distinct anon from so where novo and anon is not null),
  ativados as (
    select distinct e.anon from events e join novos n on n.anon = e.anon
    where e.name = 'collection_first'
  )
  select jsonb_build_object(
    'days', d,
    'serie', (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD')) || data order by day), '[]'::jsonb)
              from metrics_daily where day >= hoje - 400),
    'viral', jsonb_build_object(
      'aberturas',   (select count(*) from so),
      'novos',       (select count(*) from novos),
      'ativados',    (select count(*) from ativados),
      'compartilhadores', (select count(distinct anon) from events
                           where name = 'share_created' and not bot
                             and ts >= ini::timestamp at time zone 'America/Sao_Paulo'),
      'por_tipo', (select coalesce(jsonb_agg(row_to_json(x) order by x.n desc), '[]'::jsonb) from (
        select k, count(*)::int as n, count(*) filter (where novo)::int as novos from so group by k) x))
  ) into res;
  return res;
end $$;
revoke all on function public.admin_growth(int) from public, anon;
grant execute on function public.admin_growth(int) to authenticated;

-- ── 4) A agenda, o que ela registrou até aqui e os dias perdidos ────────────
drop table if exists pg_temp.retrato_diag;
create temp table retrato_diag (ordem int, o_que text, quando text, situacao text, detalhe text);

do $$
declare
  t timestamptz;
  n int;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- O histórico vem antes: é ele que diz por que parou.
    begin
      execute 'insert into retrato_diag
        select 1, ''execução antiga'', to_char(start_time at time zone ''America/Sao_Paulo'', ''YYYY-MM-DD HH24:MI''),
               status, left(return_message, 200)
        from cron.job_run_details where command like ''%metrics_snapshot%''
        order by start_time desc limit 8';
    exception when others then
      insert into retrato_diag values (1, 'execução antiga', '', 'sem acesso ao histórico', left(sqlerrm, 200));
    end;
    perform cron.unschedule(jobid) from cron.job where jobname in ('sleevu-metrics-daily', 'sleevu-metrics-fecha');
    perform cron.schedule('sleevu-metrics-daily', '5 3,15 * * *', 'select public.metrics_snapshot();');
    perform cron.schedule('sleevu-metrics-fecha', '15 3,15 * * *', 'select public.metrics_fecha();');
  end if;

  t := clock_timestamp();
  perform public.metrics_snapshot();
  insert into retrato_diag values (2, 'foto de hoje', '', 'ok',
    round(extract(epoch from clock_timestamp() - t) * 1000)::text || ' ms');
  t := clock_timestamp();
  n := public.metrics_fecha(20, 30);
  insert into retrato_diag values (3, 'dias fechados agora', '', n::text,
    round(extract(epoch from clock_timestamp() - t) * 1000)::text || ' ms');
end $$;

-- O que ficou (o SQL Editor mostra o resultado do último comando).
select o_que, quando, situacao, detalhe from (
  select ordem, o_que, quando, situacao, detalhe from retrato_diag
  union all
  select 4, 'dia da série', to_char(day, 'YYYY-MM-DD'),
    case when data ? 'colecionadores' then 'completo' else 'sem a foto da coleção' end,
    'visitantes ' || coalesce(data->>'dau', '?') || ', contas ' || coalesce(data->>'contas', '?')
  from public.metrics_daily
  where day >= (now() at time zone 'America/Sao_Paulo')::date - 9
) x
order by ordem, quando desc;

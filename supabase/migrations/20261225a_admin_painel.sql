-- ============================================================================
-- 20261225a — /admin 2.0: a tela de entrada abre com uma foto pronta
--
-- POR QUE: o /admin só mostrava alguma coisa depois de o banco fazer a conta
-- inteira. O Resumo pedia seis consultas de 60 dias de eventos ao abrir (com o
-- banco quente, 1 a 4 s cada; frio, a primeira levou 27 s em 19/12/2026), e o
-- dono olhava "Carregando…" pra saber quanta gente entrou hoje.
--
-- O QUE MUDA: a conta sai do caminho de quem abre. Uma tarefa refaz a cada 30
-- minutos os números do painel de entrada e guarda numa linha só; abrir a tela
-- é ler essa linha. Quem quer o número de agora pede (botão Atualizar), e a tela
-- continua mostrando a foto anterior enquanto a nova não chega.
--
-- O QUE ENTRA:
--   1. `admin_foto`: a tabela (trancada) com a foto e quanto ela levou.
--   2. `_admin_painel_conta()`: a conta. As janelas (3, 7 e 30 dias) saem de UMA
--      leitura das páginas de gente. As réguas são as da admin_pulso (20261114a)
--      e da admin_geo (20261110a), linha por linha: o Painel e o Acessos ›
--      Resumo têm de dizer o mesmo número.
--   3. `_admin_painel_grava()`: faz e guarda, uma por vez (trava).
--   4. `admin_painel(p_agora)`: o que a tela chama. Só admin.
--   5. `admin_banco()`: tamanho do banco, das tabelas e as tarefas agendadas,
--      pra Saúde técnica › Banco. Só admin.
--   6. A tarefa `sleevu-admin-painel`, aos 7 e aos 37 minutos de cada hora.
--
-- De brinde, ler o índice das páginas de gente a cada 30 minutos deixa ele na
-- memória: as outras abas do /admin também param de pegar o banco frio.
--
-- Não muda tabela, índice nem função que já existe. Sem ordem com o JS: sem esta
-- migração, o Painel cai na admin_pulso e na admin_geo e avisa. Pode aplicar
-- duas vezes.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado do último comando mostra a foto feita, o tempo e a tarefa.
--
-- Desfazer:
--   select cron.unschedule('sleevu-admin-painel');
--   drop function if exists public.admin_painel(boolean), public.admin_banco(),
--     public._admin_painel_grava(), public._admin_painel_conta();
--   drop table if exists public.admin_foto;
-- ============================================================================

-- ── 1) Onde a foto mora ─────────────────────────────────────────────────────
create table if not exists public.admin_foto (
  id        text primary key,
  dados     jsonb not null,
  gerado_em timestamptz not null default now(),
  levou_ms  int
);
alter table public.admin_foto enable row level security;
revoke all on public.admin_foto from public, anon, authenticated;

-- ── 2) A conta ──────────────────────────────────────────────────────────────
create or replace function public._admin_painel_conta()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  ini60 timestamptz := (hoje - 59)::timestamp at time zone 'America/Sao_Paulo';
  ini_h timestamptz := (hoje - 5)::timestamp at time zone 'America/Sao_Paulo';
  res   jsonb;
begin
  with
  -- A janela atual começa à meia-noite de Brasília e a anterior termina na
  -- mesma hora do dia: comparar o dia pela metade com um dia inteiro daria
  -- queda toda manhã.
  jan as (
    select x.d,
      (hoje - (x.d - 1))::timestamp at time zone 'America/Sao_Paulo' as ini,
      (hoje - (2 * x.d - 1))::timestamp at time zone 'America/Sao_Paulo' as ant,
      now() - make_interval(days => x.d) as ant_fim
    from (values (3), (7), (30)) x(d)
  ),
  pv as materialized (
    select ts, anon, uid, coalesce(nullif(game, ''), 'hub') as game,
           nullif(props->>'co', '') as co, _plat(coalesce(props, '{}'::jsonb)) as pl,
           props->>'r' as r, props->>'u' as u,
           (ts at time zone 'America/Sao_Paulo')::date as dia
    from events
    where name = 'pageview' and not bot and ts >= ini60
  ),
  pj as materialized (
    select j.d, case when p.ts >= j.ini then 'a' else 'b' end as lado,
           p.anon, p.uid, p.game, p.co, p.pl
    from pv p join jan j on p.ts >= j.ini or (p.ts >= j.ant and p.ts < j.ant_fim)
  ),
  k_pv as (
    select d, lado, count(distinct anon)::int as visitantes, count(*)::int as pageviews,
           count(distinct uid)::int as logados
    from pj group by d, lado
  ),
  -- Visita: páginas do mesmo navegador sem pausa de 30 minutos. A 1ª carrega a
  -- origem.
  marcas as (
    select ts, dia, r, u,
      case when lag(ts) over w is null or ts - lag(ts) over w > interval '30 minutes' then 1 else 0 end as nova
    from pv where anon is not null
    window w as (partition by anon order by ts)
  ),
  entradas as materialized (
    select j.d, case when m.ts >= j.ini then 'a' else 'b' end as lado, _canal(m.r, m.u) as canal
    from marcas m join jan j on m.ts >= j.ini or (m.ts >= j.ant and m.ts < j.ant_fim)
    where m.nova = 1
  ),
  k_vis as (select d, lado, count(*)::int as visitas from entradas group by d, lado),
  -- A 1ª página da vida de cada visitante, um a um pelo events_gente_anon_idx.
  primeira as materialized (
    select q.anon, f.ts, (f.ts at time zone 'America/Sao_Paulo')::date as dia
    from (select distinct anon from pv where anon is not null) q
    cross join lateral (
      select e.ts from events e
      where e.name = 'pageview' and not e.bot and e.anon = q.anon
      order by e.ts limit 1
    ) f
  ),
  k_nov as (
    select j.d, case when p.ts >= j.ini then 'a' else 'b' end as lado, count(*)::int as novos
    from primeira p join jan j on p.ts >= j.ini or (p.ts >= j.ant and p.ts < j.ant_fim)
    group by 1, 2
  ),
  contas as (
    select created_at as ts, (created_at at time zone 'America/Sao_Paulo')::date as dia
    from auth.users where created_at >= ini60
  ),
  k_con as (
    select j.d, case when c.ts >= j.ini then 'a' else 'b' end as lado, count(*)::int as contas
    from contas c join jan j on c.ts >= j.ini or (c.ts >= j.ant and c.ts < j.ant_fim)
    group by 1, 2
  ),
  ultima as (select anon, max(ts) as ts from pv where anon is not null group by anon),
  -- Os erros com o mesmo filtro da admin_pulso: só de quem abriu página de
  -- gente, e sem o ruído que não é defeito do site.
  ev as materialized (
    select ts, name, anon, props from events
    where not bot and ts >= ini60
      and name in ('collection_first', 'card_added', 'store_click', 'scan_open', 'jserror')
      and not (name = 'jserror' and (
        (coalesce(props->>'k', 'js') = 'csp' and coalesce(props->>'cb', '') <> '1')
        or (coalesce(props->>'k', 'js') = 'falha' and coalesce(props->>'m', '') like 'câmbio: %')
        or (coalesce(props->>'k', 'js') = 'recurso' and coalesce(props->>'m', '') = 'link não carregou'
            and coalesce(props->>'s', '') !~* '\.css')
        or (coalesce(props->>'k', 'js') = 'promise'
            and coalesce(props->>'m', '') ~* '^(skipping view transition|transition was (aborted|skipped))')
        or coalesce(props->>'m', '') ~* '(internal json-rpc error|window\.ethereum)'))
  ),
  k_ev as (
    select j.d, case when e.ts >= j.ini then 'a' else 'b' end as lado,
      count(distinct e.anon) filter (where e.name = 'collection_first')::int as ativacoes,
      coalesce(sum(least(_int(e.props->>'n'), 100000)) filter (where e.name = 'card_added'), 0)::bigint as cartas,
      count(*) filter (where e.name = 'store_click')::int as cliques_loja,
      count(*) filter (where e.name = 'scan_open')::int as scans,
      count(*) filter (where e.name = 'jserror' and u.ts >= j.ant)::int as erros
    from ev e join jan j on e.ts >= j.ini or (e.ts >= j.ant and e.ts < j.ant_fim)
    left join ultima u on u.anon = e.anon
    group by 1, 2
  ),
  kpi as (
    select j.d, l.lado, jsonb_build_object(
      'visitantes', coalesce(a.visitantes, 0), 'pageviews', coalesce(a.pageviews, 0), 'logados', coalesce(a.logados, 0),
      'visitas', coalesce(v.visitas, 0), 'novos', coalesce(n.novos, 0), 'contas', coalesce(c.contas, 0),
      'ativacoes', coalesce(e.ativacoes, 0), 'cartas', coalesce(e.cartas, 0), 'cliques_loja', coalesce(e.cliques_loja, 0),
      'scans', coalesce(e.scans, 0), 'erros', coalesce(e.erros, 0)) as k
    from jan j cross join (values ('a'), ('b')) l(lado)
    left join k_pv a on a.d = j.d and a.lado = l.lado
    left join k_vis v on v.d = j.d and v.lado = l.lado
    left join k_nov n on n.d = j.d and n.lado = l.lado
    left join k_con c on c.d = j.d and c.lado = l.lado
    left join k_ev e on e.d = j.d and e.lado = l.lado
  ),
  -- País do visitante = o que mais aparece nas páginas dele na janela. O app
  -- das lojas não leva país.
  quem as (
    select d, lado, anon, mode() within group (order by co) as co
    from pj where co is not null and anon is not null and pl not in ('android', 'ios')
    group by d, lado, anon
  ),
  paises as (
    select d, co, count(*) filter (where lado = 'a')::int as a, count(*) filter (where lado = 'b')::int as b
    from quem group by d, co
  ),
  pais_desde as (select min(ts) as ts from pv where co is not null),
  jogos as (
    select d, game, count(distinct anon) filter (where lado = 'a')::int as a,
           count(distinct anon) filter (where lado = 'b')::int as b,
           row_number() over (partition by d order by count(distinct anon) filter (where lado = 'a') desc, game) as pos
    from pj where game <> 'hub' group by d, game
  ),
  canais as (
    select d, canal, count(*) filter (where lado = 'a')::int as a, count(*) filter (where lado = 'b')::int as b
    from entradas group by d, canal
  ),
  plats as (
    select d, pl, count(distinct anon) filter (where lado = 'a')::int as a, count(distinct anon) filter (where lado = 'b')::int as b
    from pj where anon is not null group by d, pl
  ),
  dias as (select (hoje - g)::date as dia from generate_series(0, 59) g),
  pv_dia as (
    select dia, count(distinct anon)::int as visitantes, count(*)::int as pageviews, count(distinct uid)::int as logados
    from pv group by dia
  ),
  nov_dia as (select dia, count(*)::int as novos from primeira group by dia),
  con_dia as (select dia, count(*)::int as contas from contas group by dia),
  -- De hora em hora, seis dias: três da janela curta e os três de antes dela.
  horas as (
    select floor(extract(epoch from ts - ini_h) / 3600)::int as h,
           count(distinct anon)::int as visitantes, count(*)::int as pageviews
    from pv where ts >= ini_h group by 1
  )
  select jsonb_build_object(
    'migration', '20261225a',
    'hoje', to_char(hoje, 'YYYY-MM-DD'),
    'janelas', (select jsonb_object_agg(j.d::text, jsonb_build_object(
        'atual', (select k from kpi where kpi.d = j.d and kpi.lado = 'a'),
        'anterior', (select k from kpi where kpi.d = j.d and kpi.lado = 'b'),
        'paises', (select coalesce(jsonb_agg(jsonb_build_array(p.co, p.a, p.b) order by p.a desc, p.b desc, p.co), '[]'::jsonb)
                   from paises p where p.d = j.d),
        -- O período anterior só compara se o país já era gravado desde o
        -- começo dele.
        'paises_comparam', coalesce((select ts from pais_desde) < j.ant + interval '36 hours', false),
        'jogos', (select coalesce(jsonb_agg(jsonb_build_array(g.game, g.a, g.b) order by g.pos), '[]'::jsonb)
                  from jogos g where g.d = j.d and g.pos <= 8 and g.a > 0),
        'canais', (select coalesce(jsonb_agg(jsonb_build_array(c.canal, c.a, c.b) order by c.a desc, c.canal), '[]'::jsonb)
                   from canais c where c.d = j.d),
        'plataformas', (select coalesce(jsonb_agg(jsonb_build_array(p.pl, p.a, p.b) order by p.a desc, p.pl), '[]'::jsonb)
                        from plats p where p.d = j.d)
      )) from jan j),
    'serie', (select jsonb_agg(jsonb_build_object(
        'day', to_char(x.dia, 'YYYY-MM-DD'), 'visitantes', coalesce(p.visitantes, 0), 'pageviews', coalesce(p.pageviews, 0),
        'logados', coalesce(p.logados, 0), 'novos', coalesce(n.novos, 0), 'contas', coalesce(c.contas, 0)) order by x.dia)
      from dias x left join pv_dia p using (dia) left join nov_dia n using (dia) left join con_dia c using (dia)),
    'horas', (select jsonb_agg(jsonb_build_array(coalesce(h.visitantes, 0), coalesce(h.pageviews, 0)) order by g.h)
      from generate_series(0, floor(extract(epoch from now() - ini_h) / 3600)::int) g(h) left join horas h on h.h = g.h)
  ) into res;

  return res || jsonb_build_object(
    'pessoas', jsonb_build_object(
      'contas', (select count(*) from auth.users),
      'dia', (select to_char(m.day, 'YYYY-MM-DD') from metrics_daily m where m.data ? 'colecionadores' order by m.day desc limit 1),
      'colecionadores', (select _int(m.data->>'colecionadores') from metrics_daily m where m.data ? 'colecionadores' order by m.day desc limit 1),
      'copias', (select (m.data->>'copias')::bigint from metrics_daily m where m.data ? 'colecionadores' order by m.day desc limit 1)),
    'denuncias', (select jsonb_build_object('abertas', count(*), 'graves', count(*) filter (where x.grave))
      from (select bool_or(motivo in ('menor', 'sexual')) as grave from denuncias where estado = 'aberta' group by tipo, alvo) x),
    'medicao', jsonb_build_object(
      'paradas', (select coalesce(jsonb_agg(s.alvo order by s.alvo), '[]'::jsonb) from _sentinela() s where s.alerta),
      'metrics_ultimo', (select max(day) from metrics_daily),
      'ultimo_evento', (select max(ts) from events where name = 'pageview' and not bot)),
    -- 500 MB é a cota do plano gratuito do Supabase.
    'banco', jsonb_build_object('bytes', pg_database_size(current_database()), 'cota', 500 * 1024 * 1024::bigint));
end $$;
revoke all on function public._admin_painel_conta() from public, anon, authenticated;

-- ── 3) Faz e guarda ─────────────────────────────────────────────────────────
-- Uma por vez: dois cliques em Atualizar, ou o clique junto com a tarefa, não
-- fazem a mesma conta duas vezes. Quem chega depois recebe null e lê a foto.
create or replace function public._admin_painel_grava()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  t  timestamptz := clock_timestamp();
  d  jsonb;
  ms int;
begin
  if not pg_try_advisory_xact_lock(20261225, 1) then return null; end if;
  d  := _admin_painel_conta();
  ms := round(extract(epoch from clock_timestamp() - t) * 1000)::int;
  insert into admin_foto (id, dados, gerado_em, levou_ms) values ('painel', d, now(), ms)
  on conflict (id) do update set dados = excluded.dados, gerado_em = excluded.gerado_em, levou_ms = excluded.levou_ms;
  return d || jsonb_build_object('gerado_em', now(), 'levou_ms', ms);
end $$;
revoke all on function public._admin_painel_grava() from public, anon, authenticated;

-- ── 4) O que a tela chama ───────────────────────────────────────────────────
-- Sem parâmetro, a foto guardada (e só na primeira vez da vida faz a conta).
-- Com p_agora, uma nova — a não ser que a guardada tenha menos de 45 segundos.
create or replace function public.admin_painel(p_agora boolean default false)
returns jsonb language plpgsql volatile security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  f    admin_foto%rowtype;
  novo jsonb;
begin
  if not _is_admin() then return null; end if;
  select * into f from admin_foto where id = 'painel';
  if f.id is null or (coalesce(p_agora, false) and f.gerado_em < now() - interval '45 seconds') then
    novo := _admin_painel_grava();
    if novo is not null then return novo; end if;
    -- Outra conta estava no meio: a foto pode ter acabado de chegar.
    select * into f from admin_foto where id = 'painel';
  end if;
  if f.id is null then return jsonb_build_object('ocupado', true); end if;
  return f.dados || jsonb_build_object('gerado_em', f.gerado_em, 'levou_ms', f.levou_ms);
end $$;
revoke all on function public.admin_painel(boolean) from public, anon;
grant execute on function public.admin_painel(boolean) to authenticated;

-- ── 5) O banco por dentro ───────────────────────────────────────────────────
create or replace function public.admin_banco()
returns jsonb language plpgsql stable security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  tarefas jsonb;
  erro    text;
begin
  if not _is_admin() then return null; end if;
  -- As tabelas do pg_cron moram em outro esquema, e no ensaio local elas não
  -- existem: sem acesso, a tela diz o motivo e mostra o resto.
  begin
    execute 'select coalesce(jsonb_agg(row_to_json(x) order by x.nome), ''[]''::jsonb) from (
      select j.jobname as nome, j.schedule as agenda, j.active as ativa,
             u.status as estado, u.start_time as inicio,
             round(extract(epoch from u.end_time - u.start_time) * 1000)::int as ms,
             case when u.status = ''failed'' then left(u.return_message, 200) end as recado,
             (select count(*) from cron.job_run_details r
              where r.jobid = j.jobid and r.status = ''failed'' and r.start_time > now() - interval ''7 days'')::int as falhas7d
      from cron.job j
      left join lateral (select * from cron.job_run_details r where r.jobid = j.jobid order by r.runid desc limit 1) u on true
    ) x' into tarefas;
  exception when others then
    erro := left(sqlerrm, 200);
  end;
  return jsonb_build_object(
    'generated_at', now(),
    'migration', '20261225a',
    'bytes', pg_database_size(current_database()),
    'cota', 500 * 1024 * 1024::bigint,
    'tabelas', (select coalesce(jsonb_agg(row_to_json(x) order by x.bytes desc), '[]'::jsonb) from (
      select n.nspname || '.' || c.relname as nome, greatest(c.reltuples, 0)::bigint as linhas,
             pg_total_relation_size(c.oid) as bytes, pg_indexes_size(c.oid) as indices
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'm') and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
      order by 3 desc limit 20) x),
    'tarefas', tarefas,
    'tarefas_erro', erro,
    'foto', (select jsonb_build_object('gerado_em', gerado_em, 'levou_ms', levou_ms) from admin_foto where id = 'painel')
  );
end $$;
revoke all on function public.admin_banco() from public, anon;
grant execute on function public.admin_banco() to authenticated;

-- ── 6) A primeira foto e a tarefa ───────────────────────────────────────────
do $$
begin
  perform public._admin_painel_grava();
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'sleevu-admin-painel';
    perform cron.schedule('sleevu-admin-painel', '7,37 * * * *', 'select 1 from public._admin_painel_grava();');
  end if;
end $$;

select 'foto do painel' as o_que, levou_ms || ' ms' as tempo,
       pg_size_pretty(pg_column_size(dados)::bigint) as tamanho,
       'visitantes em 7 dias: ' || (dados->'janelas'->'7'->'atual'->>'visitantes') as detalhe
from public.admin_foto where id = 'painel';

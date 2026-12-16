-- ============================================================================
-- 20261216b — /admin: aba Técnico › Robôs (admin_robos)
--
-- POR QUE: em 16/12/2026 o "pico de visitas diretas" de 13–15/12 era um
-- raspador disfarçado de gente (20261216a). O painel só mostrava "robôs" como
-- um total de páginas escondido na aba Qualidade, sem dizer QUANTOS robôs,
-- de que TIPO, de ONDE nem o que eles abrem — e o Fernando quer acompanhar
-- isso por dia: se alguém usa o site com robô, é pra alguma coisa.
--
-- O QUE ENTRA: admin_robos(days), só leitura, pelos pageviews com bot=true
-- (o robô que executa o JS do site; o que só baixa o HTML nunca manda evento
-- e só o Cloudflare vê):
--   - total e anterior: páginas e navegadores-robô no período e no período
--     anterior do mesmo tamanho; gente: as páginas de gente no período (pra
--     dizer que parte do que foi aberto é robô);
--   - tipos: o motivo de cada página ter virado robô, recalculado na leitura
--     (o guard não grava o motivo):
--       raspador  = navegador da robos_raspador ou que bate na regra
--                   _raspador_sg_cn (o disfarçado de gente da 20261216a);
--       webdriver = navigator.webdriver ligado (props.wd = '1');
--       declarado = o resto: user-agent de buscador/monitor/ferramenta ou
--                   sem user-agent (o user-agent não é gravado, então os
--                   dois não se separam aqui);
--   - serie: por dia, as páginas de cada tipo, os navegadores-robô e as
--     páginas de gente;
--   - paises (props.co; '??' = sem país), paginas (path) e jogos (game).
--
-- DEPENDE DA 20261216a (_raspador_sg_cn e robos_raspador): aplicar depois
-- dela. Sem tabela nova; nasce com o execute só pro authenticated, que ainda
-- passa pelo _is_admin(), e com `statement_timeout = 30s` (RPC nova do painel
-- nasce com os 8 s do papel, 20261031a). ADITIVA e sem ordem com o JS: sem
-- ela, a aba Robôs mostra o aviso e o resumo antigo (Gente × robôs, robôs
-- por dia). Pode aplicar duas vezes.
--
-- REGRA de sempre: nenhum cifrão dentro de corpo de função (o SQL Editor do
-- Supabase se perde, 24/09/2026).
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
--
-- Conferir depois de aplicar: abrir /admin › Técnico › Robôs (7 dias) — o
-- raspador aparece como "Disfarçados de gente" em 13–16/12 e Singapura/China
-- no topo dos países.
-- ============================================================================

create or replace function public.admin_robos(days int default 30)
returns jsonb language plpgsql stable security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  d    int;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ini  timestamptz;
  ant  timestamptz;
  res  jsonb;
begin
  if not _is_admin() then return null; end if;
  d   := greatest(1, least(coalesce(days, 30), 365));
  ini := (hoje - (d - 1))::timestamp at time zone 'America/Sao_Paulo';
  ant := (hoje - (2 * d - 1))::timestamp at time zone 'America/Sao_Paulo';

  with
  pv as (
    select e.anon, e.uid, e.path, e.game, e.ts, e.bot,
           (e.ts at time zone 'America/Sao_Paulo')::date as dia,
           case when jsonb_typeof(e.props) = 'object' then e.props else '{}'::jsonb end as p
    from events e
    where e.name = 'pageview' and e.ts >= ant
  ),
  rb as (
    select pv.anon, pv.path, pv.game, pv.ts, pv.dia, pv.p,
      case
        when pv.anon in (select r.anon from robos_raspador r)
          or _raspador_sg_cn(pv.p->>'co', pv.p->>'l', pv.p->>'d' = 'd', pv.p->>'r', pv.uid is not null) then 'raspador'
        when pv.p->>'wd' = '1' then 'webdriver'
        else 'declarado'
      end as tipo
    from pv
    where pv.bot
  ),
  atual as (select * from rb where rb.ts >= ini),
  dias as (select (hoje - i)::date as dia from generate_series(0, d - 1) i),
  por_dia as (
    select a.dia,
           count(*) filter (where a.tipo = 'declarado') as declarado,
           count(*) filter (where a.tipo = 'webdriver') as webdriver,
           count(*) filter (where a.tipo = 'raspador') as raspador,
           count(distinct a.anon) as navegadores
    from atual a group by a.dia
  ),
  gente_dia as (
    select pv.dia, count(*) as gente from pv where not pv.bot and pv.ts >= ini group by pv.dia
  )
  select jsonb_build_object(
    'days', d,
    'total', (select jsonb_build_object('pageviews', count(*), 'navegadores', count(distinct a.anon)) from atual a),
    'anterior', (select jsonb_build_object('pageviews', count(*), 'navegadores', count(distinct r.anon)) from rb r where r.ts < ini),
    'gente', (select count(*) from pv where not pv.bot and pv.ts >= ini),
    'tipos', (select coalesce(jsonb_agg(x order by x.pageviews desc), '[]'::jsonb) from (
        select a.tipo, count(*) as pageviews, count(distinct a.anon) as navegadores
        from atual a group by a.tipo) x),
    'serie', (select coalesce(jsonb_agg(jsonb_build_object(
        'day', g.dia,
        'declarado', coalesce(s.declarado, 0), 'webdriver', coalesce(s.webdriver, 0), 'raspador', coalesce(s.raspador, 0),
        'navegadores', coalesce(s.navegadores, 0), 'gente', coalesce(h.gente, 0)) order by g.dia), '[]'::jsonb)
        from dias g left join por_dia s on s.dia = g.dia left join gente_dia h on h.dia = g.dia),
    'paises', (select coalesce(jsonb_agg(x order by x.pageviews desc), '[]'::jsonb) from (
        select coalesce(nullif(upper(a.p->>'co'), ''), '??') as co, count(*) as pageviews, count(distinct a.anon) as navegadores
        from atual a group by 1 order by 2 desc limit 20) x),
    'paginas', (select coalesce(jsonb_agg(x order by x.views desc), '[]'::jsonb) from (
        select a.path, count(*) as views from atual a where coalesce(a.path, '') <> '' group by 1 order by 2 desc limit 15) x),
    'jogos', (select coalesce(jsonb_agg(x order by x.views desc), '[]'::jsonb) from (
        select a.game, count(*) as views from atual a where coalesce(a.game, '') <> '' group by 1 order by 2 desc limit 10) x)
  ) into res;
  return res;
end $$;
revoke all on function public.admin_robos(int) from public, anon;
grant execute on function public.admin_robos(int) to authenticated;

-- ============================================================================
-- 20261224a — /admin: a consulta de erros (Qualidade) para de classificar todo
-- mundo pra usar só quem teve erro
--
-- POR QUE: em 24/12/2026 a `admin_erros(30)` levava de 12 a 14 s, com o banco
-- quente, e o limite dela é 30. É o quadro Qualidade do Resumo e a aba Técnico ›
-- Qualidade. Ela descobria o aparelho e se era robô de TODO navegador com
-- página aberta em 60 dias (147 mil, quase todos robô), e aproveitava só os que
-- tinham erro no período (5 mil). Em 90 dias era pior: 210 mil erros, quase
-- todos já marcados como robô, entravam no cruzamento só pra sair em seguida.
--
-- O QUE MUDA: a ordem. Primeiro pega os erros de quem não é robô, depois
-- classifica só os navegadores deles. A regra, o formato e os números são os
-- da 20261003a, linha por linha: erro marcado de robô nunca aparecia mesmo
-- (`where not robo`), e navegador sem erro nunca entrava na conta.
--
-- Só troca a função: não mexe em tabela, índice nem dado. Sem ordem com o JS,
-- pode aplicar duas vezes. O `set statement_timeout` vai no create porque o
-- `create or replace` apagaria o que a 20261031a pôs.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
--
-- Conferir e medir depois de aplicar (roda como o admin, sem mudar nada):
--   begin;
--   select set_config('request.jwt.claims',
--     json_build_object('sub', user_id, 'role', 'authenticated')::text, true)
--     from profiles where is_admin limit 1;
--   explain analyze select public.admin_erros(30);
--   rollback;
--
-- Desfazer: rodar de novo a 20261003a e a 20261031a, nesta ordem.
-- ============================================================================

create or replace function public.admin_erros(days int default 30)
returns jsonb language plpgsql stable security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  ini timestamptz := now() - make_interval(days => greatest(1, least(coalesce(days, 30), 400)));
  r jsonb;
begin
  if not exists (select 1 from profiles where user_id = auth.uid() and is_admin) then return null; end if;

  with bruto as materialized (
    -- o erro que já chega marcado de robô sai aqui, antes do cruzamento
    select ts, path, anon, props
    from events
    where name = 'jserror' and not bot and ts >= ini
  ),
  aparelho as (
    -- classe do aparelho e robô, pelo pageview do mesmo navegador anônimo:
    -- só dos navegadores que têm erro no período. O lateral é de propósito:
    -- com um `anon in (...)` o Postgres errava a conta e lia todas as páginas
    -- do período; assim ele busca as de cada navegador pelo events_anon_idx
    select n.anon, x.d, x.robo
    from (select distinct b.anon from bruto b where b.anon is not null) n
    cross join lateral (
      select mode() within group (order by p.props->>'d') as d,
             bool_or(p.bot or coalesce(p.props->>'wd', '') = '1') as robo
      from events p
      where p.anon = n.anon and p.name = 'pageview' and p.ts >= ini - interval '30 days'
    ) x
  ),
  erro as (
    select e.ts, e.path, e.anon,
           coalesce(nullif(e.props->>'d', ''), a.d) as d,
           coalesce(a.robo, false) as robo,
           coalesce(nullif(e.props->>'k', ''), 'js') as k,
           left(regexp_replace(coalesce(e.props->>'m', ''), '[0-9]+', 'N', 'g'), 160) as msg,
           coalesce(e.props->>'s', '') as fonte,
           -- 1º quadro: o `f` do v2 já vem limpo; do v1, a URL:linha:coluna da
           -- fonte sem a origem e sem o hash — os dois caem na mesma assinatura
           regexp_replace(regexp_replace(
             coalesce(e.props->'f'->>0, substring(e.props->>'s' from '(https?://[^ ()@]+:[0-9]+:[0-9]+)'), e.props->>'s', ''),
             '^https?://(www\.)?sleevu\.app/', ''), '\.[0-9a-f]{8}\.(js|css)', '.\1', 'g') as quadro,
           nullif(e.props->>'v', '') as leva,
           nullif(e.props->>'b', '') as b,
           nullif(e.props->>'iab', '') as iab
    from bruto e
    left join aparelho a on a.anon = e.anon
  ),
  gente as (
    select *,
      case
        when k in ('terceiro', 'recurso', 'csp', 'armazenamento', 'falha') then k
        when msg ~* '(failed to fetch|load failed|networkerror when attempting|network request failed|network connection was lost|internet connection appears to be offline)' then 'rede'
        when msg ~* '^script error' or quadro ~* '(googlesyndication|cloudflareinsights|challenges\.cloudflare|gstatic\.com)' then 'terceiro'
        when quadro ~* '(chrome|moz|safari|safari-web)-extension:|webkit-masked-url:' then 'extensao'
        when msg ~* '(unexpected token .<|expected expression, got .<|dynamically imported module|importing a module script failed)' then 'leva velha'
        when msg ~* '(quotaexceeded|quota has been exceeded|operation is insecure|access is denied for this document)' then 'armazenamento'
        when msg ~* 'resizeobserver loop' then 'ruido'
        else 'investigar'
      end as classe
    from erro
    where not robo
  ),
  pv as (
    select ts::date as dia, coalesce(props->>'d', '?') as d, count(*) as views, count(distinct anon) as visitantes
    from events
    where name = 'pageview' and not bot and coalesce(props->>'wd', '') <> '1' and ts >= ini
    group by 1, 2
  ),
  assinatura as (
    select classe, k, msg, quadro,
           min(fonte) as fonte,
           count(*) as vezes,
           count(distinct anon) as navegadores,
           count(*) filter (where d = 'm') as celular,
           count(*) filter (where d = 'd') as desktop,
           count(*) filter (where d is null or d not in ('m', 'd')) as sem_info,
           min(ts) as primeiro,
           max(ts) as ultimo,
           (array_agg(distinct leva) filter (where leva is not null))[1:6] as levas,
           (array_agg(distinct path) filter (where path is not null))[1:8] as paginas
    from gente
    group by classe, k, msg, quadro
    order by count(*) desc
    limit 200
  ),
  marcas as (
    -- navegadores e apps embutidos de cada assinatura (os 3 mais comuns)
    select g.msg, g.quadro, g.k,
           (select coalesce(jsonb_agg(jsonb_build_object('b', x.b, 'n', x.n) order by x.n desc), '[]'::jsonb)
              from (select b, count(*) as n from gente g2 where g2.msg = g.msg and g2.quadro = g.quadro and g2.k = g.k and b is not null group by b order by 2 desc limit 3) x) as navegadores,
           (select coalesce(jsonb_agg(jsonb_build_object('iab', x.iab, 'n', x.n) order by x.n desc), '[]'::jsonb)
              from (select iab, count(*) as n from gente g2 where g2.msg = g.msg and g2.quadro = g.quadro and g2.k = g.k and iab is not null group by iab order by 2 desc limit 3) x) as apps
    from (select distinct msg, quadro, k from assinatura) g
  )
  select jsonb_build_object(
    'dias', greatest(1, least(coalesce(days, 30), 400)),
    'desde', ini,
    'gerado', now(),
    'totais', (
      select coalesce(jsonb_object_agg(d, jsonb_build_object('erros', erros, 'navegadores', navegadores, 'views', views, 'visitantes', visitantes)), '{}'::jsonb)
      from (
        select coalesce(t.d, p.d) as d, coalesce(t.erros, 0) as erros, coalesce(t.navegadores, 0) as navegadores,
               coalesce(p.views, 0) as views, coalesce(p.visitantes, 0) as visitantes
        from (select coalesce(nullif(d, ''), '?') as d, count(*) as erros, count(distinct anon) as navegadores
              from gente group by 1) t
        full join (select d, sum(views) as views,
                          (select count(distinct anon) from events
                            where name = 'pageview' and not bot and coalesce(props->>'wd', '') <> '1'
                              and ts >= ini and coalesce(props->>'d', '?') = pvd.d) as visitantes
                   from pv pvd group by d) p on p.d = t.d
      ) z
    ),
    'serie', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'd', d, 'erros', erros, 'views', views) order by dia, d), '[]'::jsonb)
      from (
        select coalesce(e.dia, p.dia) as dia, coalesce(e.d, p.d) as d, coalesce(e.erros, 0) as erros, coalesce(p.views, 0) as views
        from (select ts::date as dia, coalesce(nullif(d, ''), '?') as d, count(*) as erros from gente group by 1, 2) e
        full join pv p on p.dia = e.dia and p.d = e.d
      ) s
    ),
    'assinaturas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'classe', a.classe, 'k', a.k, 'msg', a.msg, 'quadro', a.quadro, 'fonte', a.fonte,
               'vezes', a.vezes, 'navegadores', a.navegadores,
               'celular', a.celular, 'desktop', a.desktop, 'sem_info', a.sem_info,
               'primeiro', a.primeiro, 'ultimo', a.ultimo,
               'levas', coalesce(to_jsonb(a.levas), '[]'::jsonb), 'paginas', coalesce(to_jsonb(a.paginas), '[]'::jsonb),
               'browsers', m.navegadores, 'apps', m.apps
             ) order by a.vezes desc), '[]'::jsonb)
      from assinatura a
      join marcas m on m.msg = a.msg and m.quadro = a.quadro and m.k = a.k
    )
  ) into r;
  return r;
end $$;
revoke all on function public.admin_erros(int) from public, anon;
grant execute on function public.admin_erros(int) to authenticated;

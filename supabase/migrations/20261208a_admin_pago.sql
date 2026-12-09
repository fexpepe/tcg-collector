-- ============================================================================
-- 20261208a — /admin: o tráfego PAGO separado do orgânico, com a quebra por
-- campanha e por anúncio (Aquisição › Canais).
--
-- POR QUE: em 2026-12-08 o Fernando montou as primeiras campanhas pagas no
-- Meta Ads (pt-site-visitas e en-site-visits, tráfego ao site). O site não tem
-- Meta Pixel — decisão de privacidade em aberto: a CSP barra o
-- connect.facebook.net —, então a etiqueta do link, gravada pela medição do
-- próprio site, é o único jeito de ver no /admin quanto do tráfego veio dos
-- anúncios. O template de URL dos anúncios é
--   utm_source={{site_source_name}}&utm_medium=paid_social
--   &utm_campaign={{campaign.name}}&utm_content={{ad.name}}
-- e o Meta preenche o utm_source com fb, ig, an ou msg (onde o anúncio
-- rodou). Até aqui o painel juntava tudo isso em "Campanha (utm)", junto do
-- link de bio com ?utm_source=instagram e da abertura do push — e o clique
-- pago que chegasse sem etiqueta caía em "Redes sociais" (instagram.com,
-- l.facebook.com), misturado com o orgânico.
--
-- O QUE ENTRA:
--   1. _pago(props): a página veio de clique PAGO quando o utm_medium (props.m,
--      que o shared.js grava desde este deploy) é de mídia paga — paid_social,
--      paid, cpc, ppc, cpm, display… — ou quando é clique do Google Ads (k =
--      gclid, gbraid, wbraid, que só existem em anúncio). O fbclid NÃO conta:
--      o Instagram e o Facebook o põem em qualquer link, até de post orgânico.
--   2. admin_pago(days): pela 1ª página de cada VISITA (a régua da
--      admin_pulso: páginas do mesmo navegador sem pausa de 30 minutos):
--        - canais: "pago" + os canais orgânicos de sempre (_canal), no período
--          e no anterior do mesmo tamanho, cortado na mesma hora do dia;
--        - serie: visitas pagas × orgânicas por dia;
--        - fontes: onde o anúncio rodou (utm_source: fb, ig, an, msg…);
--        - campanhas e anuncios: visitas, visitantes, quantos eram novos
--          (a visita paga foi a 1ª página da vida no site), quantas visitas
--          passaram de 1 página, quantos já chegaram logados e o que fizeram
--          DEPOIS da 1ª visita paga daquela peça: 1ª carta na coleção,
--          conta criada, clique em loja;
--        - desde: o 1º dia do período com utm_medium gravado. Antes dele, um
--          clique pago do Meta não tem como ser separado e fica em
--          "Campanha (utm)".
--
-- SEM TABELA NOVA e sem mexer no events_guard: o utm_medium chega em
-- props.m do pageview, e props é jsonb livre (o guard só põe o teto de
-- 4 KB). Sem tabela, não há GRANT de tabela a dar; as duas funções nascem
-- com o execute fechado: a _pago só serve por dentro da admin_pago
-- (SECURITY DEFINER), e a admin_pago só pro authenticated, que ainda passa
-- pelo _is_admin().
--
-- ADITIVA e sem ordem com o JS: sem ela, a seção nova da aba Canais mostra
-- o aviso "aplique a 20261208a" e o resto do painel segue igual. O site grava
-- o utm_medium desde o deploy do JS, com ou sem esta migração: nada se perde
-- enquanto ela não entra. Pode aplicar duas vezes. Nasce com
-- `statement_timeout = 30s` (RPC nova do painel nasce com os 8 s do papel,
-- 20261031a).
--
-- REGRA de sempre: nenhum cifrão dentro de corpo de função (o SQL Editor do
-- Supabase se perde, 24/09/2026).
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
--
-- Conferir depois de aplicar:
--   select proname, proconfig from pg_proc where proname in ('_pago', 'admin_pago') order by 1;
--     -- 2 linhas; a admin_pago com {statement_timeout=30s}
--   select has_function_privilege('anon', 'public.admin_pago(int)', 'execute');           -- false
--   select has_function_privilege('authenticated', 'public._pago(jsonb)', 'execute');     -- false
--   select _pago('{"m": "paid_social"}'), _pago('{"k": "gclid"}'), _pago('{"k": "fbclid"}'), _pago('{"u": "instagram"}');
--     -- true, true, false, false
-- ============================================================================

-- ── 1) Clique pago ──────────────────────────────────────────────────────────
-- Sem cifrão na regex (ver o cabeçalho): "contém", não "é igual". Pega as
-- grafias comuns (paid_social, paid-social, paidsocial, cpc, ppc, cpm,
-- display) sem precisar de lista fechada.
create or replace function public._pago(p jsonb)
returns boolean language sql immutable as $$
  select coalesce(p->>'m', '') ~* '(paid|cpc|ppc|cpm|display)'
      or coalesce(p->>'k', '') in ('gclid', 'gbraid', 'wbraid')
$$;
revoke all on function public._pago(jsonb) from public, anon, authenticated;

-- ── 2) Pago × orgânico, por campanha e por anúncio ──────────────────────────
create or replace function public.admin_pago(days int default 30)
returns jsonb language plpgsql stable security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  d       int;
  hoje    date := (now() at time zone 'America/Sao_Paulo')::date;
  ini     timestamptz;
  ant     timestamptz;
  ant_fim timestamptz;
  res     jsonb;
begin
  if not _is_admin() then return null; end if;
  d       := greatest(1, least(coalesce(days, 30), 365));
  ini     := (hoje - (d - 1))::timestamp at time zone 'America/Sao_Paulo';
  ant     := (hoje - (2 * d - 1))::timestamp at time zone 'America/Sao_Paulo';
  ant_fim := now() - make_interval(days => d);

  with pv as (
    select anon, uid, ts, coalesce(props, '{}'::jsonb) as props,
           case when ts >= ini then 'a' when ts < ant_fim then 'b' end as jan
    from events
    where name = 'pageview' and not bot and anon is not null and ts >= ant
  ),
  -- Visitas: páginas do mesmo navegador sem pausa de 30 minutos (a régua da
  -- admin_pulso). `sid` numera as visitas de cada navegador.
  marcas as (
    select anon, uid, ts, jan, props,
      case when lag(ts) over w is null or ts - lag(ts) over w > interval '30 minutes' then 1 else 0 end as nova
    from pv
    window w as (partition by anon order by ts)
  ),
  sess as (
    select *, sum(nova) over (partition by anon order by ts rows unbounded preceding) as sid from marcas
  ),
  -- Uma linha por visita. A 1ª página dá a origem, a janela e se a pessoa
  -- chegou logada (já tinha conta); a conta de páginas diz se engajou.
  visitas as (
    select anon, sid, min(ts) as ini_ts,
      (array_agg(jan order by ts))[1] as jan,
      (array_agg(props order by ts))[1] as p0,
      (array_agg(uid order by ts))[1] is not null as logada,
      count(*)::int as paginas
    from sess group by anon, sid
  ),
  v as (
    select *, case when _pago(p0) then 'pago' else _canal(p0->>'r', p0->>'u') end as canal
    from visitas where jan is not null
  ),
  canais as (
    select canal as k,
      count(*) filter (where jan = 'a')::int as a,
      count(*) filter (where jan = 'b')::int as b,
      count(distinct anon) filter (where jan = 'a')::int as visitantes,
      count(*) filter (where jan = 'a' and paginas >= 2)::int as engajadas
    from v group by 1
  ),
  dias as (select (hoje - g)::date as dia from generate_series(0, d - 1) g),
  vdia as (
    select (ini_ts at time zone 'America/Sao_Paulo')::date as dia,
      count(*) filter (where canal = 'pago')::int as pagas,
      count(*) filter (where canal <> 'pago')::int as organicas
    from v where jan = 'a' group by 1
  ),
  pagas as (
    select anon, ini_ts, paginas, logada,
      coalesce(nullif(lower(left(p0->>'u', 20)), ''), '?') as fonte,
      coalesce(nullif(lower(left(p0->>'c', 30)), ''), '(sem campanha)') as campanha,
      coalesce(nullif(lower(left(p0->>'a', 30)), ''), '(sem anúncio)') as anuncio
    from v where canal = 'pago' and jan = 'a'
  ),
  fontes as (
    select fonte, count(*)::int as visitas, count(distinct anon)::int as visitantes from pagas group by 1
  ),
  -- Navegador × peça: a 1ª visita paga dele por aquele anúncio no período. O
  -- 2º grouping set faz a mesma conta pela campanha inteira (anuncio nulo):
  -- quem viu duas peças da mesma campanha conta UMA vez nela.
  quem as (
    select anon, campanha, anuncio, min(ini_ts) as ini_ts, count(*)::int as visitas,
      count(*) filter (where paginas >= 2)::int as engajadas, bool_or(logada) as logada
    from pagas
    group by grouping sets ((anon, campanha, anuncio), (anon, campanha))
  ),
  -- O que fez DEPOIS da 1ª visita paga daquela peça (no período).
  acao as (
    select q.anon, q.campanha, q.anuncio,
      bool_or(e.name = 'collection_first') as ativou,
      bool_or(e.name = 'signup') as conta,
      bool_or(e.name = 'store_click') as loja
    from quem q join events e on e.anon = q.anon and e.ts >= q.ini_ts
    where e.ts >= ini and not e.bot and e.name in ('collection_first', 'signup', 'store_click')
    group by 1, 2, 3
  ),
  -- Novo = a visita paga foi a 1ª página da vida dele no site.
  primeira as (
    select anon, min(ts) as first_ts from events
    where name = 'pageview' and not bot and anon in (select anon from pagas)
    group by anon
  ),
  linhas as (
    select q.campanha, q.anuncio,
      sum(q.visitas)::int as visitas, count(*)::int as visitantes,
      count(*) filter (where f.first_ts >= q.ini_ts)::int as novos,
      sum(q.engajadas)::int as engajadas,
      count(*) filter (where q.logada)::int as logados,
      count(*) filter (where c.ativou)::int as ativaram,
      count(*) filter (where c.conta)::int as contas,
      count(*) filter (where c.loja)::int as loja
    from quem q
    left join primeira f on f.anon = q.anon
    left join acao c on c.anon = q.anon and c.campanha = q.campanha and c.anuncio is not distinct from q.anuncio
    group by 1, 2
  )
  select jsonb_build_object(
    'generated_at', now(),
    'days', d,
    'migration', '20261208a',
    'desde', (select (min(ts) at time zone 'America/Sao_Paulo')::date from pv where props ? 'm'),
    'canais', (select coalesce(jsonb_agg(row_to_json(c) order by c.a + c.b desc), '[]'::jsonb) from canais c),
    'serie', (select coalesce(jsonb_agg(jsonb_build_object(
        'day', to_char(x.dia, 'YYYY-MM-DD'), 'pagas', coalesce(y.pagas, 0), 'organicas', coalesce(y.organicas, 0)
      ) order by x.dia), '[]'::jsonb)
      from dias x left join vdia y using (dia)),
    'fontes', (select coalesce(jsonb_agg(row_to_json(f) order by f.visitas desc), '[]'::jsonb) from fontes f),
    'campanhas', (select coalesce(jsonb_agg(to_jsonb(l) - 'anuncio' order by l.visitas desc), '[]'::jsonb)
      from (select * from linhas where anuncio is null order by visitas desc limit 50) l),
    'anuncios', (select coalesce(jsonb_agg(row_to_json(l) order by l.visitas desc), '[]'::jsonb)
      from (select * from linhas where anuncio is not null order by visitas desc limit 100) l)
  ) into res;
  return res;
end $$;
revoke all on function public.admin_pago(int) from public, anon;
grant execute on function public.admin_pago(int) to authenticated;

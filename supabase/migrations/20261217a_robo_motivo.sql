-- ============================================================================
-- 20261217a — robô: o guard grava POR QUE cada evento virou robô
--
-- POR QUE: a aba Técnico › Robôs (20261216b) recalcula o motivo na leitura,
-- e testa o navigator.webdriver ANTES do user-agent, porque o user-agent
-- nunca foi gravado. Resultado, visto em 16/12/2026: dos 34 mil pageviews
-- "Automatizados" de 30 dias, quase todos eram do OAI-SearchBot (a busca do
-- ChatGPT). Ele diz no user-agent quem é, mas abre as páginas de carta num
-- navegador de verdade com o webdriver ligado. Na borda, no mesmo período:
-- 45 mil páginas de carta, 238 mil imagens e 78 mil arquivos de catálogo,
-- batendo dia a dia com a série (27/11: 4.830 cartas × 4.028 automatizados;
-- 03/12: 3.180 × 2.700). "Automatizados" devia ser só quem NÃO diz que é robô.
--
-- O QUE MUDA:
--   1) events_guard = cópia da 20261216a. O teste de user-agent e o de
--      webdriver vão para duas variáveis (as MESMAS expressões, sem mudar uma
--      vírgula). Todo evento que vira robô sai com props.bt = o tipo:
--        declarado = o user-agent diz (buscador, monitor, ferramenta) ou não
--                    há user-agent, mesmo com o webdriver ligado;
--        webdriver = navegador comum com o navigator.webdriver ligado;
--        raspador  = só a regra _raspador_sg_cn pegou (20261216a).
--      O bt que o cliente mandar é sempre jogado fora. Só mexe em props nulo
--      ou OBJETO, como o bloco do país.
--   2) admin_robos = a da 20261216b, mas usa o props.bt quando ele existe.
--      Sem ele (evento de antes desta migração), recalcula como antes. Devolve
--      também sem_motivo: quantas páginas de robô do período ainda seguem a
--      regra antiga. O painel avisa enquanto houver.
--
-- NÃO É RETROATIVA: o user-agent dos eventos antigos não existe em lugar
-- nenhum. Robô antigo sem webdriver já cai certo em "Se identificam"; o que
-- tinha webdriver segue em "Automatizados" até sair da janela (em ~30 dias a
-- janela padrão fica limpa).
--
-- ADITIVA e sem ordem com o JS: o painel novo lê o sem_motivo se ele vier, e
-- o antigo ignora. Nenhuma tabela nova, nenhum update. Pode aplicar duas
-- vezes.
--
-- REGRA de sempre: nenhum cifrão dentro de corpo de função (o SQL Editor do
-- Supabase se perde, 24/09/2026).
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
--
-- Conferir depois de aplicar (uns minutos depois, com tráfego):
--   select props->>'bt' as tipo, count(*) from public.events
--    where bot and ts > now() - interval '1 hour' group by 1 order by 2 desc;
--   -- os tipos que apareceram, e o nulo só nos eventos de antes de aplicar;
--   select count(*) from public.events
--    where not bot and props ? 'bt' and ts > now() - interval '1 hour';
--   -- zero: gente nunca leva o bt.
-- E no /admin › Técnico › Robôs a nota de "regra antiga" diz quantas páginas
-- do período ainda vêm de antes.
-- ============================================================================

-- ── 1) O guard: cópia da 20261216a + o motivo ──────────────────────────────
create or replace function public.events_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  h  json;
  ua text;
  co text;
  por_ua boolean;
  por_wd boolean;
begin
  if new.name is null or new.name not in (
    'pageview', 'jserror',
    'export_done', 'import_done', 'deck_created', 'backup_done', 'share_created',
    'scan_open', 'scan_done', 'card_added', 'collection_first', 'login_gate',
    'store_click', 'signup', 'search_empty', 'share_open', 'pwa_install',
    'ad_view', 'ad_click',
    'page_time', 'search_hit', 'onboard_state', 'exp_view', 'push_sent'
  ) then
    perform _descarta('lista', new.name);
    return null;
  end if;
  if length(coalesce(new.path, '')) > 80
     or length(coalesce(new.anon, '')) > 64
     or length(coalesce(new.game, '')) > 32 then
    perform _descarta('tamanho', new.name);
    return null;
  end if;
  if pg_column_size(new.props) > 4096 then
    perform _descarta('tamanho', new.name);
    return null;
  end if;
  -- 60/min POR VISITANTE (anon) dentro do mesmo IP, e um teto de 600/min
  -- pro IP inteiro (o freio contra quem gira o anon pra fugir do limite).
  if not _rate_ok('events:' || left(coalesce(new.anon, ''), 64), 60) then
    perform _descarta('ritmo', new.name);
    return null;
  end if;
  if not _rate_ok('events', 600) then
    perform _descarta('ritmo_ip', new.name);
    return null;
  end if;

  new.uid := auth.uid();

  h  := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  ua := coalesce(h->>'user-agent', '');
  co := upper(coalesce(h->>'cf-ipcountry', ''));
  -- Os dois primeiros motivos em variável (20261217a): o new.bot é o mesmo de
  -- antes, e o bloco do fim diz qual deles pegou.
  por_ua := (
    ua = ''
    or ua ~* 'bot(/|;|\)|\s|\Z)'
    or ua ~* '(crawl|spider|slurp|headless|phantomjs|lighthouse|pagespeed|scrapy|python-requests|python/|aiohttp|httpx|curl/|wget/|go-http-client|java/|okhttp|libwww|facebookexternalhit|bytespider|perplexity|anthropic|openai|semrush|ahrefs|mj12|petalbot|uptimerobot|betteruptime|statuscake|pingdom|site24x7)'
  );
  por_wd := coalesce(new.props->>'wd', '') = '1';
  new.bot := (
    por_ua
    or por_wd
    -- O raspador de 2026-12 (cabeçalho da 20261216a). O idioma vem do
    -- pageview (props.l) ou, nos outros eventos, do Accept-Language; o
    -- aparelho, do user-agent e, no pageview, do ponteiro.
    or _raspador_sg_cn(
         co,
         coalesce(new.props->>'l', h->>'accept-language'),
         ua !~* '(mobile|android|iphone|ipad)' and coalesce(new.props->>'d', 'd') = 'd',
         new.props->>'r',
         new.uid is not null)
  );

  -- Por que é robô (20261217a), em props.bt: o user-agent manda (quem diz que
  -- é robô se identifica, mesmo rodando automatizado, como a busca do
  -- ChatGPT), depois o webdriver e, por último, a regra do raspador. O bt que
  -- o cliente mandar sai sempre, e gente nunca leva bt. Como no bloco do
  -- país, só mexe em props nulo ou OBJETO.
  if new.props is null or jsonb_typeof(new.props) = 'object' then
    if new.bot then
      new.props := (coalesce(new.props, '{}'::jsonb) - 'bt') || jsonb_build_object('bt',
        case when por_ua then 'declarado' when por_wd then 'webdriver' else 'raspador' end);
    elsif new.props ? 'bt' then
      new.props := new.props - 'bt';
    end if;
  end if;

  -- País do pageview (cabeçalho da 20261110a): as 2 letras do cf-ipcountry,
  -- nunca o que o cliente mandar, e nada no app das lojas.
  -- Só mexe em props nulo ou OBJETO: tirar chave de um jsonb que é número ou
  -- lista dá erro, e o guard nunca pode recusar um insert que antes entrava.
  if new.name = 'pageview' and (new.props is null or jsonb_typeof(new.props) = 'object') then
    if co ~ '^[A-Z][A-Z]\Z' and co not in ('XX', 'T1')
       and coalesce(new.props->>'pl', '') not in ('android', 'ios') then
      new.props := (coalesce(new.props, '{}'::jsonb) - 'co') || jsonb_build_object('co', co);
    elsif new.props ? 'co' then
      new.props := new.props - 'co';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.events_guard() from public, anon, authenticated;

-- ── 2) A aba: admin_robos lê o motivo gravado ───────────────────────────────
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
    'sem_motivo', (select count(*) from atual a where not a.com_motivo),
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

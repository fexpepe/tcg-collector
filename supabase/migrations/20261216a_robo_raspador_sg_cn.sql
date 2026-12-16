-- ============================================================================
-- Raspador de Singapura/China (2026-12-16): marca como robô daqui pra frente
-- e desde 01/12, e refaz a série
--
-- Em 15/12 o /admin mostrou ~1.000 visitas "Direto / app" num dia (o normal
-- era 150–250), quase todas numa página de carta ou set (`detail`) e
-- embora logo depois: 98% de rejeição, 17 s de mediana, 77% no computador. A
-- Audiência dos 7 dias tinha Singapura com 732 visitantes (antes: 22) e a
-- China com 488 (antes: 2), 1,0–1,1 página por visitante, 3,5–14% no
-- celular, e o idioma "zh" em 21,8% de todas as páginas.
--
-- É robô, e não gente:
--   - o Cloudflare Web Analytics (o beacon do próprio Cloudflare, que mede
--     página carregada no navegador) não viu NENHUM visitante de Singapura ou
--     da China entre 14 e 16/12 — viu o Brasil, os EUA, a Tailândia… O nosso
--     evento chega, o dele não: um navegador automático que executa o JS do
--     site e barra o script de terceiros;
--   - na borda (zona sleevu.app, 11→16/12), as requisições de Singapura e da
--     China com navegador de computador foram de ~1.100–1.700 por dia (11 e
--     12/12) pra 10,8 mil (13/12), 21,6 mil (14/12) e 32,1 mil (15/12), e
--     seguiam a ~1.300–1.700 por hora na madrugada de 16/12. Baixam tudo (CSS,
--     JS, os JSON de dados, até o sw.js): é um navegador inteiro;
--   - o user-agent gira: Chrome 101, 116, 119, 120, 123, 148, 149, 150 e Edge
--     101, em Mac e Windows, cada um com quase exatamente ~100 requisições.
--     Gente de verdade não se reparte assim; é rodízio de identidade.
-- O flag de webdriver não acende (navegador "furtivo") e o user-agent é de
-- Chrome comum, então nenhuma das regras de 2026-09 pegava.
--
-- A regra (_raspador_sg_cn), estreita de propósito — TODAS juntas:
--   1. país da borda CN ou SG (o cf-ipcountry; nunca o que o cliente manda);
--   2. navegador em chinês (props.l do pageview, ou o Accept-Language nos
--      outros eventos);
--   3. computador: user-agent sem mobile/android/iphone/ipad e, no pageview,
--      ponteiro fino (props.d = 'd');
--   4. sem site de origem (props.r vazio);
--   5. sem conta (uid nulo): quem está logado é gente.
-- Quem é gente e cai nos cinco sai junto — é o custo, e ele é pequeno: antes
-- do robô, a China tinha 2 visitantes por semana e Singapura 22.
--
-- O que muda:
--   - DAQUI PRA FRENTE: o events_guard (cópia da 20261110a) acende `bot` nos
--     eventos que batem na regra. Nada é descartado: o evento entra, só fora
--     da conta de gente (como os crawlers e o webdriver);
--   - PRA TRÁS, desde 01/12: navegador (uuid anônimo) cujas páginas TODAS
--     batem na regra e que não fez nenhuma ação de produto (carta, busca,
--     scanner, conta, link, loja… — só ver página e os eventos automáticos)
--     vai pra `robos_raspador` (trancada; é o que permite desfazer), e todos
--     os eventos dele desde 01/12 viram bot=true. Nada é APAGADO. A série é
--     refeita: metrics_daily do 1º dia atingido até hoje (a janela do MAU) e
--     events_daily dos dias atingidos. As abas que calculam na hora
--     (Audiência, Canais, Caminhos, Páginas, Retenção, Funil) se corrigem
--     sozinhas.
-- O que NÃO dá pra corrigir: o contador público card_views (um número por
-- carta, sem navegador).
--
-- Reaplicar é inofensivo: a lista não duplica, o update só pega o que ainda
-- não era robô e a regra enxerga o que ela mesma marcou.
--
-- ANTES de aplicar, dá pra ver o que sairia (só leitura, depois que os blocos
-- 1 e 2 existirem):
--   select (primeira at time zone 'America/Sao_Paulo')::date as dia,
--          count(*) as navegadores, sum(pageviews) as pageviews
--     from public._raspador_sg_cn_candidatos() group by 1 order by 1;
--
-- DESFAZER a parte de trás (a regra do guard fica; pra tirá-la, reaplicar a
-- 20261110a):
--   update public.events e set bot = false from public.robos_raspador r
--    where e.anon = r.anon and e.bot
--      and e.ts >= timestamptz '2026-12-01 03:00+00';
--   select public.metrics_snapshot(d::date)
--     from generate_series(date '2026-12-01', current_date, interval '1 day') d;
--   select public.events_rollup(d::date)
--     from generate_series(date '2026-12-01', current_date - 1, interval '1 day') d;
--   truncate public.robos_raspador;
--
-- REGRA DESTE ARQUIVO (a mesma da 20260928a): nenhum cifrão dentro de corpo
-- de função — confunde o SQL Editor do Supabase.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostrado no fim é o antes × depois de cada dia que mudou.
-- ============================================================================

-- ── 1) A lista do que foi marcado (trancada, como a robos_retro) ────────────
create table if not exists public.robos_raspador (
  anon        text primary key,
  primeira    timestamptz not null,
  pageviews   int not null,
  marcado_em  timestamptz not null default now()
);
alter table public.robos_raspador enable row level security;
revoke all on public.robos_raspador from public, anon, authenticated;

-- ── 2) A regra, num lugar só (o guard e a correção usam a mesma) ───────────
create or replace function public._raspador_sg_cn(
  p_co text, p_lingua text, p_computador boolean, p_origem text, p_logado boolean
)
returns boolean language sql immutable as $$
  select coalesce(upper(trim(p_co)) in ('CN', 'SG'), false)
     and coalesce(lower(left(trim(p_lingua), 2)) = 'zh', false)
     and coalesce(p_computador, false)
     and coalesce(p_origem, '') = ''
     and not coalesce(p_logado, false)
$$;
revoke all on function public._raspador_sg_cn(text, text, boolean, text, boolean) from public, anon, authenticated;

-- Navegadores de desde `p_desde` em que TODA página bate na regra e que não
-- fizeram nenhuma ação de produto. O que esta correção já marcou conta como
-- antes da marca: a prévia, a aplicação e a reaplicação veem o mesmo mundo.
create or replace function public._raspador_sg_cn_candidatos(p_desde date default date '2026-12-01')
returns table (anon text, primeira timestamptz, pageviews int)
language sql stable set search_path = public as $$
  with
  pv as (
    select e.anon, e.ts,
           jsonb_typeof(e.props) = 'object'
             and _raspador_sg_cn(e.props->>'co', e.props->>'l', e.props->>'d' = 'd', e.props->>'r', e.uid is not null) as bate
    from events e
    where e.name = 'pageview' and e.anon is not null
      and e.ts >= (p_desde::timestamp at time zone 'America/Sao_Paulo')
      and (not e.bot or e.anon in (select r.anon from robos_raspador r))
  ),
  por_anon as (
    select pv.anon, min(pv.ts) as primeira, count(*)::int as pageviews, bool_and(coalesce(pv.bate, false)) as todas
    from pv group by pv.anon
  ),
  -- Qualquer evento que a pessoa ESCOLHE disparar (os automáticos ficam de
  -- fora: página, erro, tempo na página, estado do onboarding, exposição de
  -- experimento e anúncio visto) tira o navegador da lista.
  agiu as (
    select distinct e.anon from events e
    where e.anon is not null
      and e.ts >= (p_desde::timestamp at time zone 'America/Sao_Paulo')
      and e.name not in ('pageview', 'jserror', 'page_time', 'onboard_state', 'exp_view', 'ad_view')
  )
  select a.anon, a.primeira, a.pageviews
  from por_anon a
  where a.todas
    and not exists (select 1 from agiu g where g.anon = a.anon)
$$;
revoke all on function public._raspador_sg_cn_candidatos(date) from public, anon, authenticated;

-- ── 3) Daqui pra frente: o guard (cópia da 20261110a + a regra) ─────────────
-- O país sai do cabeçalho UMA vez, no começo: a regra precisa dele em todo
-- evento, e o bloco do pageview segue gravando-o em props.co como antes.
create or replace function public.events_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  h  json;
  ua text;
  co text;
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
  new.bot := (
    ua = ''
    or ua ~* 'bot(/|;|\)|\s|\Z)'
    or ua ~* '(crawl|spider|slurp|headless|phantomjs|lighthouse|pagespeed|scrapy|python-requests|python/|aiohttp|httpx|curl/|wget/|go-http-client|java/|okhttp|libwww|facebookexternalhit|bytespider|perplexity|anthropic|openai|semrush|ahrefs|mj12|petalbot|uptimerobot|betteruptime|statuscake|pingdom|site24x7)'
    or coalesce(new.props->>'wd', '') = '1'
    -- O raspador de 2026-12 (cabeçalho deste arquivo). O idioma vem do
    -- pageview (props.l) ou, nos outros eventos, do Accept-Language; o
    -- aparelho, do user-agent e, no pageview, do ponteiro.
    or _raspador_sg_cn(
         co,
         coalesce(new.props->>'l', h->>'accept-language'),
         ua !~* '(mobile|android|iphone|ipad)' and coalesce(new.props->>'d', 'd') = 'd',
         new.props->>'r',
         new.uid is not null)
  );

  -- País do pageview (ver o cabeçalho): as 2 letras do cf-ipcountry, nunca o
  -- que o cliente mandar, e nada no app das lojas.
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

-- ── 4) Pra trás: a correção ─────────────────────────────────────────────────
-- A série de antes, pro relatório do fim.
drop table if exists pg_temp._serie_antes_raspador;
create temp table _serie_antes_raspador as
  select day, (data->>'mau')::int as mau, (data->>'pageviews')::int as pageviews
  from public.metrics_daily;

do $$
declare
  hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  desde timestamptz := date '2026-12-01'::timestamp at time zone 'America/Sao_Paulo';
  v_ini date;
  v_fim date;
  d     date;
begin
  insert into public.robos_raspador (anon, primeira, pageviews)
  select c.anon, c.primeira, c.pageviews from public._raspador_sg_cn_candidatos() c
  on conflict (anon) do nothing;

  update public.events e set bot = true
  from public.robos_raspador r
  where e.anon = r.anon and not e.bot and e.ts >= desde;

  select min((r.primeira at time zone 'America/Sao_Paulo')::date),
         max((r.primeira at time zone 'America/Sao_Paulo')::date)
    into v_ini, v_fim
  from public.robos_raspador r;
  if v_ini is null then
    raise notice 'Nenhum navegador do raspador desde 2026-12-01: nada a corrigir.';
    return;
  end if;

  -- Série de crescimento: o MAU de cada dia olha 30 dias pra trás e o robô
  -- segue ativo, então refaz até hoje.
  if to_regprocedure('public.metrics_snapshot(date)') is not null then
    for d in select g::date from generate_series(v_ini::timestamp, hoje::timestamp, interval '1 day') g loop
      perform public.metrics_snapshot(d);
    end loop;
  end if;
  -- Resumo diário dos eventos (20260928a): até ontem — o de hoje o job da
  -- noite monta, já sem o robô.
  if to_regprocedure('public.events_rollup(date)') is not null then
    for d in select g::date from generate_series(v_ini::timestamp, (hoje - 1)::timestamp, interval '1 day') g loop
      perform public.events_rollup(d);
    end loop;
  end if;
end $$;

-- ── 5) Relatório: cada dia da série que mudou, antes × depois ──────────────
select m.day as dia,
       a.mau as mau_antes, (m.data->>'mau')::int as mau_depois,
       a.pageviews as pageviews_antes, (m.data->>'pageviews')::int as pageviews_depois,
       (select count(*) from public.robos_raspador r
         where (r.primeira at time zone 'America/Sao_Paulo')::date = m.day) as navegadores_marcados
from public.metrics_daily m
join _serie_antes_raspador a using (day)
where a.mau is distinct from (m.data->>'mau')::int
   or a.pageviews is distinct from (m.data->>'pageviews')::int
order by m.day;

-- Conferir depois de aplicar:
--   select (primeira at time zone 'America/Sao_Paulo')::date as dia, count(*)
--     from public.robos_raspador group by 1 order by 1;
--   -- uns minutos depois, o que entra de novo de lá já nasce robô:
--   select bot, count(*) from public.events
--    where name = 'pageview' and ts > now() - interval '1 hour'
--      and props->>'co' in ('CN', 'SG') group by 1;
-- E, no /admin › Audiência (7 dias), Singapura e China voltam pro tamanho de
-- antes; em Técnico › Qualidade, essas páginas passam a aparecer como robô.

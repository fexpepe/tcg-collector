-- Onde as pessoas param antes de marcar a primeira carta (23/12/2026).
-- SÓ LEITURA: é um select, não grava nem apaga nada. Pode rodar de novo.
-- Colar inteiro no SQL Editor do Supabase e rodar; sai uma tabela só.
--
-- Conta PESSOAS (navegadores), sem robô e sem a conta de administrador, nos
-- últimos 30 dias. Cada pessoa entra uma vez, pelo jeito que chegou na 1ª
-- página dela no período. Quem já chegou logado fica numa linha à parte: essa
-- pessoa não é "visitante novo", e misturar deixaria o funil bonito demais.
with
paginas as materialized (
  select anon, uid, ts, path, coalesce(props, '{}'::jsonb) as props
  from public.events
  where name = 'pageview' and not bot and anon is not null
    and ts >= now() - interval '30 days'
),
dono as (
  select distinct p.anon from paginas p
  join public.profiles f on f.user_id = p.uid and f.is_admin
),
pessoas as (
  select anon,
    min(ts) as chegou,
    (array_agg(props order by ts))[1] as p0,
    (array_agg(uid order by ts))[1] is not null as ja_logada,
    count(*) as n_paginas,
    bool_or(path in ('detail', 'cards', 'explore')) as viu_cartas
  from paginas
  where anon not in (select anon from dono)
  group by anon
),
acoes as materialized (
  select anon, name, min(ts) as quando, (array_agg(path order by ts))[1] as onde,
    (array_agg(uid order by ts))[1] is not null as com_conta
  from public.events
  where not bot and anon is not null
    and ts >= now() - interval '30 days'
    and name in ('collection_first', 'signup', 'login_gate', 'scan_open', 'search_hit', 'search_empty')
  group by anon, name
),
base as (
  select p.*,
    case
      when p.ja_logada then '7. Já chegou logado'
      when public._pago(p.p0) then '1. Anúncio pago'
      else case public._canal(p.p0->>'r', p.p0->>'u')
        when 'busca' then '2. Google e outros buscadores'
        when 'direto' then '3. Direto'
        when 'social' then '4. Rede social (sem anúncio)'
        when 'ia' then '5. ChatGPT e outras IAs'
        else '6. Outros sites e links' end
    end as grupo,
    exists (select 1 from acoes a where a.anon = p.anon and a.name in ('search_hit', 'search_empty')) as buscou,
    exists (select 1 from acoes a where a.anon = p.anon and a.name = 'scan_open') as scanner,
    exists (select 1 from acoes a where a.anon = p.anon and a.name = 'login_gate') as portao,
    exists (select 1 from acoes a where a.anon = p.anon and a.name = 'signup') as conta,
    c.quando as marcou_em, c.onde as marcou_onde, c.com_conta as marcou_logada,
    exists (select 1 from paginas q where q.anon = p.anon
            and (q.ts at time zone 'America/Sao_Paulo')::date > (c.quando at time zone 'America/Sao_Paulo')::date) as voltou
  from pessoas p
  left join acoes c on c.anon = p.anon and c.name = 'collection_first'
),
funil as (
  select coalesce(grupo, '8. TODOS') as linha,
    count(*) as pessoas,
    count(*) filter (where n_paginas >= 2) as abriu_2_paginas,
    count(*) filter (where viu_cartas) as viu_cartas,
    count(*) filter (where buscou) as buscou,
    count(*) filter (where scanner) as abriu_scanner,
    count(*) filter (where portao) as bateu_no_login,
    count(*) filter (where marcou_em is not null) as marcou_1a_carta,
    count(*) filter (where conta) as criou_conta,
    count(*) filter (where marcou_em is not null and voltou) as marcou_e_voltou_outro_dia
  from base group by rollup (grupo)
)
select 'A. Por onde chegou' as bloco, linha, pessoas, abriu_2_paginas, viu_cartas, buscou, abriu_scanner,
  bateu_no_login, marcou_1a_carta, criou_conta, marcou_e_voltou_outro_dia
from funil
union all
select 'B. Em que tela marcou a 1ª carta', coalesce(marcou_onde, '?'), count(*), null, null, null, null, null, null, null,
  count(*) filter (where voltou)
from base where marcou_em is not null group by 2
union all
select 'C. Marcou com ou sem conta', case when marcou_logada then 'Já estava logada' when conta then 'Sem conta, criou no período' else 'Sem conta, nunca criou' end,
  count(*), null, null, null, null, null, null, null, count(*) filter (where voltou)
from base where marcou_em is not null group by 2
order by 1, 2;

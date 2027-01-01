-- ============================================================================
-- 20261227a — /admin › Engajamento › Scanner (admin_scanner)
--
-- POR QUE: o scanner passou a reconhecer a carta pela imagem em 23/12/2026, e
-- o painel seguia medindo o leitor de código que saiu. Também não dizia onde a
-- pessoa parou nem em que aparelho, e misturava os testes do dono com o uso de
-- visitante: de 23 a 27/12 eram 47 aberturas, 40 delas da conta de admin.
--
-- O QUE ENTRA: admin_scanner(days), só leitura, pelos eventos `scan_open` (a
-- abertura) e `scan_done` (o resumo de um uso, src/scan.js):
--   - aberturas, pessoas, e quantas aberturas da equipe ficaram de fora
--     (navegador em que uma conta de admin já entrou);
--   - por USO: a câmera abriu, leu ao menos uma carta, pôs na coleção;
--   - motivos: onde parou quem não leu carta nenhuma;
--   - soma: como as leituras terminaram, e quanto a pessoa esperou;
--   - por aparelho, por jogo escolhido no scanner e por dia.
--
-- UM USO PODE TER MAIS DE UMA LINHA: desde 27/12 o resumo sai também quando a
-- pessoa sai da página (só saía no X, e em dezembro 65 aberturas de visitantes
-- mandaram 17 resumos). A parte seguinte do mesmo uso leva `cont`, e aqui elas
-- se juntam. Quem conta LINHAS de scan_done passa a contar um pouco mais: a
-- admin_funnel (o /admin não mostra mais esses números) e o `scans` do retrato
-- diário (nenhuma tela mostra). As somas continuam certas nas duas.
--
-- SÓ O SCANNER NOVO: nada de antes de 23/12/2026, nem o uso de uma página velha
-- que ficou no aparelho (resumo sem `img`). O aparelho, o jogo escolhido, a
-- espera e o ponto exato em que parou nasceram em 27/12. Até ali, o aparelho sai
-- da última página que o mesmo navegador abriu (diz que é celular, não qual).
--
-- Não muda tabela, índice nem função que já existe. Sem ordem com o JS: sem ela,
-- a tela pede a migração e o resto do /admin segue igual. Pode aplicar duas vezes.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
--
-- Conferir de fora (a API leva um ou dois minutos pra enxergar função nova):
--   curl -s -X POST "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/admin_scanner" \
--     -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL" \
--     -H "Content-Type: application/json" -d '{"days":30}'
--     -> 42501 permission denied (existe, e visitante não chama)
--
-- Desfazer: drop function if exists public.admin_scanner(int);
-- ============================================================================

create or replace function public.admin_scanner(days int default 30)
returns jsonb language plpgsql stable security definer
set search_path = public set statement_timeout = '30s' as $$
declare
  d    int := greatest(1, least(coalesce(days, 30), 365));
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  dia1 date := greatest(hoje - (d - 1), date '2026-12-23');
  ini  timestamptz := dia1::timestamp at time zone 'America/Sao_Paulo';
  res  jsonb;
begin
  if not _is_admin() then return null; end if;

  with
  ev as materialized (
    select name, coalesce(anon, '?') as quem, ts, coalesce(nullif(game, ''), 'hub') as pagina,
           coalesce(props, '{}'::jsonb) as p
      from events
     where not bot and ts >= ini and name in ('scan_open', 'scan_done')
  ),
  todos as materialized (
    select q.quem, q.ap, exists (
             select 1 from events e join profiles a on a.user_id = e.uid and a.is_admin
              where e.anon = q.quem) as equipe
      from (select quem, max(p->>'ap') as ap from ev group by quem) q
  ),
  -- Quem conta, e em que aparelho. "cel" = celular, sem saber qual.
  gente as materialized (
    select t.quem, coalesce(t.ap, v.ap, '?') as ap
      from todos t
      left join lateral (
        select case when e.props->>'pl' in ('android', 'ios') then (e.props->>'pl') || ':app'
                    when e.props->>'d' = 'd' then 'pc'
                    when e.props->>'d' = 'm' then concat_ws(':', 'cel', nullif(e.props->>'iab', '')) end as ap
          from events e
         where t.ap is null and e.anon = t.quem and e.name = 'pageview' and not e.bot
         order by e.ts desc limit 1
      ) v on true
     where not t.equipe
  ),
  aberturas as materialized (
    select e.quem, g.ap, (e.ts at time zone 'America/Sao_Paulo')::date as dia
      from ev e join gente g using (quem) where e.name = 'scan_open'
  ),
  -- Parte com `cont` continua o uso da parte anterior do mesmo navegador.
  partes as materialized (
    select e.quem, e.ts, e.pagina, e.p, g.ap,
           sum(case when e.p->'cont' is null then 1 else 0 end) over (partition by e.quem order by e.ts) as uso
      from ev e join gente g using (quem)
     where e.name = 'scan_done' and e.p->'img' is not null
  ),
  usos as materialized (
    select quem, uso, max(ap) as ap, (min(ts) at time zone 'America/Sao_Paulo')::date as dia,
           coalesce(bool_or(p->>'cam' = 'ok'), false) as abriu,
           coalesce((array_agg(p->>'cam' order by ts desc))[1], '') as cam,
           (array_agg(p->>'lt' order by ts desc))[1] as lt,
           -- "" = não escolheu; "*" = todos; "?" = resumo de antes de 27/12
           (array_agg(coalesce(p->>'j', nullif(pagina, 'hub'), '?') order by ts desc))[1] as jogo,
           sum(_int(p->>'n')) as n, sum(_int(p->>'achou')) as achou, sum(_int(p->>'duv')) as duv,
           sum(_int(p->>'troca')) as troca, sum(_int(p->>'add')) as postas, sum(_int(p->>'ms')) as ms,
           max(nullif(_int(p->>'t1'), 0)) as t1,
           sum(_int(p->>'leMs')) as espera, sum(case when p->'leMs' is null then 0 else _int(p->>'n') end) as medidas
      from partes group by quem, uso
  )
  select jsonb_build_object(
    'days', d, 'desde', dia1,
    'aberturas', (select count(*)::int from aberturas),
    'pessoas', (select count(distinct quem)::int from aberturas),
    'equipe', (select count(*)::int from ev e join todos t using (quem) where t.equipe and e.name = 'scan_open'),
    'usos', (select jsonb_build_object(
        'total', count(*), 'abriu', count(*) filter (where abriu), 'leu', count(*) filter (where n > 0),
        'pos', count(*) filter (where postas > 0),
        -- medianas: de abrir até a 1ª carta na coleção, e quanto ficou quem saiu sem ler nada
        't1_ms', round(percentile_cont(0.5) within group (order by t1)),
        'desistiu_ms', round(percentile_cont(0.5) within group (order by ms) filter (where n = 0)))
      from usos),
    'motivos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc, x.motivo), '[]'::jsonb) from (
      select case when cam like 'negada%' then 'negada'
                  when not abriu and cam <> '' then 'sem_camera'
                  when not abriu then 'sem_resposta'
                  when lt = 'jogo' then 'sem_jogo'
                  when lt = 'abrindo' then 'abrindo'
                  when lt is null then 'aberta'
                  else 'pronto' end as motivo, count(*)::int as n
        from usos where n = 0 group by 1) x),
    'soma', (select jsonb_object_agg(x.k, x.v) from (
      select k, sum(_int(p->>k)) as v
        from unnest(array['n', 'achou', 'duv', 'troca', 'add', 'auto', 'dig', 'nome', 'luz', 'luzOk',
          'img', 'imgMs', 'denovo', 'denovoOk', 'numero', 'numeroOk']) k left join partes on true group by k) x)
      || (select jsonb_build_object('leMs', coalesce(sum(espera), 0), 'leN', coalesce(sum(medidas), 0)) from usos)
      -- quantas leituras saíram pela imagem; antes de 27/12, todas as do uso em que o motor olhou
      || (select jsonb_build_object('nImg', coalesce(sum(case when p->'nImg' is not null then _int(p->>'nImg')
            when _int(p->>'img') > 0 then _int(p->>'n') else 0 end), 0)) from partes),
    'aparelhos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.aberturas desc, x.usos desc, x.ap), '[]'::jsonb) from (
      select ap, sum(ab)::int as aberturas, sum(us)::int as usos, sum(abriu)::int as abriu, sum(leu)::int as leu,
             sum(n) as n, sum(achou) as achou, sum(duv) as duv, sum(postas) as postas, sum(espera) as espera, sum(medidas) as medidas
        from (select ap, 1 as ab, 0 as us, 0 as abriu, 0 as leu, 0 as n, 0 as achou, 0 as duv, 0 as postas, 0 as espera, 0 as medidas
                from aberturas
              union all
              select ap, 0, 1, abriu::int, (n > 0)::int, n, achou, duv, postas, espera, medidas from usos) y
       group by ap) x),
    'jogos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc, x.usos desc, x.jogo), '[]'::jsonb) from (
      select jogo, count(*)::int as usos, count(*) filter (where n > 0)::int as leu, sum(n) as n,
             sum(achou) as achou, sum(duv) as duv, sum(troca) as troca, sum(postas) as postas
        from usos group by jogo) x),
    'dias', (select jsonb_agg(jsonb_build_object('day', to_char(g.dia, 'YYYY-MM-DD'), 'aberturas', coalesce(a.n, 0),
                                                 'leu', coalesce(u.leu, 0), 'n', coalesce(u.n, 0)) order by g.dia)
      from (select x::date as dia from generate_series(dia1::timestamp, hoje::timestamp, interval '1 day') x) g
      left join (select dia, count(*)::int as n from aberturas group by dia) a using (dia)
      left join (select dia, count(*) filter (where n > 0)::int as leu, sum(n) as n from usos group by dia) u using (dia))
  ) into res;
  return res;
end $$;

revoke all on function public.admin_scanner(int) from public, anon;
grant execute on function public.admin_scanner(int) to authenticated;

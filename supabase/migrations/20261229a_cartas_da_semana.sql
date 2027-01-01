-- ============================================================================
-- 20261229a — "Hoje no Sleevu" (/home): as cartas mais vistas da SEMANA
--
-- POR QUE: a página de entrada de quem tem conta mostra as cartas mais vistas
-- dos últimos dias. O que é público hoje é a `card_views`, o contador que só
-- cresce desde o começo: as mesmas cartas ficam no topo para sempre. As visitas
-- por dia já existem na `card_views_daily` (20260923a), mas ela é fechada, só as
-- telas do /admin leem.
--
-- O QUE MUDA: uma função nova, `cartas_da_semana(p_dias, p_limite)`, que devolve
-- jogo, id da carta e a soma das visitas dos últimos dias. É a mesma informação
-- que a `card_views` já entrega a qualquer visitante (carta e contagem), só que
-- de uma janela. A tabela segue fechada, e nada diz quem viu, nem em que dia.
--
-- Limites no banco, e não no navegador: de 1 a 30 dias, até 200 cartas, e carta
-- com uma visita só não entra. O índice por dia já existe.
--
-- Sem ordem com o JS: sem a função, a página usa a `card_views` de sempre.
-- Pode aplicar duas vezes.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
--
-- Conferir depois de aplicar:
--   select * from public.cartas_da_semana(7, 10);
--
-- Desfazer: drop function if exists public.cartas_da_semana(int, int);
-- ============================================================================

create or replace function public.cartas_da_semana(p_dias int default 7, p_limite int default 60)
returns table (game text, card_id text, views int)
language sql stable security definer
set search_path = public set statement_timeout = '5s' as $$
  select d.game, d.card_id, sum(d.views)::int as views
  from card_views_daily d
  where d.day > (now() at time zone 'America/Sao_Paulo')::date
                - greatest(1, least(coalesce(p_dias, 7), 30))
  group by d.game, d.card_id
  having sum(d.views) >= 2
  -- empate sai sempre na mesma ordem: a lista não pode trocar a cada visita
  order by sum(d.views) desc, d.game, d.card_id
  limit greatest(1, least(coalesce(p_limite, 60), 200))
$$;

revoke all on function public.cartas_da_semana(int, int) from public;
grant execute on function public.cartas_da_semana(int, int) to anon, authenticated;

-- A API do Supabase guarda a lista de funções: sem isto a nova responde 404 por
-- alguns minutos.
notify pgrst, 'reload schema';

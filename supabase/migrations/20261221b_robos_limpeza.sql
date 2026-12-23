-- ============================================================================
-- 20261221b — Limpeza das páginas antigas de robô, passo 1 de 2: PREPARA
--
-- ESTE ARQUIVO NÃO APAGA EVENTO NENHUM. Ele tira um índice repetido, deixa o
-- resumo dos robôs à prova da limpeza, cria a rotina que apaga (sem ligar) e
-- mostra no fim o que sairia. Quem apaga é o passo 2, a 20261221c.
--
-- POR QUE: em 21/12/2026 o banco tinha 385 MB, e o plano gratuito do Supabase
-- dá 500 MB (passando disso, a API pode recusar as requisições: login e
-- sincronização juntos). A `events` com os índices é 300 MB desses, e 93% das
-- páginas abertas nela são de robô: ~140 mil em 30 dias, contra ~10 mil de
-- gente. A limpeza que existe (`events_purge`) só apaga com 13 meses.
--
-- O dia de robô já está guardado na `robos_dia` (20261218a), com a quebra por
-- tipo, país, página e jogo, e é de lá que o painel lê. A página bruta só
-- serve pra investigar um pico recente ou marcar robô retroativamente: 30
-- dias bastam. As de GENTE continuam 13 meses, sem mudança.
--
-- O QUE MUDA:
--   1. Sai o índice `events_anon_ts_idx` (49 MB). Ele não está em migração
--      nenhuma e cobre (anon, ts), o mesmo do `events_anon_idx` (20260923a):
--      a única diferença são as linhas sem `anon`, que ninguém procura por ele.
--   2. `robos_dia` ganha `limpo_em` (quando o bruto do dia saiu) e `apagadas`.
--   3. `robos_rollup` e `events_rollup`: dia limpo não perde a conta de robô.
--      SEM ISTO, refazer o resumo de um dia limpo (é o que toda correção
--      retroativa faz) contaria zero robô e gravaria zero por cima.
--   4. `robos_limpa(dias, max_dias)`: apaga por dia fechado, do mais antigo
--      pro mais novo. Trancada, e ninguém a chama ainda.
--
-- O QUE A LIMPEZA POUPA, sempre:
--   - página de gente, e qualquer evento que não seja página aberta;
--   - página de robô com conta (`uid`): entra nos logados do painel;
--   - página de robô cujo navegador tem um `jserror` sem marca de robô: a
--     `admin_erros` descobre que o erro é de robô por essa página, e sem ela
--     o erro passaria a contar como de gente;
--   - o dia cuja conta guardada não bate com o bruto: refaz o resumo e, se
--     ainda assim não bater, pula o dia com um aviso.
--
-- LIMITE QUE FICA: marcar robô retroativamente (como a 20261216a) em dia já
-- limpo tira a página da conta de gente, mas não soma na de robô.
--
-- ORDEM: depois da 20261218a (aplicada em 2026-12-18). NÃO reaplicar a
-- 20261218a depois do passo 2: ela traz de volta as rotinas sem a proteção.
-- Pode aplicar este arquivo duas vezes.
--
-- REGRA de sempre: nenhum cifrão dentro de corpo de função (o SQL Editor do
-- Supabase se perde, 24/09/2026).
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostrado no fim é a PRÉVIA: quantos dias e páginas sairiam.
--
-- Desfazer (só enquanto o passo 2 não rodou):
--   create index events_anon_ts_idx on public.events (anon, ts);
--   drop function if exists public.robos_limpa(int, int);
--   e os blocos 3 da 20261218a, que recriam as duas rotinas.
-- ============================================================================

-- ── 1) O índice repetido ────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_index i
                 where i.indexrelid = to_regclass('public.events_anon_idx') and i.indisvalid) then
    raise exception 'events_anon_idx não existe ou está inválido: o events_anon_ts_idx fica';
  end if;
  drop index if exists public.events_anon_ts_idx;
end $$;

-- ── 2) O dia limpo fica marcado ─────────────────────────────────────────────
alter table public.robos_dia add column if not exists limpo_em timestamptz;
alter table public.robos_dia add column if not exists apagadas int not null default 0;

-- ── 3) Refazer o resumo de um dia limpo não zera os robôs ───────────────────
-- A da 20261218a, com o dia limpo tratado antes: nele só a conta de gente
-- ainda sai do bruto.
create or replace function public.robos_rollup(p_dia date)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Hoje ainda não fechou. E antes do 1º evento não há o que contar: depois
  -- da limpeza dos 13 meses, refazer zeraria o dia que só existe aqui.
  if p_dia >= (now() at time zone 'America/Sao_Paulo')::date
     or p_dia < coalesce((select (min(ts) at time zone 'America/Sao_Paulo')::date from events), p_dia + 1) then
    return;
  end if;
  if exists (select 1 from robos_dia r where r.day = p_dia and r.limpo_em is not null) then
    update robos_dia r set updated_at = now(), gente = (
      select count(*) from events e
      where e.name = 'pageview' and not e.bot
        and e.ts >= p_dia::timestamp at time zone 'America/Sao_Paulo'
        and e.ts < (p_dia + 1)::timestamp at time zone 'America/Sao_Paulo')
    where r.day = p_dia;
    return;
  end if;
  insert into robos_dia (day, pageviews, navegadores, gente, sem_motivo, dados, updated_at)
  select p_dia, x.pageviews, x.navegadores, x.gente, x.sem_motivo, x.dados, now()
  from _robos_do_dia(p_dia) x
  on conflict (day) do update set
    pageviews = excluded.pageviews, navegadores = excluded.navegadores, gente = excluded.gente,
    sem_motivo = excluded.sem_motivo, dados = excluded.dados, updated_at = excluded.updated_at;
end $$;
revoke all on function public.robos_rollup(date) from public, anon, authenticated;

-- A da 20261218a. Em dia limpo, a coluna `bots` das páginas fica como estava
-- (o bruto dela já saiu) e o resto é refeito igual a qualquer outro dia.
create or replace function public.events_rollup(p_day date)
returns void language plpgsql security definer set search_path = public as $$
declare
  ini   timestamptz := p_day::timestamp at time zone 'America/Sao_Paulo';
  fim   timestamptz := (p_day + 1)::timestamp at time zone 'America/Sao_Paulo';
  limpo boolean := exists (select 1 from robos_dia r where r.day = p_day and r.limpo_em is not null);
begin
  if limpo then
    update events_daily set n = 0, pessoas = 0, usuarios = 0,
           bots = case when name = 'pageview' then bots else 0 end
    where day = p_day;
  else
    delete from events_daily where day = p_day;
  end if;
  insert into events_daily (day, name, game, path, n, pessoas, usuarios, bots)
  select p_day, name, coalesce(game, ''), case when name = 'pageview' then coalesce(path, '') else '' end,
         count(*) filter (where not bot), count(distinct anon) filter (where not bot),
         count(distinct uid) filter (where not bot), count(*) filter (where bot)
  from events where ts >= ini and ts < fim
  group by 1, 2, 3, 4
  on conflict (day, name, game, path) do update set
    n = excluded.n, pessoas = excluded.pessoas, usuarios = excluded.usuarios,
    bots = case when excluded.name = 'pageview' then events_daily.bots else excluded.bots end;
  if limpo then
    delete from events_daily where day = p_day and n = 0 and bots = 0;
  end if;
  -- O resumo de robô não derruba o de eventos: o dia que faltar em
  -- `robos_dia` é lido ao vivo pela `_robos_dias`.
  begin
    perform robos_rollup(p_day);
  exception when others then
    raise warning 'robos_rollup(%): %', p_day, sqlerrm;
  end;
end $$;
revoke all on function public.events_rollup(date) from public, anon, authenticated;

-- ── 4) A rotina que apaga (criada aqui, ligada só no passo 2) ───────────────
-- `p_dias` = quantos dias de bruto ficam, nunca menos de 30. `p_max_dias` =
-- quantos dias ela limpa por chamada: o atraso sai em pedaços, sem segurar a
-- tabela. Devolve uma linha por dia limpo; vazio = nada mais a limpar.
create or replace function public.robos_limpa(p_dias int default 30, p_max_dias int default 20)
returns table (dia date, paginas_apagadas int)
language plpgsql security definer set search_path = public as $$
declare
  corte  date := (now() at time zone 'America/Sao_Paulo')::date - greatest(30, coalesce(p_dias, 30));
  v_dia  date;
  v_ini  timestamptz;
  v_fim  timestamptz;
  v_cru  int;
  v_n    int;
  v_feitos int := 0;
begin
  for v_dia in
    select g.i::date
    from generate_series(
      (select (min(e.ts) at time zone 'America/Sao_Paulo')::date from events e)::timestamp,
      (corte - 1)::timestamp, interval '1 day') g(i)
    where not exists (select 1 from robos_dia r where r.day = g.i::date and r.limpo_em is not null)
    order by 1
  loop
    -- Conta só o dia limpo: dia pulado não gasta a vez dos outros.
    exit when v_feitos >= greatest(1, coalesce(p_max_dias, 20));
    v_ini := v_dia::timestamp at time zone 'America/Sao_Paulo';
    v_fim := (v_dia + 1)::timestamp at time zone 'America/Sao_Paulo';
    select count(*) into v_cru from events e
    where e.name = 'pageview' and e.bot and e.ts >= v_ini and e.ts < v_fim;

    -- Só apaga o que os dois resumos já contaram. Se algum não bate, refaz.
    if v_cru is distinct from (select r.pageviews from robos_dia r where r.day = v_dia)
       or v_cru is distinct from (select sum(d.bots)::int from events_daily d where d.day = v_dia and d.name = 'pageview') then
      perform events_rollup(v_dia);
      if v_cru is distinct from (select r.pageviews from robos_dia r where r.day = v_dia)
         or v_cru is distinct from coalesce((select sum(d.bots)::int from events_daily d where d.day = v_dia and d.name = 'pageview'), 0) then
        raise warning 'robos_limpa: % pulado, o resumo não bate com o bruto', v_dia;
        continue;
      end if;
    end if;

    delete from events e
    where e.name = 'pageview' and e.bot and e.uid is null and e.ts >= v_ini and e.ts < v_fim
      and not exists (select 1 from events j where j.anon = e.anon and j.name = 'jserror' and not j.bot);
    get diagnostics v_n = row_count;

    update robos_dia r set limpo_em = now(), apagadas = r.apagadas + v_n where r.day = v_dia;
    v_feitos := v_feitos + 1;
    dia := v_dia;
    paginas_apagadas := v_n;
    return next;
  end loop;
end $$;
revoke all on function public.robos_limpa(int, int) from public, anon, authenticated;

-- ── A PRÉVIA (nada foi apagado): o que o passo 2 tiraria ────────────────────
-- `paginas_de_robo` é o teto: as poupadas do cabeçalho saem da conta.
select count(*) as dias, min(r.day) as do_dia, max(r.day) as ate_o_dia,
       sum(r.pageviews) as paginas_de_robo,
       pg_size_pretty(pg_total_relation_size('public.events')) as events_agora,
       pg_size_pretty(pg_database_size(current_database())) as banco_agora
from public.robos_dia r
where r.limpo_em is null
  and r.day < (now() at time zone 'America/Sao_Paulo')::date - 30;

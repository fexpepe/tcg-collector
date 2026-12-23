-- ============================================================================
-- 20261223d — Conector de IA (MCP): a chave que só mexe nas Pastas
-- ============================================================================
--
-- A pessoa liga a IA dela (Claude, ChatGPT, Grok…) à conta e pede "separa as
-- minhas cartas do Base Set numa pasta". Quem fala com a IA é a borda
-- (functions/mcp.js); aqui mora o que ela PODE fazer. Ver docs/CONECTOR-IA.md.
--
-- POR QUE UMA CHAVE PRÓPRIA, e não o login do Supabase: o servidor OAuth dele
-- entrega à IA um token da CONTA, e o escopo não limita o banco. Com ele dava
-- pra apagar a conta e, na de quem administra, abrir o /admin e o blog. A chave
-- daqui não é um token do Supabase: só vale nas funções ia_* desta migração, e
-- nenhuma delas toca em outra coisa. A trava está no BANCO: mesmo que alguém
-- pegue a chave e chame a API direto, o máximo que faz é o que está aqui.
--
-- O QUE A CHAVE PODE:
--   * ler a coleção (cartas, versões, condição e quantidade) e as Pastas;
--   * criar, renomear, recolorir, encher, esvaziar e apagar Pastas;
--   * desfazer o que ela mesma mudou.
-- NÃO PODE: mudar quantidade, desejos, vendas, preços, decks, binders,
-- showcases, perfil, links, e-mail, nem ver nada de outra conta.
--
-- PEÇAS:
--   ia_conexoes  uma linha por IA ligada (com o código de autorização, 5 min)
--   ia_chaves    as chaves dela, só o SHA-256: acesso (1 h) e renovação (60 dias)
--   ia_mudancas  o "desfazer": como a pasta era antes. 20 últimas, 30 dias
--   _ia_faxina   toda madrugada, apaga o que passou do prazo (é o que a política
--                de privacidade promete)
--   Com conta:   ia_autoriza, ia_painel, ia_revoga, ia_desfaz
--   Com a chave: ia_troca, ia_renova, ia_encerra, ia_confere, ia_colecao,
--                ia_pastas, ia_grava_pastas, ia_mudancas_da_chave,
--                ia_desfaz_da_chave
--
-- As pastas são o `lists` do collections.data (src/shared.js, createListStore).
-- Ele vai repetido na linha de cada jogo, e quem lê junta por pasta, a mais
-- nova vence, com lápide pra apagada (mergeLists). A _ia_pastas faz a MESMA
-- conta; a gravação mexe só nas pastas tocadas, na linha mais recente, e
-- avança o updated_at: é o que faz cada aparelho baixar a novidade.
--
-- ADITIVA. Antes ou depois do deploy: sem ela o conector responde "ainda não
-- está disponível". Pode aplicar duas vezes. Nenhuma função existente muda.
-- REGRA de sempre: nenhum cifrão dentro de corpo de função.
--
-- Aplicar no SQL Editor do Supabase, colando o arquivo INTEIRO:
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostra uma linha por peça, com "ok" em todas.
--
-- Conferir de fora (as duas coisas juntas provam que está no ar e fechada):
--   curl -s -X POST "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/ia_confere" \
--     -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL" \
--     -H "Content-Type: application/json" -d '{"p_chave":"x"}'
--     -> {"erro": "chave"}
--   curl -s "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/ia_chaves?select=hash" \
--     -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL"
--     -> 42501 permission denied
--
-- Desfazer (desliga todas as IAs; as pastas ficam como estão):
--   select cron.unschedule('sleevu-ia-faxina');
--   drop function if exists public.ia_autoriza(text, text, text, text, text),
--     public.ia_painel(), public.ia_revoga(uuid), public.ia_desfaz(bigint),
--     public.ia_troca(text, text, text, text), public.ia_renova(text, text),
--     public.ia_encerra(text), public.ia_confere(text),
--     public.ia_colecao(text, text[]), public.ia_pastas(text),
--     public.ia_grava_pastas(text, jsonb, jsonb),
--     public.ia_mudancas_da_chave(text), public.ia_desfaz_da_chave(text, bigint),
--     public._ia_aplica(uuid, uuid, text, jsonb, jsonb),
--     public._ia_volta(uuid, uuid, bigint), public._ia_repoe(uuid, jsonb),
--     public._ia_lista_mudancas(uuid, uuid), public._ia_entradas(jsonb),
--     public._ia_pastas(uuid), public._ia_num(jsonb), public._ia_quem(text),
--     public._ia_ritmo(uuid, text, int), public._ia_par(uuid),
--     public._ia_hash(text), public._ia_faxina();
--   drop table if exists public.ia_mudancas, public.ia_chaves, public.ia_conexoes;
-- ============================================================================

-- ── 1) Tabelas (trancadas: RLS ligada, nenhuma policy, nenhum grant) ─────────
create table if not exists public.ia_conexoes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  cliente       text not null check (length(cliente) between 1 and 4000), -- client_id do OAuth
  nome          text not null check (length(nome) between 1 and 80),      -- como a IA se apresentou
  destino       text not null check (length(destino) between 1 and 200),  -- pra onde a chave foi (o que a tela mostrou)
  criada_em     timestamptz not null default now(),
  usada_em      timestamptz,
  -- Enquanto o código não é trocado pela chave. Depois da troca ficam nulos.
  codigo_hash   text unique,
  codigo_expira timestamptz,
  desafio       text,
  volta         text
);
create index if not exists ia_conexoes_dono_idx on public.ia_conexoes (user_id);

create table if not exists public.ia_chaves (
  hash       text primary key,
  conexao_id uuid not null references public.ia_conexoes (id) on delete cascade,
  tipo       text not null check (tipo in ('acesso', 'renova')),
  expira     timestamptz not null,
  trocada_em timestamptz
);
create index if not exists ia_chaves_conexao_idx on public.ia_chaves (conexao_id);

create table if not exists public.ia_mudancas (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  conexao_id  uuid references public.ia_conexoes (id) on delete set null,
  nome        text not null,       -- qual IA, mesmo depois de desligada
  quando      timestamptz not null default now(),
  resumo      jsonb not null,      -- [{ acao, pasta, antes, depois }] pra tela
  antes       jsonb not null,      -- { "<id da pasta>": a pasta inteira, ou null }
  depois      jsonb not null,      -- { "<id da pasta>": carimbo gravado }
  desfeita_em timestamptz
);
create index if not exists ia_mudancas_dono_idx on public.ia_mudancas (user_id, id desc);

alter table public.ia_conexoes enable row level security;
alter table public.ia_chaves   enable row level security;
alter table public.ia_mudancas enable row level security;
revoke all on public.ia_conexoes, public.ia_chaves, public.ia_mudancas from public, anon, authenticated;

-- ── 2) Peças internas (sem execute pra ninguém de fora) ──────────────────────
create or replace function public._ia_hash(p text)
returns text language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex')
$$;

create or replace function public._ia_num(p jsonb)
returns numeric language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric else 0 end
$$;

-- Um par novo de chaves. 244 bits de acaso em cada; o banco guarda só o resumo.
create or replace function public._ia_par(p_conexao uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a text := 'slv_a_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  r text := 'slv_r_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from ia_chaves where conexao_id = p_conexao and expira < now();
  insert into ia_chaves (hash, conexao_id, tipo, expira) values
    (_ia_hash(a), p_conexao, 'acesso', now() + interval '1 hour'),
    (_ia_hash(r), p_conexao, 'renova', now() + interval '60 days');
  return jsonb_build_object('acesso', a, 'renova', r, 'expira', 3600);
end $$;

-- De quem é a chave de acesso. Nada = chave errada, vencida ou desligada.
create or replace function public._ia_quem(p_chave text)
returns public.ia_conexoes language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes;
begin
  select x.* into c from ia_chaves k join ia_conexoes x on x.id = k.conexao_id
   where k.hash = _ia_hash(p_chave) and k.tipo = 'acesso' and k.expira > now();
  if c.id is not null and (c.usada_em is null or c.usada_em < now() - interval '5 minutes') then
    update ia_conexoes set usada_em = now() where id = c.id;
  end if;
  return c;
end $$;

-- Pedidos por minuto de cada IA ligada. Por conexão, e não por IP: os pedidos
-- saem todos da borda. Reaproveita a rate_limits, que já se limpa sozinha.
create or replace function public._ia_ritmo(p_conexao uuid, p_que text, p_max int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  insert into rate_limits (bucket, minute)
    values ('ia-' || p_que || ':' || p_conexao::text, date_trunc('minute', now()))
    on conflict (bucket, minute) do update set hits = rate_limits.hits + 1
    returning hits into n;
  return n <= p_max;
end $$;

-- As pastas da conta, juntadas das linhas de todos os jogos com a régua do
-- mergeLists (src/shared.js): por pasta, a mais nova vence, e a lápide mais
-- nova que a pasta a esconde.
create or replace function public._ia_pastas(p_uid uuid)
returns table (id text, pasta jsonb, carimbo numeric)
language sql stable security definer set search_path = public as $$
  with todas as (
    select l as pasta, _ia_num(l->'updatedAt') as carimbo
      from collections c
     cross join lateral jsonb_array_elements(
       case when jsonb_typeof(c.data #> '{lists,lists}') = 'array' then c.data #> '{lists,lists}' else '[]'::jsonb end) l
     where c.user_id = p_uid and jsonb_typeof(l) = 'object' and coalesce(l->>'id', '') <> ''
  ), novas as (
    select distinct on (t.pasta->>'id') t.pasta->>'id' as id, t.pasta, t.carimbo
      from todas t order by t.pasta->>'id', t.carimbo desc
  ), mortas as (
    select d.key as id, max(_ia_num(d.value)) as carimbo
      from collections c
     cross join lateral jsonb_each(
       case when jsonb_typeof(c.data #> '{lists,deleted}') = 'object' then c.data #> '{lists,deleted}' else '{}'::jsonb end) d
     where c.user_id = p_uid group by d.key
  )
  select n.id, n.pasta, n.carimbo from novas n left join mortas m on m.id = n.id
   where coalesce(m.carimbo, 0) < n.carimbo
$$;

-- Entradas de uma pasta no formato da tela, montadas campo a campo: o que não
-- é esperado não entra. Nulo = alguma está fora do formato (recusa o pedido).
create or replace function public._ia_entradas(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  ruins int;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 5000 then return null; end if;
  select count(*) into ruins from jsonb_array_elements(p) e
   where jsonb_typeof(e) <> 'object'
      or coalesce(length(e->>'id'), 0) not between 1 and 120
      or coalesce(jsonb_typeof(e->'v'), 'null') not in ('null', 'string') or coalesce(length(e->>'v'), 0) > 80
      or coalesce(jsonb_typeof(e->'q'), 'null') not in ('null', 'number') or _ia_num(e->'q') not between 0 and 9999
      or coalesce(e->>'c', 'NM') not in ('M', 'NM', 'SP', 'MP', 'HP', 'D');
  if ruins > 0 then return null; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', e->>'id', 'v', e->'v', 'q', case when _ia_num(e->'q') < 1 then null else floor(_ia_num(e->'q')) end,
      'c', coalesce(e->>'c', 'NM'), 'at', _ia_num(e->'at')) order by n), '[]'::jsonb)
    from jsonb_array_elements(p) with ordinality as t(e, n));
end $$;

-- A gravação, numa transação só: ou entra tudo, ou nada.
--   p_base      { "<id>": carimbo que a borda leu (0 = pasta nova) }
--   p_mudancas  [{ id, acao: cria | muda | apaga, nome, cor, jogo, entradas }]
--               no "muda", campo que não vem fica como está
-- Alguém mexeu numa delas nesse meio-tempo: { erro: "mudou" }, e a borda lê de
-- novo e refaz. Sem isso a IA regravaria a pasta velha por cima da edição.
create or replace function public._ia_aplica(p_uid uuid, p_conexao uuid, p_nome text, p_base jsonb, p_mudancas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  linha   record;
  m       jsonb;
  atual   record;
  pasta   jsonb;
  entr    jsonb;
  listas  jsonb;
  mortas  jsonb;
  antes   jsonb := '{}'::jsonb;
  depois  jsonb := '{}'::jsonb;
  resumo  jsonb := '[]'::jsonb;
  agora   numeric := floor(extract(epoch from clock_timestamp()) * 1000);
  carimbo numeric;
  versao  timestamptz;
  quantas int;
  novo    bigint;
begin
  if jsonb_typeof(p_mudancas) is distinct from 'array' or jsonb_array_length(p_mudancas) not between 1 and 20 then
    return jsonb_build_object('erro', 'formato');
  end if;
  -- Uma gravação da IA por vez na conta, e trava as linhas contra o aparelho
  -- que esteja subindo agora.
  perform pg_advisory_xact_lock(hashtextextended('ia:' || p_uid::text, 0));
  perform 1 from collections where user_id = p_uid order by game for update;
  select c.game, c.data, c.updated_at into linha
    from collections c where c.user_id = p_uid order by c.updated_at desc nulls last, c.game limit 1;
  listas := case when jsonb_typeof(linha.data #> '{lists,lists}') = 'array' then linha.data #> '{lists,lists}' else '[]'::jsonb end;
  mortas := case when jsonb_typeof(linha.data #> '{lists,deleted}') = 'object' then linha.data #> '{lists,deleted}' else '{}'::jsonb end;
  select count(*) into quantas from _ia_pastas(p_uid);

  for m in select * from jsonb_array_elements(p_mudancas) loop
    if coalesce(length(m->>'id'), 0) not between 1 and 120 or antes ? (m->>'id')
       or (m->>'acao' = 'cria' and m->>'id' !~ '^ls_[a-z0-9_]{1,60}\Z') then
      return jsonb_build_object('erro', 'formato');
    end if;
    atual := null;
    select x.id, x.pasta, x.carimbo into atual from _ia_pastas(p_uid) x where x.id = m->>'id';
    if coalesce(atual.carimbo, 0) <> _ia_num(p_base->(m->>'id')) then return jsonb_build_object('erro', 'mudou'); end if;
    -- Sempre mais novo que tudo o que já houve com esta pasta, lápide inclusive
    -- (relógio de aparelho adiantado não pode vencer a mudança).
    select greatest(agora, coalesce(atual.carimbo, 0) + 1, coalesce(max(_ia_num(c.data #> array['lists', 'deleted', m->>'id'])), 0) + 1)
      into carimbo from collections c where c.user_id = p_uid;

    if m->>'acao' = 'apaga' then
      if atual.id is null then return jsonb_build_object('erro', 'mudou'); end if;
      pasta := null;
      quantas := quantas - 1;
      mortas := mortas || jsonb_build_object(m->>'id', carimbo);
    else
      if (m->>'acao' = 'cria') <> (atual.id is null) or m->>'acao' not in ('cria', 'muda') then
        return jsonb_build_object('erro', 'mudou');
      end if;
      entr := case when m ? 'entradas' then _ia_entradas(m->'entradas') end;
      if (m ? 'entradas' and entr is null)
         or (m ? 'nome' and coalesce(length(btrim(m->>'nome')), 0) not between 1 and 40)
         or (m ? 'cor' and coalesce(m->>'cor', '') !~ '^#[0-9a-fA-F]{6}\Z')
         or (atual.id is null and not (m ?& array['nome', 'cor', 'entradas'])) then
        return jsonb_build_object('erro', 'formato');
      end if;
      if atual.id is null then
        if coalesce(m->>'jogo', '') !~ '^[a-z0-9]{2,20}\Z' then return jsonb_build_object('erro', 'formato'); end if;
        quantas := quantas + 1;
        if quantas > 100 then return jsonb_build_object('erro', 'cheio'); end if;
        -- `linked` falso: pasta criada pela IA nunca põe carta na coleção.
        pasta := jsonb_build_object('id', m->>'id', 'game', m->>'jogo', 'set', null, 'linked', false, 'createdAt', carimbo);
      else
        pasta := atual.pasta;   -- jogo, set, vínculo e o que mais houver ficam
      end if;
      pasta := pasta || jsonb_build_object('updatedAt', carimbo)
        || case when m ? 'nome' then jsonb_build_object('name', btrim(m->>'nome')) else '{}'::jsonb end
        || case when m ? 'cor' then jsonb_build_object('color', m->>'cor') else '{}'::jsonb end
        || case when m ? 'entradas' then jsonb_build_object('entries', entr) else '{}'::jsonb end;
    end if;

    listas := (select coalesce(jsonb_agg(l order by n), '[]'::jsonb)
                 from jsonb_array_elements(listas) with ordinality as t(l, n) where l->>'id' is distinct from m->>'id');
    if pasta is not null then listas := jsonb_build_array(pasta) || listas; end if;
    antes  := antes  || jsonb_build_object(m->>'id', atual.pasta);
    depois := depois || jsonb_build_object(m->>'id', carimbo);
    resumo := resumo || jsonb_build_object(
      'acao', m->>'acao',
      'pasta', coalesce(pasta->>'name', atual.pasta->>'name'),
      'nomeAntes', atual.pasta->>'name',
      'antes', case when jsonb_typeof(atual.pasta->'entries') = 'array' then jsonb_array_length(atual.pasta->'entries') else 0 end,
      'depois', case when jsonb_typeof(pasta->'entries') = 'array' then jsonb_array_length(pasta->'entries') else 0 end);
  end loop;

  -- A versão da linha anda sempre pra frente, em milissegundos inteiros: é por
  -- ela que cada aparelho descobre que há novidade (marcasDaNuvem).
  versao := greatest(date_trunc('milliseconds', clock_timestamp()), date_trunc('milliseconds', linha.updated_at) + interval '1 millisecond');
  if linha.game is null then
    insert into collections (user_id, game, data, updated_at)
      values (p_uid, 'pokemon', jsonb_build_object('lists', jsonb_build_object('lists', listas, 'deleted', mortas)), versao);
  else
    update collections set updated_at = versao,
      data = coalesce(linha.data, '{}'::jsonb) || jsonb_build_object('lists',
        (case when jsonb_typeof(linha.data->'lists') = 'object' then linha.data->'lists' else '{}'::jsonb end)
        || jsonb_build_object('lists', listas, 'deleted', mortas))
     where user_id = p_uid and game = linha.game;
  end if;

  insert into ia_mudancas (user_id, conexao_id, nome, resumo, antes, depois)
    values (p_uid, p_conexao, p_nome, resumo, antes, depois) returning id into novo;
  delete from ia_mudancas where user_id = p_uid
    and (quando < now() - interval '30 days'
         or id not in (select x.id from ia_mudancas x where x.user_id = p_uid order by x.id desc limit 20));
  return jsonb_build_object('ok', true, 'mudanca', novo);
end $$;

-- Desfaz UMA mudança: cada pasta volta a ser como era. Só se ninguém mexeu nela
-- depois (senão apagaria a edição mais nova): "mudou".
create or replace function public._ia_volta(p_uid uuid, p_conexao uuid, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  h      ia_mudancas;
  k      text;
  era    jsonb;
  esta   record;
  mud    jsonb := '[]'::jsonb;
  r      jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('ia:' || p_uid::text, 0));
  select * into h from ia_mudancas where id = p_id and user_id = p_uid and quando > now() - interval '30 days'
     and (p_conexao is null or conexao_id = p_conexao);
  if h.id is null or h.desfeita_em is not null then return jsonb_build_object('erro', 'sumiu'); end if;
  for k, era in select * from jsonb_each(h.antes) loop
    esta := null;
    select x.id, x.pasta, x.carimbo into esta from _ia_pastas(p_uid) x where x.id = k;
    -- A pasta apagada pela IA não existe agora: confere a lápide dela.
    if esta.id is null then
      if jsonb_typeof(era) = 'null' or _ia_num(h.depois->k) <> (select coalesce(max(_ia_num(c.data #> array['lists', 'deleted', k])), 0)
           from collections c where c.user_id = p_uid) then
        return jsonb_build_object('erro', 'mudou');
      end if;
    elsif esta.carimbo <> _ia_num(h.depois->k) then
      return jsonb_build_object('erro', 'mudou');
    end if;
    mud := mud || jsonb_build_object('id', k, 'era', era);
  end loop;
  r := _ia_repoe(p_uid, mud);
  if r ? 'erro' then return r; end if;
  update ia_mudancas set desfeita_em = now() where id = h.id;
  return jsonb_build_object('ok', true);
end $$;

-- Põe de volta a pasta guardada, inteira e com carimbo novo. É separada da
-- _ia_aplica porque aqui a pasta é a ORIGINAL da pessoa (com vínculo, jogo
-- nulo, nome antigo): passar pela peneira do que a IA manda a mudaria.
create or replace function public._ia_repoe(p_uid uuid, p_pastas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  linha   record;
  m       jsonb;
  listas  jsonb;
  mortas  jsonb;
  carimbo numeric;
  versao  timestamptz;
begin
  perform 1 from collections where user_id = p_uid order by game for update;
  select c.game, c.data, c.updated_at into linha
    from collections c where c.user_id = p_uid order by c.updated_at desc nulls last, c.game limit 1;
  if linha.game is null then return jsonb_build_object('erro', 'sumiu'); end if;
  listas := case when jsonb_typeof(linha.data #> '{lists,lists}') = 'array' then linha.data #> '{lists,lists}' else '[]'::jsonb end;
  mortas := case when jsonb_typeof(linha.data #> '{lists,deleted}') = 'object' then linha.data #> '{lists,deleted}' else '{}'::jsonb end;
  for m in select * from jsonb_array_elements(p_pastas) loop
    select greatest(floor(extract(epoch from clock_timestamp()) * 1000),
                    coalesce((select x.carimbo from _ia_pastas(p_uid) x where x.id = m->>'id'), 0) + 1,
                    coalesce(max(_ia_num(c.data #> array['lists', 'deleted', m->>'id'])), 0) + 1)
      into carimbo from collections c where c.user_id = p_uid;
    listas := (select coalesce(jsonb_agg(l order by n), '[]'::jsonb)
                 from jsonb_array_elements(listas) with ordinality as t(l, n) where l->>'id' is distinct from m->>'id');
    if jsonb_typeof(m->'era') = 'object' then
      listas := jsonb_build_array((m->'era') || jsonb_build_object('updatedAt', carimbo)) || listas;
    else
      mortas := mortas || jsonb_build_object(m->>'id', carimbo);
    end if;
  end loop;
  versao := greatest(date_trunc('milliseconds', clock_timestamp()), date_trunc('milliseconds', linha.updated_at) + interval '1 millisecond');
  update collections set updated_at = versao,
    data = coalesce(linha.data, '{}'::jsonb) || jsonb_build_object('lists',
      (case when jsonb_typeof(linha.data->'lists') = 'object' then linha.data->'lists' else '{}'::jsonb end)
      || jsonb_build_object('lists', listas, 'deleted', mortas))
   where user_id = p_uid and game = linha.game;
  return jsonb_build_object('ok', true);
end $$;

-- As mudanças pra mostrar. p_conexao nulo = todas (a tela); senão, só as dela.
create or replace function public._ia_lista_mudancas(p_uid uuid, p_conexao uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'nome', h.nome, 'quando', h.quando,
           'resumo', h.resumo, 'desfeita', h.desfeita_em is not null) order by h.id desc), '[]'::jsonb)
    from ia_mudancas h where h.user_id = p_uid and (p_conexao is null or h.conexao_id = p_conexao)
     and h.quando > now() - interval '30 days'
$$;

-- O que passou do prazo sai do banco mesmo que a pessoa nunca mais volte.
create or replace function public._ia_faxina()
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from ia_mudancas where quando < now() - interval '30 days';
  delete from ia_chaves where expira < now();
  delete from ia_conexoes where codigo_hash is not null and codigo_expira < now();
  delete from ia_conexoes c where c.codigo_hash is null
     and not exists (select 1 from ia_chaves k where k.conexao_id = c.id);
end $$;

revoke all on function public._ia_hash(text), public._ia_num(jsonb), public._ia_par(uuid),
  public._ia_quem(text), public._ia_ritmo(uuid, text, int), public._ia_pastas(uuid),
  public._ia_entradas(jsonb), public._ia_aplica(uuid, uuid, text, jsonb, jsonb),
  public._ia_volta(uuid, uuid, bigint), public._ia_repoe(uuid, jsonb),
  public._ia_lista_mudancas(uuid, uuid), public._ia_faxina() from public, anon, authenticated;

-- ── 3) Com a conta aberta (a tela /connect-ai) ───────────────────────────────
-- "Permitir": devolve o código que a IA troca pela chave. Vale 5 minutos, uma
-- vez, e só pra quem tem o verificador do desafio (PKCE S256).
create or replace function public.ia_autoriza(p_cliente text, p_nome text, p_destino text, p_volta text, p_desafio text)
returns text language plpgsql security definer set search_path = public as $$
declare
  eu uuid := auth.uid();
  codigo text := 'slv_c_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if eu is null then raise exception 'sem conta' using errcode = '28000'; end if;
  if coalesce(p_desafio, '') !~ '^[A-Za-z0-9_-]{43}\Z' or coalesce(length(p_volta), 0) not between 1 and 1000 then
    raise exception 'pedido invalido' using errcode = '22023';
  end if;
  -- Código que não virou chave não é conexão.
  delete from ia_conexoes where codigo_hash is not null and codigo_expira < now() - interval '1 hour';
  -- Conexão parada além do prazo da renovação já não abre mais nada.
  delete from ia_conexoes c where c.user_id = eu and c.codigo_hash is null
     and not exists (select 1 from ia_chaves k where k.conexao_id = c.id and k.expira > now());
  if (select count(*) from ia_conexoes where user_id = eu) >= 20 then
    raise exception 'muitas conexoes' using errcode = 'P0001';
  end if;
  insert into ia_conexoes (user_id, cliente, nome, destino, codigo_hash, codigo_expira, desafio, volta)
    values (eu, p_cliente, left(coalesce(nullif(btrim(p_nome), ''), 'IA'), 80), left(p_destino, 200),
            _ia_hash(codigo), now() + interval '5 minutes', p_desafio, p_volta);
  return codigo;
end $$;

create or replace function public.ia_painel()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  eu uuid := auth.uid();
begin
  if eu is null then return null; end if;
  return jsonb_build_object(
    'conexoes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'destino', c.destino,
                   'criada', c.criada_em, 'usada', c.usada_em) order by c.criada_em desc), '[]'::jsonb)
                   from ia_conexoes c where c.user_id = eu and c.codigo_hash is null
                    and exists (select 1 from ia_chaves k where k.conexao_id = c.id and k.expira > now())),
    'mudancas', _ia_lista_mudancas(eu, null));
end $$;

create or replace function public.ia_revoga(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from ia_conexoes where id = p_id and user_id = auth.uid();
  return found;
end $$;

create or replace function public.ia_desfaz(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return jsonb_build_object('erro', 'conta'); end if;
  return _ia_volta(auth.uid(), null, p_id);
end $$;

revoke all on function public.ia_autoriza(text, text, text, text, text), public.ia_painel(),
  public.ia_revoga(uuid), public.ia_desfaz(bigint) from public, anon;
grant execute on function public.ia_autoriza(text, text, text, text, text), public.ia_painel(),
  public.ia_revoga(uuid), public.ia_desfaz(bigint) to authenticated;

-- ── 4) Com a chave (a borda chama como visitante; quem abre é a chave) ───────
-- Código -> par de chaves. Nulo = recusado, sem dizer por quê.
create or replace function public.ia_troca(p_codigo text, p_verificador text, p_cliente text, p_volta text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes;
begin
  select * into c from ia_conexoes where codigo_hash = _ia_hash(p_codigo) for update;
  if c.id is null then return null; end if;
  if c.codigo_expira < now() or c.cliente is distinct from p_cliente or c.volta is distinct from p_volta
     or c.desafio is distinct from translate(rtrim(encode(sha256(convert_to(coalesce(p_verificador, ''), 'UTF8')), 'base64'), '='), '+/', '-_') then
    -- Código certo com o resto errado é código vazado: morre aqui.
    delete from ia_conexoes where id = c.id;
    return null;
  end if;
  update ia_conexoes set codigo_hash = null, codigo_expira = null, desafio = null, volta = null, usada_em = now() where id = c.id;
  return _ia_par(c.id);
end $$;

-- Renovação com troca: cada chave de renovar vale uma vez. Dois pedidos juntos
-- (a IA com duas abas) têm 2 minutos de tolerância. Depois disso, repetir uma
-- já trocada quer dizer que há duas cópias dela por aí: a conexão cai.
create or replace function public.ia_renova(p_renova text, p_cliente text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k ia_chaves;
begin
  select x.* into k from ia_chaves x join ia_conexoes c on c.id = x.conexao_id
   where x.hash = _ia_hash(p_renova) and x.tipo = 'renova' and x.expira > now()
     and c.cliente = p_cliente for update of x;
  if k.hash is null then return null; end if;
  if k.trocada_em < now() - interval '2 minutes' then
    delete from ia_conexoes where id = k.conexao_id;
    return null;
  end if;
  update ia_chaves set trocada_em = coalesce(trocada_em, now()) where hash = k.hash;
  return _ia_par(k.conexao_id);
end $$;

-- "Desconectar" do lado da IA (RFC 7009): qualquer uma das duas chaves serve.
create or replace function public.ia_encerra(p_chave text)
returns void language sql security definer set search_path = public as $$
  delete from ia_conexoes where id = (select conexao_id from ia_chaves where hash = _ia_hash(p_chave))
$$;

-- Pro que a borda responde sem vir ao banco (a busca no catálogo, a lista de
-- ferramentas): a chave vale? E conta no mesmo ritmo das leituras, senão a
-- busca viraria uma API do catálogo sem limite.
create or replace function public.ia_confere(p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not _ia_ritmo(c.id, 'le', 120) then return jsonb_build_object('erro', 'ritmo'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- { jogos: { <jogo>: { <id>: { <versão>: { <condição>: n } } } } }
-- p_jogos nulo = todos. Só cartas: preço, custo e venda não saem daqui.
create or replace function public.ia_colecao(p_chave text, p_jogos text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not _ia_ritmo(c.id, 'le', 120) then return jsonb_build_object('erro', 'ritmo'); end if;
  return jsonb_build_object('jogos', (
    select coalesce(jsonb_object_agg(x.game, x.data->'collection'), '{}'::jsonb) from collections x
     where x.user_id = c.user_id and (p_jogos is null or x.game = any (p_jogos))
       and jsonb_typeof(x.data->'collection') = 'object' and x.data->'collection' <> '{}'::jsonb));
end $$;

create or replace function public.ia_pastas(p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not _ia_ritmo(c.id, 'le', 120) then return jsonb_build_object('erro', 'ritmo'); end if;
  return jsonb_build_object('pastas', (
    select coalesce(jsonb_agg(p.pasta order by _ia_num(p.pasta->'createdAt') desc, p.id), '[]'::jsonb) from _ia_pastas(c.user_id) p));
end $$;

create or replace function public.ia_grava_pastas(p_chave text, p_base jsonb, p_mudancas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not _ia_ritmo(c.id, 'grava', 30) then return jsonb_build_object('erro', 'ritmo'); end if;
  return _ia_aplica(c.user_id, c.id, c.nome, p_base, p_mudancas);
end $$;

create or replace function public.ia_mudancas_da_chave(p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  return jsonb_build_object('mudancas', _ia_lista_mudancas(c.user_id, c.id));
end $$;

create or replace function public.ia_desfaz_da_chave(p_chave text, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not _ia_ritmo(c.id, 'grava', 30) then return jsonb_build_object('erro', 'ritmo'); end if;
  return _ia_volta(c.user_id, c.id, p_id);
end $$;

revoke all on function public.ia_troca(text, text, text, text), public.ia_renova(text, text),
  public.ia_encerra(text), public.ia_confere(text), public.ia_colecao(text, text[]),
  public.ia_pastas(text), public.ia_grava_pastas(text, jsonb, jsonb),
  public.ia_mudancas_da_chave(text), public.ia_desfaz_da_chave(text, bigint) from public;
grant execute on function public.ia_troca(text, text, text, text), public.ia_renova(text, text),
  public.ia_encerra(text), public.ia_confere(text), public.ia_colecao(text, text[]),
  public.ia_pastas(text), public.ia_grava_pastas(text, jsonb, jsonb),
  public.ia_mudancas_da_chave(text), public.ia_desfaz_da_chave(text, bigint) to anon, authenticated;

-- ── 5) A faxina, todo dia às 00:45 de Brasília ───────────────────────────────
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'sleevu-ia-faxina';
    perform cron.schedule('sleevu-ia-faxina', '45 3 * * *', 'select public._ia_faxina();');
  else
    raise warning 'pg_cron desligado: ninguém chama a _ia_faxina';
  end if;
end $$;

notify pgrst, 'reload schema';

-- ── Conferência: uma linha por peça, todas "ok" ──────────────────────────────
select 'tabela ' || t as item,
       case when (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass)
             and not has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete')
             and not has_table_privilege('authenticated', 'public.' || t, 'select, insert, update, delete')
            then 'ok' else 'ABERTA' end as situacao
  from unnest(array['ia_conexoes', 'ia_chaves', 'ia_mudancas']) t
union all
select 'função ' || p.proname,
       case when left(p.proname, 1) = '_' then
              case when has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') then 'ABERTA' else 'ok' end
            when p.proname in ('ia_autoriza', 'ia_painel', 'ia_revoga', 'ia_desfaz') then
              case when has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute') then 'ERRADA' else 'ok' end
            when has_function_privilege('anon', p.oid, 'execute') then 'ok' else 'FECHADA' end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like 'ia\_%' or p.proname like '\_ia\_%')
union all
select 'faxina agendada', case when exists (select 1 from cron.job where jobname = 'sleevu-ia-faxina') then 'ok' else 'FALTA' end
 order by 1;

-- ============================================================================
-- Conector de IA, 3ª etapa: a IA lê e anota QUANTO A PESSOA PAGOU (2026-12-25)
--
-- Pedido do Fernando: "as IAs não deveriam conseguir preencher o preço de
-- quanto gastou?". O custo tinha ficado de fora junto com o preço de mercado,
-- mas o motivo só vale pro mercado: aquele valor sai de uma conta que mora no
-- cliente (cardValue), e uma segunda conta discordaria da tela. O "Paguei" é um
-- número que a pessoa digitou, sem conta nenhuma. Mercado e vendas continuam de
-- fora.
--
-- A PERMISSÃO É SEPARADA da coleção e nasce DESLIGADA em toda IA, também nas
-- que já existem: quanto alguém gastou é dado que nem o perfil público mostra.
-- Desligada, a IA não lê nem grava custo. Só a pessoa liga, com a conta aberta.
--
-- ONDE MORA: o bloco `costs` do collections.data,
--   { costs: { "<carta>|<versão>": { v: valor por cópia, cur, t: carimbo } }, updatedAt }
-- É GLOBAL e tem uma cópia em cada linha de jogo, que o site junta chave a chave
-- (mergeCosts, src/shared.js: vence o carimbo do item; no empate, o bloco mais
-- novo). Aqui se junta igual (_ia_custos) e se grava o bloco JÁ JUNTADO na linha
-- mais recente. Juntado, e não só o que mudou: o bloco gravado passa a ser o
-- mais novo, e um valor velho e sem carimbo dentro dele venceria o certo, que
-- estava na linha de outro jogo.
--
-- O que garante que uma edição não apaga a outra é o mesmo da coleção: a borda
-- diz como o custo estava quando leu (`de`); se já é outro, { erro: "mudou" }. O
-- carimbo gravado é sempre mais novo que todos os que a chave já teve. Apagar é
-- gravar v:0, como o site faz: sem essa lembrança o valor voltaria de outro
-- aparelho.
--
-- DESFAZER, na mesma tabela: ia_mudancas.custo diz que a mudança é de custo.
-- Custo que a pessoa editou depois fica como está e os outros voltam.
--
-- PRECISA da 20261223e. NÃO aplicar a 20261223e de novo depois desta: ela
-- traria de volta as versões antigas de cinco funções e uma segunda ia_autoriza.
-- Antes ou depois do deploy: o site de antes segue funcionando, e o de depois,
-- sem ela, só não consegue ligar a permissão nova. Pode aplicar duas vezes.
-- REGRA de sempre: nenhum cifrão dentro de corpo de função.
--
-- Aplicar no SQL Editor do Supabase, colando o arquivo INTEIRO:
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostra uma linha por peça, com "ok" em todas.
--
-- Conferir de fora (a API leva um ou dois minutos pra enxergar função nova):
--   curl -s -X POST "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/ia_custos" \
--     -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL" \
--     -H "Content-Type: application/json" -d '{"p_chave":"x"}'
--     -> {"erro": "chave"}
--   curl -s -X POST "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/ia_permite" \
--     -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL" \
--     -H "Content-Type: application/json" -d '{"p_id":"00000000-0000-0000-0000-000000000000","p_custo":true}'
--     -> 42501 permission denied
--
-- Desfazer (as IAs deixam de ver e anotar custo; os custos ficam como estão):
--   drop function if exists public.ia_autoriza(text, text, text, text, text, boolean, boolean),
--     public.ia_permite(uuid, boolean, boolean), public.ia_custos(text),
--     public.ia_grava_custos(text, text, jsonb),
--     public._ia_aplica_custos(uuid, uuid, text, text, jsonb),
--     public._ia_volta_custos(uuid, bigint), public._ia_poe_custos(uuid, jsonb),
--     public._ia_custos(uuid), public._ia_preco(jsonb);
--   delete from public.ia_mudancas where custo;
--   -- E aplicar a 20261223e de novo: ela recria ia_autoriza, ia_permite,
--   -- ia_painel, ia_colecao, _ia_par e _ia_volta como eram. As duas colunas
--   -- podem ficar.
-- ============================================================================

-- ── 1) As duas colunas ───────────────────────────────────────────────────────
alter table public.ia_conexoes add column if not exists custo boolean not null default false; -- pode ver e anotar quanto a pessoa pagou?
alter table public.ia_mudancas add column if not exists custo boolean not null default false; -- a mudança é do "Paguei"?
-- Na mudança de custo: antes = { "<carta>|<versão>": { c: como era ou null, t: carimbo que tinha } }
--                      depois = { "<carta>|<versão>": carimbo gravado }

-- ── 2) Peças internas (sem execute pra ninguém de fora) ──────────────────────
-- Os custos da conta, juntados das linhas de todos os jogos. Vem também o
-- apagado (v:0): quem grava precisa do carimbo dele.
create or replace function public._ia_custos(p_uid uuid)
returns table (chave text, custo jsonb, carimbo numeric)
language sql stable security definer set search_path = public as $$
  -- O bloco sai de cada linha UMA vez (materialized): lido de novo por custo, o
  -- Postgres abria a linha inteira a cada um, e 20 mil levavam 8 segundos.
  with blocos as materialized (
    select c.game, c.data->'costs' as bloco from collections c where c.user_id = p_uid
  ), partes as materialized (
    select b.game, b.bloco->'costs' as custos, _ia_num(b.bloco->'updatedAt') as quando from blocos b
     where jsonb_typeof(b.bloco->'costs') = 'object'
  )
  select distinct on (e.key) e.key, e.value, _ia_num(e.value->'t')
    from partes p cross join lateral jsonb_each(p.custos) e
   where jsonb_typeof(e.value) = 'object'
   order by e.key, _ia_num(e.value->'t') desc, p.quando desc, p.game
$$;

-- Um custo como o site o enxerga, { v, cur }. Zero, ausente ou torto = nulo.
create or replace function public._ia_preco(p jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select case when _ia_num(p->'v') > 0
         then jsonb_build_object('v', _ia_num(p->'v'), 'cur', coalesce(nullif(p->>'cur', ''), 'BRL')) end
$$;

-- Grava o que mudou ({ "<chave>": custo inteiro, já com carimbo }) por cima do
-- bloco juntado. Quem chama já travou a conta e as linhas dela.
create or replace function public._ia_poe_custos(p_uid uuid, p_novos jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  linha  record;
  todos  jsonb;
  bloco  numeric;
  versao timestamptz;
begin
  select c.game, c.data, c.updated_at into linha
    from collections c where c.user_id = p_uid order by c.updated_at desc nulls last, c.game limit 1;
  select coalesce(jsonb_object_agg(x.chave, x.custo), '{}'::jsonb) into todos from _ia_custos(p_uid) x;
  select greatest(floor(extract(epoch from clock_timestamp()) * 1000), coalesce(max(_ia_num(c.data #> '{costs,updatedAt}')), 0) + 1)
    into bloco from collections c where c.user_id = p_uid;
  -- A versão da linha anda sempre pra frente, em milissegundos inteiros: é por
  -- ela que cada aparelho descobre que há novidade (marcasDaNuvem).
  versao := greatest(date_trunc('milliseconds', clock_timestamp()), date_trunc('milliseconds', linha.updated_at) + interval '1 millisecond');
  update collections set updated_at = versao,
    data = linha.data || jsonb_build_object('costs',
      (case when jsonb_typeof(linha.data->'costs') = 'object' then linha.data->'costs' else '{}'::jsonb end)
      || jsonb_build_object('costs', todos || p_novos, 'updatedAt', bloco))
   where user_id = p_uid and game = linha.game;
end $$;

-- A gravação, numa transação só: ou entra tudo, ou nada.
--   p_custos  [{ id, v: versão, de: { v, cur } como a borda leu ou null,
--                para: { v, cur } como fica, ou null pra apagar }]
create or replace function public._ia_aplica_custos(p_uid uuid, p_conexao uuid, p_nome text, p_jogo text, p_custos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tem     jsonb;
  m       jsonb;
  k       text;
  era     jsonb;
  fica    jsonb;
  carimbo numeric;
  agora   numeric := floor(extract(epoch from clock_timestamp()) * 1000);
  novos   jsonb := '{}'::jsonb;
  antes   jsonb := '{}'::jsonb;
  depois  jsonb := '{}'::jsonb;
  cartas  text[] := '{}';
  poe     boolean := false;
  novo    bigint;
begin
  if coalesce(p_jogo, '') !~ '^[a-z0-9]{2,20}\Z' or jsonb_typeof(p_custos) is distinct from 'array'
     or jsonb_array_length(p_custos) not between 1 and 500 then
    return jsonb_build_object('erro', 'formato');
  end if;
  -- Uma gravação da IA por vez na conta, e trava as linhas contra o aparelho
  -- que esteja subindo agora.
  perform pg_advisory_xact_lock(hashtextextended('ia:' || p_uid::text, 0));
  perform 1 from collections where user_id = p_uid order by game for update;
  if not found then return jsonb_build_object('erro', 'sumiu'); end if;
  select coalesce(jsonb_object_agg(x.chave, x.custo), '{}'::jsonb) into tem from _ia_custos(p_uid) x;

  for m in select * from jsonb_array_elements(p_custos) loop
    -- O site corta a chave no primeiro "|": id com um dentro viraria outra carta.
    if coalesce(length(m->>'id'), 0) not between 1 and 120 or position('|' in m->>'id') > 0
       or m->>'id' in ('__proto__', 'constructor', 'prototype') or coalesce(length(m->>'v'), 0) not between 1 and 80 then
      return jsonb_build_object('erro', 'formato');
    end if;
    k := (m->>'id') || '|' || (m->>'v');
    if antes ? k then return jsonb_build_object('erro', 'formato'); end if;
    era := _ia_preco(tem->k);
    if era is distinct from _ia_preco(m->'de') then return jsonb_build_object('erro', 'mudou'); end if;
    if coalesce(jsonb_typeof(m->'para'), 'null') = 'null' then
      if era is null then return jsonb_build_object('erro', 'formato'); end if;
      fica := jsonb_build_object('v', 0);
    else
      if jsonb_typeof(m->'para') <> 'object' or jsonb_typeof(m #> '{para,v}') is distinct from 'number'
         or round(_ia_num(m #> '{para,v}'), 2) not between 0.01 and 1000000000
         or coalesce(m #>> '{para,cur}', '') not in ('BRL', 'USD', 'EUR') then   -- CURRENCIES do shared.js
        return jsonb_build_object('erro', 'formato');
      end if;
      fica := jsonb_build_object('v', trim_scale(round(_ia_num(m #> '{para,v}'), 2)), 'cur', m #>> '{para,cur}');
      poe := true;
    end if;
    -- Sempre mais novo que tudo o que já houve com este custo (relógio de
    -- aparelho adiantado não pode vencer a mudança).
    carimbo := greatest(agora, _ia_num(tem #> array[k, 't']) + 1);
    novos  := novos  || jsonb_build_object(k, fica || jsonb_build_object('t', carimbo));
    antes  := antes  || jsonb_build_object(k, jsonb_build_object('c', case when era is not null then (tem->k) - 't' end, 't', _ia_num(tem #> array[k, 't'])));
    depois := depois || jsonb_build_object(k, carimbo);
    if not (m->>'id') = any (cartas) then cartas := cartas || (m->>'id'); end if;
  end loop;

  begin
    perform _ia_poe_custos(p_uid, novos);
  exception when check_violation then
    return jsonb_build_object('erro', 'cheio');   -- o teto de tamanho da linha
  end;

  -- No resumo não vai valor: ele aparece também pra IA que perdeu a permissão.
  insert into ia_mudancas (user_id, conexao_id, nome, custo, resumo, antes, depois)
    values (p_uid, p_conexao, p_nome, true, jsonb_build_array(jsonb_build_object(
      'acao', case when poe then 'anota' else 'limpa' end,
      'jogo', p_jogo, 'cartas', cardinality(cartas), 'ids', to_jsonb(cartas[1:3]))), antes, depois)
    returning id into novo;
  delete from ia_mudancas where user_id = p_uid
    and (quando < now() - interval '30 days'
         or id not in (select x.id from ia_mudancas x where x.user_id = p_uid order by x.id desc limit 20));
  return jsonb_build_object('ok', true, 'mudanca', novo);
end $$;

-- Desfaz uma mudança de custo. Quem chama já travou a conta e conferiu que a
-- mudança é dela e está no prazo (_ia_volta).
create or replace function public._ia_volta_custos(p_uid uuid, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  h       ia_mudancas;
  tem     jsonb;
  k       text;
  era     jsonb;
  tinha   numeric;
  carimbo numeric;
  agora   numeric := floor(extract(epoch from clock_timestamp()) * 1000);
  novos   jsonb := '{}'::jsonb;
  troca   jsonb := '{}'::jsonb;
  ficaram int := 0;
begin
  select * into h from ia_mudancas where id = p_id and user_id = p_uid and custo;
  perform 1 from collections where user_id = p_uid order by game for update;
  if h.id is null or not found then return jsonb_build_object('erro', 'sumiu'); end if;
  select coalesce(jsonb_object_agg(x.chave, x.custo), '{}'::jsonb) into tem from _ia_custos(p_uid) x;
  for k, era in select * from jsonb_each(h.antes) loop
    tinha := _ia_num(tem #> array[k, 't']);
    if tinha = 0 or tinha <> _ia_num(h.depois->k) then ficaram := ficaram + 1; continue; end if;
    carimbo := greatest(agora, tinha + 1);
    novos := novos || jsonb_build_object(k,
      (case when jsonb_typeof(era->'c') = 'object' then era->'c' else jsonb_build_object('v', 0) end) || jsonb_build_object('t', carimbo));
    troca := troca || jsonb_build_object(k, jsonb_build_object('t', _ia_num(era->'t'), 'n', carimbo));
  end loop;
  if novos = '{}'::jsonb then return jsonb_build_object('erro', 'mudou'); end if;
  perform _ia_poe_custos(p_uid, novos);
  update ia_mudancas set desfeita_em = now() where id = h.id;
  -- As mudanças de custo não têm `jogo` (o custo é global), como as das Pastas.
  -- As chaves não se confundem: a daqui tem "|", a de pasta é o id dela.
  perform _ia_reaponta(p_uid, h.id, null, troca);
  return jsonb_build_object('ok', true, 'ficaram', ficaram);
end $$;

-- ── 3) As da 20261223e que mudam ─────────────────────────────────────────────
-- O par de chaves diz também se a conexão pode ver o custo (o `scope` do OAuth).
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
  return jsonb_build_object('acesso', a, 'renova', r, 'expira', 3600,
    'colecao', (select x.colecao from ia_conexoes x where x.id = p_conexao),
    'custo', (select x.custo from ia_conexoes x where x.id = p_conexao));
end $$;

-- Desfaz UMA mudança. Das Pastas: cada pasta volta a ser como era, só se
-- ninguém mexeu nela depois (senão apagaria a edição mais nova): "mudou". Da
-- coleção e do custo: as funções próprias, e a IA só se ainda tiver a permissão.
create or replace function public._ia_volta(p_uid uuid, p_conexao uuid, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  h      ia_mudancas;
  k      text;
  era    jsonb;
  esta   record;
  mud    jsonb := '[]'::jsonb;
  novos  jsonb := '{}'::jsonb;
  r      jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('ia:' || p_uid::text, 0));
  select * into h from ia_mudancas where id = p_id and user_id = p_uid and quando > now() - interval '30 days'
     and (p_conexao is null or conexao_id = p_conexao);
  if h.id is null or h.desfeita_em is not null then return jsonb_build_object('erro', 'sumiu'); end if;
  if h.custo then
    if p_conexao is not null and not exists (select 1 from ia_conexoes x where x.id = p_conexao and x.custo) then
      return jsonb_build_object('erro', 'permissao_custo');
    end if;
    return _ia_volta_custos(p_uid, h.id);
  end if;
  if h.jogo is not null then
    if p_conexao is not null and not exists (select 1 from ia_conexoes x where x.id = p_conexao and x.colecao) then
      return jsonb_build_object('erro', 'permissao');
    end if;
    return _ia_volta_colecao(p_uid, h.id);
  end if;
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
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('t', h.antes->x.id->'updatedAt', 'n', x.carimbo)), '{}'::jsonb)
    into novos from _ia_pastas(p_uid) x where h.antes ? x.id;
  perform _ia_reaponta(p_uid, h.id, null, novos);
  return jsonb_build_object('ok', true);
end $$;

-- "Permitir", agora com a permissão do custo. A de seis argumentos sai: com as
-- duas, a chamada do site de antes ficaria ambígua. Com o valor padrão, ele
-- continua chamando do mesmo jeito.
drop function if exists public.ia_autoriza(text, text, text, text, text, boolean);
create or replace function public.ia_autoriza(p_cliente text, p_nome text, p_destino text, p_volta text, p_desafio text,
  p_colecao boolean default false, p_custo boolean default false)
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
  insert into ia_conexoes (user_id, cliente, nome, destino, colecao, custo, codigo_hash, codigo_expira, desafio, volta)
    values (eu, p_cliente, left(coalesce(nullif(btrim(p_nome), ''), 'IA'), 80), left(p_destino, 200),
            coalesce(p_colecao, false), coalesce(p_custo, false),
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
                   'criada', c.criada_em, 'usada', c.usada_em, 'colecao', c.colecao, 'custo', c.custo) order by c.criada_em desc), '[]'::jsonb)
                   from ia_conexoes c where c.user_id = eu and c.codigo_hash is null
                    and exists (select 1 from ia_chaves k where k.conexao_id = c.id and k.expira > now())),
    'mudancas', _ia_lista_mudancas(eu, null));
end $$;

-- { jogos: { <jogo>: { <id>: { <versão>: { <condição>: n } } } },
--   muda: pode mudar a coleção?, custo: pode ver e anotar o custo? }
-- p_jogos nulo = todos. Só cartas: preço, custo e venda não saem daqui.
create or replace function public.ia_colecao(p_chave text, p_jogos text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not _ia_ritmo(c.id, 'le', 120) then return jsonb_build_object('erro', 'ritmo'); end if;
  return jsonb_build_object('muda', c.colecao, 'custo', c.custo, 'jogos', (
    select coalesce(jsonb_object_agg(x.game, x.data->'collection'), '{}'::jsonb) from collections x
     where x.user_id = c.user_id and (p_jogos is null or x.game = any (p_jogos))
       and jsonb_typeof(x.data->'collection') = 'object' and x.data->'collection' <> '{}'::jsonb));
end $$;

-- Com a conta aberta: liga ou desliga cada permissão de uma IA já conectada. A
-- que não vem fica como está. Vale na hora, porque o banco confere a cada vez.
drop function if exists public.ia_permite(uuid, boolean);
create or replace function public.ia_permite(p_id uuid, p_colecao boolean default null, p_custo boolean default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update ia_conexoes set colecao = coalesce(p_colecao, colecao), custo = coalesce(p_custo, custo)
   where id = p_id and user_id = auth.uid() and codigo_hash is null;
  return found;
end $$;

-- ── 4) As novas de fora (com a chave da IA) ──────────────────────────────────
-- { custos: { "<carta>|<versão>": { v, cur } } }, só os que têm valor.
create or replace function public.ia_custos(p_chave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not c.custo then return jsonb_build_object('erro', 'permissao_custo'); end if;
  if not _ia_ritmo(c.id, 'le', 120) then return jsonb_build_object('erro', 'ritmo'); end if;
  return jsonb_build_object('custos', (
    select coalesce(jsonb_object_agg(x.chave, _ia_preco(x.custo)), '{}'::jsonb) from _ia_custos(c.user_id) x
     where _ia_preco(x.custo) is not null));
end $$;

create or replace function public.ia_grava_custos(p_chave text, p_jogo text, p_custos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not c.custo then return jsonb_build_object('erro', 'permissao_custo'); end if;
  if not _ia_ritmo(c.id, 'grava', 30) then return jsonb_build_object('erro', 'ritmo'); end if;
  return _ia_aplica_custos(c.user_id, c.id, c.nome, p_jogo, p_custos);
end $$;

-- ── 5) Quem pode chamar o quê ────────────────────────────────────────────────
revoke all on function public._ia_custos(uuid), public._ia_preco(jsonb), public._ia_poe_custos(uuid, jsonb),
  public._ia_aplica_custos(uuid, uuid, text, text, jsonb), public._ia_volta_custos(uuid, bigint),
  public._ia_par(uuid), public._ia_volta(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.ia_autoriza(text, text, text, text, text, boolean, boolean), public.ia_painel(),
  public.ia_permite(uuid, boolean, boolean) from public, anon;
grant execute on function public.ia_autoriza(text, text, text, text, text, boolean, boolean), public.ia_painel(),
  public.ia_permite(uuid, boolean, boolean) to authenticated;
revoke all on function public.ia_colecao(text, text[]), public.ia_custos(text), public.ia_grava_custos(text, text, jsonb) from public;
grant execute on function public.ia_colecao(text, text[]), public.ia_custos(text), public.ia_grava_custos(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

-- ── Conferência: uma linha por peça, todas "ok" ──────────────────────────────
select 'coluna ' || c as item,
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
              and table_name = split_part(c, '.', 1) and column_name = split_part(c, '.', 2)) then 'ok' else 'FALTA' end as situacao
  from unnest(array['ia_conexoes.colecao', 'ia_conexoes.custo', 'ia_mudancas.jogo', 'ia_mudancas.custo']) c
union all
select 'tabela ' || t,
       case when (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass)
             and not has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete')
             and not has_table_privilege('authenticated', 'public.' || t, 'select, insert, update, delete')
            then 'ok' else 'ABERTA' end
  from unnest(array['ia_conexoes', 'ia_chaves', 'ia_mudancas']) t
union all
select 'função ' || p.proname,
       case when count(*) over (partition by p.proname) > 1 then 'REPETIDA'
            when left(p.proname, 1) = '_' then
              case when has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') then 'ABERTA' else 'ok' end
            when p.proname in ('ia_autoriza', 'ia_painel', 'ia_revoga', 'ia_desfaz', 'ia_permite') then
              case when has_function_privilege('anon', p.oid, 'execute') or not has_function_privilege('authenticated', p.oid, 'execute') then 'ERRADA' else 'ok' end
            when has_function_privilege('anon', p.oid, 'execute') then 'ok' else 'FECHADA' end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and (p.proname like 'ia\_%' or p.proname like '\_ia\_%')
 order by 1;

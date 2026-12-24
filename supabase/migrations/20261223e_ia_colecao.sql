-- ============================================================================
-- Conector de IA, 2ª etapa: a IA também muda a COLEÇÃO (2026-12-23)
--
-- Pedido do Fernando: ligar a própria IA e deixar ela "editar e ajustar" a
-- coleção de quem ligou, e só a dele. A 1ª etapa (20261223d) mexe nas Pastas;
-- esta deixa pôr, tirar e corrigir cartas (quantidade, versão, condição).
--
-- A PERMISSÃO É SEPARADA e nasce DESLIGADA. Quem liga é a pessoa, com a conta
-- aberta, ao permitir a IA ou depois na lista dela (ia_permite). A chave da IA
-- não abre essa função: conexão nenhuma aumenta o próprio poder, e as que já
-- existem continuam só com leitura e Pastas.
--
-- O que garante que uma edição não apaga a outra:
--   - a borda manda como a carta estava quando leu (`de`) e como deve ficar
--     (`para`); se no banco ela já é outra, { erro: "mudou" } e a borda refaz;
--   - cada carta mexida ganha o carimbo que o mergeCollection (src/shared.js)
--     usa pra decidir entre aparelhos: `mod` pra que fica, `del` pra que sai,
--     sempre mais novo que tudo o que já houve com ela;
--   - só mudam `collection` e `collectionMeta` da linha DAQUELE jogo. Preço,
--     custo, venda, desejo, graduada e pasta nem são lidos.
--
-- DESFAZER, na mesma tabela das Pastas: guarda como cada carta era. Carta que a
-- pessoa editou depois fica como está e as outras voltam (uma edição em 500 não
-- pode travar o resto); se todas foram editadas, "mudou" e nada muda. E agora
-- dá pra desfazer em sequência, da última pra primeira: antes, desfazer a
-- segunda mudança de uma pasta deixava a primeira sem volta, porque a pasta
-- ganhava um carimbo que a primeira não conhecia (_ia_reaponta). Vale pras duas.
--
-- PRECISA da 20261223d. NÃO aplicar a 20261223d de novo depois desta: ela
-- traria de volta as versões antigas de cinco funções e uma segunda ia_autoriza.
-- Antes ou depois do deploy: o site de antes segue funcionando (o "Permitir"
-- sem a opção nova grava desligado), e o de depois, sem ela, só não consegue
-- ligar a permissão. Pode aplicar duas vezes.
-- REGRA de sempre: nenhum cifrão dentro de corpo de função.
--
-- Aplicar no SQL Editor do Supabase, colando o arquivo INTEIRO:
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostra uma linha por peça, com "ok" em todas.
--
-- Conferir de fora (a API leva um ou dois minutos pra enxergar função nova):
--   curl -s -X POST "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/ia_grava_colecao" \
--     -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL" \
--     -H "Content-Type: application/json" -d '{"p_chave":"x","p_jogo":"pokemon","p_cartas":[]}'
--     -> {"erro": "chave"}
--   curl -s -X POST "https://dlnalopazitfdgnmdguu.supabase.co/rest/v1/rpc/ia_permite" \
--     -H "apikey: sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL" \
--     -H "Content-Type: application/json" -d '{"p_id":"00000000-0000-0000-0000-000000000000","p_colecao":true}'
--     -> 42501 permission denied
--
-- Desfazer (as IAs voltam a mexer só nas Pastas; as cartas ficam como estão):
--   drop function if exists public.ia_autoriza(text, text, text, text, text, boolean),
--     public.ia_permite(uuid, boolean), public.ia_grava_colecao(text, text, jsonb),
--     public._ia_aplica_colecao(uuid, uuid, text, text, jsonb),
--     public._ia_volta_colecao(uuid, bigint), public._ia_reaponta(uuid, bigint, text, jsonb),
--     public._ia_entrada(jsonb), public._ia_copias(jsonb);
--   delete from public.ia_mudancas where jogo is not null;
--   -- E aplicar a 20261223d de novo: ela recria ia_autoriza, ia_painel,
--   -- ia_colecao, _ia_par e _ia_volta como eram. As duas colunas podem ficar.
-- ============================================================================

-- ── 1) As duas colunas ───────────────────────────────────────────────────────
alter table public.ia_conexoes add column if not exists colecao boolean not null default false; -- pode mudar a coleção?
alter table public.ia_mudancas add column if not exists jogo text;  -- nulo = mudança de Pastas; senão, da coleção deste jogo
-- Na mudança da coleção: antes = { "<carta>": { c: como era ou null, t: carimbo que tinha } }
--                        depois = { "<carta>": carimbo gravado }

-- ── 2) Peças internas (sem execute pra ninguém de fora) ──────────────────────
-- Uma carta da coleção, { versão: { condição: quantidade } }, montada campo a
-- campo. Nulo = fora do formato (recusa o pedido inteiro).
create or replace function public._ia_entrada(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v     text;
  conds jsonb;
  k     text;
  n     jsonb;
  linha jsonb;
  fim   jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' or (select count(*) from jsonb_object_keys(p)) not between 1 and 40 then return null; end if;
  for v, conds in select * from jsonb_each(p) loop
    if length(v) not between 1 and 80 or v in ('__proto__', 'constructor', 'prototype') or jsonb_typeof(conds) <> 'object' then return null; end if;
    linha := '{}'::jsonb;
    for k, n in select * from jsonb_each(conds) loop
      if k not in ('M', 'NM', 'SP', 'MP', 'HP', 'D') or _ia_num(n) not between 1 and 9999 or _ia_num(n) <> floor(_ia_num(n)) then return null; end if;
      linha := linha || jsonb_build_object(k, floor(_ia_num(n)));
    end loop;
    if linha = '{}'::jsonb then return null; end if;
    fim := fim || jsonb_build_object(v, linha);
  end loop;
  return fim;
end $$;

-- Quantas cópias há numa carta. O número solto (sem condição) é de antes da v3.
create or replace function public._ia_copias(p jsonb)
returns numeric language sql immutable set search_path = public as $$
  select coalesce(sum(case when jsonb_typeof(v.value) = 'object'
           then (select coalesce(sum(greatest(_ia_num(c.value), 0)), 0) from jsonb_each(v.value) c)
           else greatest(_ia_num(v.value), 0) end), 0)
    from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) v
$$;

-- A gravação, numa transação só: ou entra tudo, ou nada.
--   p_cartas  [{ id, de: a carta como a borda leu ou null, para: como fica ou null }]
create or replace function public._ia_aplica_colecao(p_uid uuid, p_conexao uuid, p_nome text, p_jogo text, p_cartas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  dados   jsonb;
  era_em  timestamptz;
  existe  boolean;
  col     jsonb;
  meta    jsonb;
  mods    jsonb;
  dels    jsonb;
  m       jsonb;
  k       text;
  era     jsonb;
  fica    jsonb;
  tinha   numeric;
  carimbo numeric;
  agora   numeric := floor(extract(epoch from clock_timestamp()) * 1000);
  novas   jsonb := '{}'::jsonb;   -- { id: carta } das que ficam
  nmods   jsonb := '{}'::jsonb;
  ndels   jsonb := '{}'::jsonb;
  saem    text[] := '{}';
  antes   jsonb := '{}'::jsonb;
  depois  jsonb := '{}'::jsonb;
  amostra jsonb := '[]'::jsonb;
  a       numeric := 0;
  d       numeric := 0;
  sobe    boolean := false;
  desce   boolean := false;
  troca   boolean := false;
  versao  timestamptz;
  novo    bigint;
begin
  if coalesce(p_jogo, '') !~ '^[a-z0-9]{2,20}\Z' or jsonb_typeof(p_cartas) is distinct from 'array'
     or jsonb_array_length(p_cartas) not between 1 and 500 then
    return jsonb_build_object('erro', 'formato');
  end if;
  -- Uma gravação da IA por vez na conta, e trava a linha do jogo contra o
  -- aparelho que esteja subindo agora.
  perform pg_advisory_xact_lock(hashtextextended('ia:' || p_uid::text, 0));
  select c.data, c.updated_at into dados, era_em from collections c where c.user_id = p_uid and c.game = p_jogo for update;
  existe := found;
  col  := case when jsonb_typeof(dados->'collection') = 'object' then dados->'collection' else '{}'::jsonb end;
  meta := case when jsonb_typeof(dados->'collectionMeta') = 'object' then dados->'collectionMeta' else '{}'::jsonb end;
  mods := case when jsonb_typeof(meta->'mod') = 'object' then meta->'mod' else '{}'::jsonb end;
  dels := case when jsonb_typeof(meta->'del') = 'object' then meta->'del' else '{}'::jsonb end;

  for m in select * from jsonb_array_elements(p_cartas) loop
    k := m->>'id';
    if coalesce(length(k), 0) not between 1 and 120 or k in ('__proto__', 'constructor', 'prototype') or antes ? k then
      return jsonb_build_object('erro', 'formato');
    end if;
    era := case when jsonb_typeof(col->k) = 'object' then col->k end;
    if era is distinct from (case when jsonb_typeof(m->'de') = 'object' then m->'de' end) then
      return jsonb_build_object('erro', 'mudou');
    end if;
    fica := case when jsonb_typeof(m->'para') = 'object' then _ia_entrada(m->'para') end;
    if fica is null and (era is null or coalesce(jsonb_typeof(m->'para'), 'null') <> 'null') then
      return jsonb_build_object('erro', 'formato');
    end if;
    tinha := case when era is null then _ia_num(dels->k) else _ia_num(mods->k) end;
    -- Sempre mais novo que tudo o que já houve com esta carta (relógio de
    -- aparelho adiantado não pode vencer a mudança).
    carimbo := greatest(agora, _ia_num(mods->k) + 1, _ia_num(dels->k) + 1);
    if fica is null then
      saem := saem || k; ndels := ndels || jsonb_build_object(k, carimbo);
    else
      novas := novas || jsonb_build_object(k, fica); nmods := nmods || jsonb_build_object(k, carimbo);
    end if;
    antes  := antes  || jsonb_build_object(k, jsonb_build_object('c', era, 't', tinha));
    depois := depois || jsonb_build_object(k, carimbo);
    if jsonb_array_length(amostra) < 3 then amostra := amostra || to_jsonb(k); end if;
    a := a + _ia_copias(era); d := d + _ia_copias(fica);
    if _ia_copias(fica) > _ia_copias(era) then sobe := true;
    elsif _ia_copias(fica) < _ia_copias(era) then desce := true;
    else troca := true; end if;
  end loop;

  meta := meta || jsonb_build_object('mod', (mods - saem) || nmods,
    'del', (dels - array(select jsonb_object_keys(novas))) || ndels);
  -- A versão da linha anda sempre pra frente, em milissegundos inteiros: é por
  -- ela que cada aparelho descobre que há novidade (marcasDaNuvem).
  versao := greatest(date_trunc('milliseconds', clock_timestamp()), date_trunc('milliseconds', era_em) + interval '1 millisecond');
  dados := (case when jsonb_typeof(dados) = 'object' then dados else '{}'::jsonb end)
    || jsonb_build_object('collection', (col - saem) || novas, 'collectionMeta', meta);
  begin
    if existe then
      update collections set data = dados, updated_at = versao where user_id = p_uid and game = p_jogo;
    else
      -- 1ª carta deste jogo. Um aparelho pode ter criado a linha neste instante.
      insert into collections (user_id, game, data, updated_at) values (p_uid, p_jogo, dados, versao)
        on conflict (user_id, game) do nothing;
      if not found then return jsonb_build_object('erro', 'mudou'); end if;
    end if;
  exception when check_violation then
    return jsonb_build_object('erro', 'cheio');   -- o teto de tamanho da linha
  end;

  insert into ia_mudancas (user_id, conexao_id, nome, jogo, resumo, antes, depois)
    values (p_uid, p_conexao, p_nome, p_jogo, jsonb_build_array(jsonb_build_object(
      'acao', case when sobe and not desce and not troca then 'poe' when desce and not sobe and not troca then 'tira' else 'acerta' end,
      'jogo', p_jogo, 'cartas', jsonb_array_length(p_cartas), 'ids', amostra, 'antes', a, 'depois', d)), antes, depois)
    returning id into novo;
  delete from ia_mudancas where user_id = p_uid
    and (quando < now() - interval '30 days'
         or id not in (select x.id from ia_mudancas x where x.user_id = p_uid order by x.id desc limit 20));
  return jsonb_build_object('ok', true, 'mudanca', novo);
end $$;

-- Depois de desfazer, as mudanças ANTERIORES passam a conhecer o carimbo novo:
-- o que voltou é exatamente o que elas tinham deixado, então ainda podem ser
-- desfeitas. p_novos = { "<id>": { t: carimbo que tinha antes, n: o de agora } }.
create or replace function public._ia_reaponta(p_uid uuid, p_id bigint, p_jogo text, p_novos jsonb)
returns void language sql security definer set search_path = public as $$
  update ia_mudancas x set depois = x.depois || y.troca
    from (select z.id, jsonb_object_agg(n.key, n.value->'n') as troca
            from ia_mudancas z cross join lateral jsonb_each(p_novos) n
           where z.user_id = p_uid and z.id < p_id and z.desfeita_em is null and z.jogo is not distinct from p_jogo
             and _ia_num(n.value->'t') > 0 and _ia_num(z.depois->n.key) = _ia_num(n.value->'t')
           group by z.id) y
   where x.id = y.id
$$;

-- Desfaz uma mudança da coleção. Quem chama já travou a conta e conferiu que a
-- mudança é dela e está no prazo (_ia_volta).
create or replace function public._ia_volta_colecao(p_uid uuid, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  h       ia_mudancas;
  dados   jsonb;
  era_em  timestamptz;
  col     jsonb;
  meta    jsonb;
  mods    jsonb;
  dels    jsonb;
  k       text;
  era     jsonb;
  tem     numeric;
  carimbo numeric;
  agora   numeric := floor(extract(epoch from clock_timestamp()) * 1000);
  novas   jsonb := '{}'::jsonb;
  nmods   jsonb := '{}'::jsonb;
  ndels   jsonb := '{}'::jsonb;
  saem    text[] := '{}';
  novos   jsonb := '{}'::jsonb;
  ficaram int := 0;
begin
  select * into h from ia_mudancas where id = p_id and user_id = p_uid and jogo is not null;
  select c.data, c.updated_at into dados, era_em from collections c where c.user_id = p_uid and c.game = h.jogo for update;
  if h.id is null or not found then return jsonb_build_object('erro', 'sumiu'); end if;
  col  := case when jsonb_typeof(dados->'collection') = 'object' then dados->'collection' else '{}'::jsonb end;
  meta := case when jsonb_typeof(dados->'collectionMeta') = 'object' then dados->'collectionMeta' else '{}'::jsonb end;
  mods := case when jsonb_typeof(meta->'mod') = 'object' then meta->'mod' else '{}'::jsonb end;
  dels := case when jsonb_typeof(meta->'del') = 'object' then meta->'del' else '{}'::jsonb end;
  for k, era in select * from jsonb_each(h.antes) loop
    tem := case when col ? k then _ia_num(mods->k) else _ia_num(dels->k) end;
    if tem = 0 or tem <> _ia_num(h.depois->k) then ficaram := ficaram + 1; continue; end if;
    carimbo := greatest(agora, tem + 1);
    if jsonb_typeof(era->'c') = 'object' then
      novas := novas || jsonb_build_object(k, era->'c'); nmods := nmods || jsonb_build_object(k, carimbo);
    else
      saem := saem || k; ndels := ndels || jsonb_build_object(k, carimbo);
    end if;
    novos := novos || jsonb_build_object(k, jsonb_build_object('t', _ia_num(era->'t'), 'n', carimbo));
  end loop;
  if novos = '{}'::jsonb then return jsonb_build_object('erro', 'mudou'); end if;
  meta := meta || jsonb_build_object('mod', (mods - saem) || nmods,
    'del', (dels - array(select jsonb_object_keys(novas))) || ndels);
  update collections set data = dados || jsonb_build_object('collection', (col - saem) || novas, 'collectionMeta', meta),
      updated_at = greatest(date_trunc('milliseconds', clock_timestamp()), date_trunc('milliseconds', era_em) + interval '1 millisecond')
   where user_id = p_uid and game = h.jogo;
  update ia_mudancas set desfeita_em = now() where id = h.id;
  perform _ia_reaponta(p_uid, h.id, h.jogo, novos);
  return jsonb_build_object('ok', true, 'ficaram', ficaram);
end $$;

-- ── 3) As da 20261223d que mudam ─────────────────────────────────────────────
-- O par de chaves agora diz se a conexão pode mudar a coleção: vai no `scope`
-- da resposta do OAuth.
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
    'colecao', (select x.colecao from ia_conexoes x where x.id = p_conexao));
end $$;

-- Desfaz UMA mudança. Das Pastas: cada pasta volta a ser como era, só se
-- ninguém mexeu nela depois (senão apagaria a edição mais nova): "mudou". Da
-- coleção: a _ia_volta_colecao, e a IA só se ainda tiver a permissão.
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

-- "Permitir", agora com a permissão da coleção. A de cinco argumentos sai: com
-- as duas, a chamada do site de antes ficaria ambígua. Com o valor padrão, ele
-- continua chamando do mesmo jeito.
drop function if exists public.ia_autoriza(text, text, text, text, text);
create or replace function public.ia_autoriza(p_cliente text, p_nome text, p_destino text, p_volta text, p_desafio text, p_colecao boolean default false)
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
  insert into ia_conexoes (user_id, cliente, nome, destino, colecao, codigo_hash, codigo_expira, desafio, volta)
    values (eu, p_cliente, left(coalesce(nullif(btrim(p_nome), ''), 'IA'), 80), left(p_destino, 200), coalesce(p_colecao, false),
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
                   'criada', c.criada_em, 'usada', c.usada_em, 'colecao', c.colecao) order by c.criada_em desc), '[]'::jsonb)
                   from ia_conexoes c where c.user_id = eu and c.codigo_hash is null
                    and exists (select 1 from ia_chaves k where k.conexao_id = c.id and k.expira > now())),
    'mudancas', _ia_lista_mudancas(eu, null));
end $$;

-- { jogos: { <jogo>: { <id>: { <versão>: { <condição>: n } } } }, muda: pode mudar? }
-- p_jogos nulo = todos. Só cartas: preço, custo e venda não saem daqui.
create or replace function public.ia_colecao(p_chave text, p_jogos text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not _ia_ritmo(c.id, 'le', 120) then return jsonb_build_object('erro', 'ritmo'); end if;
  return jsonb_build_object('muda', c.colecao, 'jogos', (
    select coalesce(jsonb_object_agg(x.game, x.data->'collection'), '{}'::jsonb) from collections x
     where x.user_id = c.user_id and (p_jogos is null or x.game = any (p_jogos))
       and jsonb_typeof(x.data->'collection') = 'object' and x.data->'collection' <> '{}'::jsonb));
end $$;

-- ── 4) As novas de fora ──────────────────────────────────────────────────────
-- Com a conta aberta: liga ou desliga a permissão de uma IA já conectada. Vale
-- na hora, porque o banco confere a cada gravação.
create or replace function public.ia_permite(p_id uuid, p_colecao boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update ia_conexoes set colecao = coalesce(p_colecao, false) where id = p_id and user_id = auth.uid() and codigo_hash is null;
  return found;
end $$;

-- Com a chave da IA.
create or replace function public.ia_grava_colecao(p_chave text, p_jogo text, p_cartas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ia_conexoes := _ia_quem(p_chave);
begin
  if c.id is null then return jsonb_build_object('erro', 'chave'); end if;
  if not c.colecao then return jsonb_build_object('erro', 'permissao'); end if;
  if not _ia_ritmo(c.id, 'grava', 30) then return jsonb_build_object('erro', 'ritmo'); end if;
  return _ia_aplica_colecao(c.user_id, c.id, c.nome, p_jogo, p_cartas);
end $$;

-- ── 5) Quem pode chamar o quê ────────────────────────────────────────────────
revoke all on function public._ia_entrada(jsonb), public._ia_copias(jsonb),
  public._ia_aplica_colecao(uuid, uuid, text, text, jsonb), public._ia_volta_colecao(uuid, bigint),
  public._ia_reaponta(uuid, bigint, text, jsonb), public._ia_par(uuid),
  public._ia_volta(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.ia_autoriza(text, text, text, text, text, boolean), public.ia_painel(),
  public.ia_permite(uuid, boolean) from public, anon;
grant execute on function public.ia_autoriza(text, text, text, text, text, boolean), public.ia_painel(),
  public.ia_permite(uuid, boolean) to authenticated;
revoke all on function public.ia_colecao(text, text[]), public.ia_grava_colecao(text, text, jsonb) from public;
grant execute on function public.ia_colecao(text, text[]), public.ia_grava_colecao(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

-- ── Conferência: uma linha por peça, todas "ok" ──────────────────────────────
select 'coluna ' || c as item,
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
              and table_name = split_part(c, '.', 1) and column_name = split_part(c, '.', 2)) then 'ok' else 'FALTA' end as situacao
  from unnest(array['ia_conexoes.colecao', 'ia_mudancas.jogo']) c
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

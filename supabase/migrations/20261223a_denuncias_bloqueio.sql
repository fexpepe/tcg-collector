-- ============================================================================
-- 20261223a — Denunciar, bloquear e tirar do ar
-- ============================================================================
--
-- O Google Play e a App Store só aceitam app com conteúdo de usuário (perfil,
-- deck, venda e link públicos) se quem usa puder DENUNCIAR e BLOQUEAR dentro
-- do app, e se alguém agir sobre a denúncia. O site não tinha nenhum dos três.
--
-- O QUE ENTRA:
--   1. denunciar(tipo, alvo, motivo, detalhe): com ou sem conta. Alvo é um
--      perfil (@) ou um link público (id do share: deck, coleção, binder).
--   2. bloquear / desbloquear / meus_bloqueios / link_bloqueado: com conta. O
--      bloqueio vale nos aparelhos todos de quem bloqueou, e só pra ele.
--   3. Moderação no /admin: admin_denuncias (a fila), admin_denuncia_decide
--      (recusar, tirar o link do ar, suspender a conta) e
--      admin_denuncia_desfaz (volta atrás). Só responde pra is_admin.
--   4. O que sai do ar sai no BANCO: link tirado some da leitura pública do
--      `shares`, e conta suspensa perde o perfil público e os links, e não
--      publica de novo. A coleção particular dela continua funcionando.
--
-- PRIVACIDADE:
--   * As quatro tabelas são trancadas: RLS ligada, nenhuma policy, nenhum
--     grant. Só as funções daqui leem e escrevem.
--   * Link de coleção e de binder é anônimo (a 20260727c tirou o user_id da
--     leitura pública). Bloquear por um link desses NÃO conta de quem ele é: a
--     lista devolve só o título do link, sem o @ da pessoa.
--   * Quem foi denunciado ou bloqueado não é avisado, e só o admin vê quem
--     denunciou. Conta apagada leva os bloqueios e as denúncias contra ela; as
--     que ela FEZ ficam, sem dono.
--
-- LIMITES: 5 denúncias por minuto por IP, 300 por dia sem conta no site todo,
-- 100 abertas por alvo, uma aberta por pessoa e alvo; 500 bloqueios por conta.
--
-- ADITIVA. Aplicar ANTES do deploy do JS (sem ela os botões avisam que não deu)
-- ou depois: nada quebra. Pode aplicar duas vezes. Nenhuma função existente é
-- recriada: conta suspensa some do get_public_profile e do find_sellers porque
-- a linha dela sai da public_profiles.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- O resultado mostra uma linha por peça, com "ok" em todas.
--
-- Desfazer:
--   drop policy if exists "shares_moderacao" on public.shares;
--   drop trigger if exists barra_suspenso on public.shares;
--   drop trigger if exists barra_suspenso on public.public_profiles;
--   drop function if exists public.denunciar(text, text, text, text),
--     public.bloquear(text, text), public.desbloquear(uuid),
--     public.meus_bloqueios(), public.link_bloqueado(uuid),
--     public.admin_denuncias(), public.admin_denuncia_decide(text, text, text),
--     public.admin_denuncia_desfaz(text, uuid), public._barra_suspenso(),
--     public._fora_do_ar(uuid, uuid), public._alvo_publico(text, text);
--   drop table if exists public.denuncias, public.bloqueios,
--     public.shares_fora, public.contas_suspensas;
-- ============================================================================

-- ── 1) Tabelas (trancadas) ──────────────────────────────────────────────────
create table if not exists public.denuncias (
  id         bigint generated always as identity primary key,
  criada_em  timestamptz not null default now(),
  tipo       text not null check (tipo in ('perfil', 'link')),
  alvo       text not null,          -- o @ (sem arroba) ou o id do share
  alvo_uid   uuid not null references auth.users (id) on delete cascade,
  rotulo     text,                   -- o que estava escrito quando denunciaram
  motivo     text not null check (motivo in ('golpe', 'ofensivo', 'sexual', 'menor', 'falso', 'direitos', 'spam', 'outro')),
  detalhe    text check (length(detalhe) <= 500),
  autor_uid  uuid references auth.users (id) on delete set null,
  estado     text not null default 'aberta' check (estado in ('aberta', 'acatada', 'recusada')),
  acao       text check (acao in ('recusar', 'tirar', 'suspender')),
  fechada_em timestamptz
);
create index if not exists denuncias_abertas_idx on public.denuncias (tipo, alvo) where estado = 'aberta';
create index if not exists denuncias_alvo_idx on public.denuncias (alvo_uid);
create index if not exists denuncias_autor_idx on public.denuncias (autor_uid) where autor_uid is not null;
-- Uma denúncia aberta por pessoa e alvo: insistir atualiza a que já existe.
create unique index if not exists denuncias_uma_por_pessoa
  on public.denuncias (autor_uid, tipo, alvo) where estado = 'aberta' and autor_uid is not null;

create table if not exists public.bloqueios (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users (id) on delete cascade,
  alvo_uid  uuid not null references auth.users (id) on delete cascade,
  -- false = bloqueado por um link anônimo: a lista não pode dizer de quem é.
  publico   boolean not null,
  rotulo    text,
  origem    uuid,                    -- o share por onde o bloqueio entrou
  criado_em timestamptz not null default now(),
  -- Com `publico` na chave: bloquear um link anônimo e depois um perfil dá DUAS
  -- entradas. Numa só, a lista contaria que o link é daquela pessoa.
  unique (user_id, alvo_uid, publico)
);
create index if not exists bloqueios_alvo_idx on public.bloqueios (alvo_uid);

create table if not exists public.shares_fora (
  share_id uuid primary key references public.shares (id) on delete cascade,
  desde    timestamptz not null default now()
);
create table if not exists public.contas_suspensas (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rotulo  text,
  desde   timestamptz not null default now()
);

alter table public.denuncias        enable row level security;
alter table public.bloqueios        enable row level security;
alter table public.shares_fora      enable row level security;
alter table public.contas_suspensas enable row level security;
revoke all on public.denuncias, public.bloqueios, public.shares_fora, public.contas_suspensas
  from public, anon, authenticated;

-- ── 2) Fora do ar, no banco ─────────────────────────────────────────────────
create or replace function public._fora_do_ar(p_share uuid, p_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from shares_fora where share_id = p_share)
      or exists (select 1 from contas_suspensas where user_id = p_uid)
$$;
revoke all on function public._fora_do_ar(uuid, uuid) from public;
-- A policy abaixo roda com o papel de quem lê, então ele precisa do execute.
grant execute on function public._fora_do_ar(uuid, uuid) to anon, authenticated;

-- RESTRITIVA: soma-se à leitura pública que já existe, não a substitui. O dono
-- segue vendo o que é dele (senão o app diria que o deck sumiu).
drop policy if exists "shares_moderacao" on public.shares;
create policy "shares_moderacao" on public.shares as restrictive
  for select to anon, authenticated
  using (auth.uid() = user_id or not public._fora_do_ar(id, user_id));

-- Conta suspensa não publica. No perfil a gravação é descartada em silêncio (o
-- app republica sozinho a cada mudança na coleção, e um erro ali viraria alarme
-- na tela de quem só marcou uma carta); no link, que é um clique da pessoa, a
-- resposta diz o motivo.
create or replace function public._barra_suspenso()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from contas_suspensas where user_id = new.user_id) then
    if tg_table_name = 'public_profiles' then return null; end if;
    raise exception 'conta_suspensa' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public._barra_suspenso() from public, anon, authenticated;
drop trigger if exists barra_suspenso on public.public_profiles;
create trigger barra_suspenso before insert or update on public.public_profiles
  for each row execute function public._barra_suspenso();
drop trigger if exists barra_suspenso on public.shares;
create trigger barra_suspenso before insert or update on public.shares
  for each row execute function public._barra_suspenso();

-- ── 3) Quem é o dono do que está na tela ────────────────────────────────────
-- Só acha o que está público agora: perfil publicado ou link que existe.
-- `publico` = o autor já aparece com nome ali (perfil e deck assinado).
create or replace function public._alvo_publico(p_tipo text, p_alvo text)
returns table (uid uuid, alvo text, rotulo text, publico boolean, share uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  -- Fim de texto é \Z: o SQL Editor do Supabase parte o comando num cifrão
  -- colado em aspas (visto na 20260923a).
  if p_tipo = 'perfil' and p_alvo ~ '^[a-zA-Z0-9_]{3,24}\Z' then
    return query
      select p.user_id, p.handle::text, left('@' || p.handle, 80), true, null::uuid
      from public_profiles p where p.handle = lower(p_alvo) limit 1;
  elsif p_tipo = 'link' and p_alvo ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}\Z' then
    return query
      select s.user_id, s.id::text,
             case when s.kind = 'deck' and p.handle is not null then left('@' || p.handle, 80)
                  else left(coalesce(nullif(trim(s.title), ''), s.kind), 80) end,
             s.kind = 'deck' and p.handle is not null, s.id
      from shares s left join public_profiles p on p.user_id = s.user_id
      where s.id = p_alvo::uuid;
  end if;
end $$;
revoke all on function public._alvo_publico(text, text) from public, anon, authenticated;

-- ── 4) Denunciar ────────────────────────────────────────────────────────────
-- 'ok' | 'limite' | 'sumiu' (o alvo não existe mais) | 'proprio' | 'motivo'
create or replace function public.denunciar(p_tipo text, p_alvo text, p_motivo text, p_detalhe text default null)
returns text language plpgsql security definer set search_path = public as $$
declare a record; eu uuid := auth.uid(); txt text;
begin
  if p_motivo is null or p_motivo not in ('golpe', 'ofensivo', 'sexual', 'menor', 'falso', 'direitos', 'spam', 'outro') then
    return 'motivo';
  end if;
  if not _rate_ok('denuncia', 5) then return 'limite'; end if;
  select * into a from _alvo_publico(p_tipo, p_alvo);
  if a.uid is null then return 'sumiu'; end if;
  if a.uid = eu then return 'proprio'; end if;
  -- Quem escreve de IP em IP não pode encher o banco: teto por dia sem conta.
  if eu is null and (select count(*) from denuncias
                      where autor_uid is null and criada_em > now() - interval '1 day') >= 300 then
    return 'limite';
  end if;
  -- Alvo com cem denúncias abertas já está no topo da fila.
  if (select count(*) from denuncias d where d.tipo = p_tipo and d.alvo = a.alvo and d.estado = 'aberta') >= 100 then
    return 'ok';
  end if;
  txt := nullif(left(trim(coalesce(p_detalhe, '')), 500), '');
  insert into denuncias (tipo, alvo, alvo_uid, rotulo, motivo, detalhe, autor_uid)
  values (p_tipo, a.alvo, a.uid,
          case when p_tipo = 'perfil' then a.rotulo
               else (select left(concat_ws(' · ', s.kind, s.game, nullif(trim(s.title), '')), 160) from shares s where s.id = a.share) end,
          p_motivo, txt, eu)
  on conflict (autor_uid, tipo, alvo) where estado = 'aberta' and autor_uid is not null
  do update set motivo = excluded.motivo, detalhe = coalesce(excluded.detalhe, denuncias.detalhe), criada_em = now();
  return 'ok';
end $$;
revoke all on function public.denunciar(text, text, text, text) from public;
grant execute on function public.denunciar(text, text, text, text) to anon, authenticated;

-- ── 5) Bloquear ─────────────────────────────────────────────────────────────
-- A lista de quem está logado: { id, h: @ ou null, n: rótulo, em, s: [ids de
-- link] }. Os ids são os decks (que já são públicos na galeria) e o link por
-- onde o bloqueio entrou; os outros links da pessoa não aparecem aqui, porque
-- são "só pra quem tem o endereço" — pra esses existe a link_bloqueado.
create or replace function public.meus_bloqueios()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id,
           'h', case when b.publico then p.handle end,
           'n', case when b.publico then coalesce('@' || p.handle, b.rotulo) else b.rotulo end,
           'em', b.criado_em,
           's', (select coalesce(jsonb_agg(x.id), '[]'::jsonb) from (
                   select b.origem as id where b.origem is not null
                   union
                   select s.id from shares s where b.publico and s.user_id = b.alvo_uid and s.kind = 'deck') x)
         ) order by b.criado_em desc), '[]'::jsonb)
  from bloqueios b left join public_profiles p on p.user_id = b.alvo_uid
  where b.user_id = auth.uid()
$$;
revoke all on function public.meus_bloqueios() from public, anon;
grant execute on function public.meus_bloqueios() to authenticated;

-- Devolve a lista nova; null = não deu (sem conta, alvo sumiu, é você mesmo).
create or replace function public.bloquear(p_tipo text, p_alvo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a record; eu uuid := auth.uid();
begin
  if eu is null then return null; end if;
  select * into a from _alvo_publico(p_tipo, p_alvo);
  if a.uid is null or a.uid = eu then return null; end if;
  if (select count(*) from bloqueios where user_id = eu) >= 500 then return null; end if;
  insert into bloqueios (user_id, alvo_uid, publico, rotulo, origem)
  values (eu, a.uid, a.publico, a.rotulo, a.share)
  on conflict (user_id, alvo_uid, publico) do update
    set rotulo = excluded.rotulo, origem = coalesce(excluded.origem, bloqueios.origem);
  return meus_bloqueios();
end $$;
revoke all on function public.bloquear(text, text) from public, anon;
grant execute on function public.bloquear(text, text) to authenticated;

create or replace function public.desbloquear(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return null; end if;
  delete from bloqueios where id = p_id and user_id = auth.uid();
  return meus_bloqueios();
end $$;
revoke all on function public.desbloquear(uuid) from public, anon;
grant execute on function public.desbloquear(uuid) to authenticated;

-- O dono deste link está bloqueado por mim? Devolve o id do bloqueio (é o que
-- o botão "Desbloquear" usa) ou null.
create or replace function public.link_bloqueado(p_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select b.id from shares s join bloqueios b on b.alvo_uid = s.user_id
  where s.id = p_id and b.user_id = auth.uid() limit 1
$$;
revoke all on function public.link_bloqueado(uuid) from public, anon;
grant execute on function public.link_bloqueado(uuid) to authenticated;

-- ── 6) Moderação (/admin › Usuários › Denúncias) ────────────────────────────
create or replace function public.admin_denuncias()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not _is_admin() then return null; end if;
  return jsonb_build_object(
    'abertas', (select coalesce(jsonb_agg(row_to_json(x) order by x.grave desc, x.n desc, x.ultima desc), '[]'::jsonb) from (
      select d.tipo, d.alvo, max(d.rotulo) as rotulo, count(*)::int as n,
             count(d.autor_uid)::int as com_conta, min(d.criada_em) as primeira, max(d.criada_em) as ultima,
             bool_or(d.motivo in ('menor', 'sexual')) as grave,
             (select jsonb_object_agg(m.motivo, m.c) from (
                select e.motivo, count(*)::int as c from denuncias e
                where e.tipo = d.tipo and e.alvo = d.alvo and e.estado = 'aberta' group by 1) m) as motivos,
             (select coalesce(jsonb_agg(t.detalhe), '[]'::jsonb) from (
                select e.detalhe from denuncias e
                where e.tipo = d.tipo and e.alvo = d.alvo and e.estado = 'aberta' and e.detalhe is not null
                order by e.criada_em desc limit 10) t) as detalhes,
             (select '@' || p.handle from profiles p where p.user_id = d.alvo_uid) as dono
      from denuncias d where d.estado = 'aberta'
      group by d.tipo, d.alvo, d.alvo_uid
      order by bool_or(d.motivo in ('menor', 'sexual')) desc, count(*) desc, max(d.criada_em) desc limit 100) x),
    'fechadas', (select coalesce(jsonb_agg(row_to_json(x) order by x.quando desc), '[]'::jsonb) from (
      select d.tipo, d.alvo, max(d.rotulo) as rotulo, d.estado, d.acao, d.fechada_em as quando, count(*)::int as n
      from denuncias d where d.estado <> 'aberta'
      group by d.tipo, d.alvo, d.estado, d.acao, d.fechada_em order by d.fechada_em desc limit 50) x),
    'suspensas', (select coalesce(jsonb_agg(row_to_json(x) order by x.desde desc), '[]'::jsonb) from (
      select c.user_id as id, coalesce('@' || p.handle, c.rotulo) as rotulo, c.desde
      from contas_suspensas c left join profiles p on p.user_id = c.user_id order by c.desde desc limit 100) x),
    'fora', (select coalesce(jsonb_agg(row_to_json(x) order by x.desde desc), '[]'::jsonb) from (
      select f.share_id as id, concat_ws(' · ', s.kind, s.game, nullif(trim(s.title), '')) as rotulo, f.desde
      from shares_fora f join shares s on s.id = f.share_id order by f.desde desc limit 100) x)
  );
end $$;
revoke all on function public.admin_denuncias() from public, anon;
grant execute on function public.admin_denuncias() to authenticated;

-- Decide o alvo inteiro (todas as denúncias abertas dele de uma vez).
-- recusar = nada muda; tirar = só aquele link; suspender = a conta toda.
create or replace function public.admin_denuncia_decide(p_tipo text, p_alvo text, p_acao text)
returns boolean language plpgsql security definer set search_path = public as $$
declare dono uuid; agora timestamptz := now();
begin
  if not _is_admin() then return null; end if;
  if p_acao is null or p_acao not in ('recusar', 'tirar', 'suspender') or (p_acao = 'tirar' and p_tipo is distinct from 'link') then return false; end if;
  select alvo_uid into dono from denuncias where tipo = p_tipo and alvo = p_alvo and estado = 'aberta' limit 1;
  if dono is null then return false; end if;
  if p_acao = 'tirar' then
    insert into shares_fora (share_id) select id from shares where id = p_alvo::uuid on conflict do nothing;
  elsif p_acao = 'suspender' then
    -- Conta de admin não se suspende por aqui (clique errado na própria).
    if exists (select 1 from profiles where user_id = dono and is_admin) then return false; end if;
    insert into contas_suspensas (user_id, rotulo)
    values (dono, (select '@' || handle from profiles where user_id = dono)) on conflict do nothing;
    delete from public_profiles where user_id = dono;
  end if;
  update denuncias set estado = case when p_acao = 'recusar' then 'recusada' else 'acatada' end,
                       acao = p_acao, fechada_em = agora
   where estado = 'aberta'
     and ((tipo = p_tipo and alvo = p_alvo) or (p_acao = 'suspender' and alvo_uid = dono));
  return true;
end $$;
revoke all on function public.admin_denuncia_decide(text, text, text) from public, anon;
grant execute on function public.admin_denuncia_decide(text, text, text) to authenticated;

-- Volta atrás. O link reaparece na hora; o perfil da conta volta quando a
-- pessoa abrir o site (é o navegador dela que publica).
create or replace function public.admin_denuncia_desfaz(p_que text, p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not _is_admin() then return null; end if;
  if p_que = 'link' then delete from shares_fora where share_id = p_id;
  elsif p_que = 'conta' then delete from contas_suspensas where user_id = p_id;
  else return false; end if;
  return found;
end $$;
revoke all on function public.admin_denuncia_desfaz(text, uuid) from public, anon;
grant execute on function public.admin_denuncia_desfaz(text, uuid) to authenticated;

notify pgrst, 'reload schema';

-- ── Conferência: tem de vir "ok" em todas as linhas ─────────────────────────
select peca, case when certo then 'ok' else 'FALTA' end as situacao from (values
  ('quatro tabelas trancadas', (select count(*) = 4 from pg_class c where c.oid in ('public.denuncias'::regclass, 'public.bloqueios'::regclass, 'public.shares_fora'::regclass, 'public.contas_suspensas'::regclass) and c.relrowsecurity
      and not has_table_privilege('anon', c.oid, 'select') and not has_table_privilege('authenticated', c.oid, 'select'))),
  ('denunciar aberta a visitante', has_function_privilege('anon', 'public.denunciar(text,text,text,text)', 'execute')),
  ('bloquear só com conta', has_function_privilege('authenticated', 'public.bloquear(text,text)', 'execute') and not has_function_privilege('anon', 'public.bloquear(text,text)', 'execute')),
  ('moderação só com conta', not has_function_privilege('anon', 'public.admin_denuncias()', 'execute') and not has_function_privilege('anon', 'public.admin_denuncia_decide(text,text,text)', 'execute')),
  ('leitura pública do shares filtrada', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'shares' and policyname = 'shares_moderacao' and permissive = 'RESTRICTIVE')),
  ('leitura pública do shares de pé', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'shares' and cmd in ('SELECT', 'ALL') and permissive = 'PERMISSIVE')),
  ('publicação barrada nas duas tabelas', (select count(*) = 2 from pg_trigger where tgname = 'barra_suspenso' and not tgisinternal))
) as v (peca, certo);

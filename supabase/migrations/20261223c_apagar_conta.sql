-- ============================================================================
-- 20261223c — apagar a conta apaga TUDO que é dela
--
-- POR QUE: a delete_account só existia em produção e apagava três coisas:
-- links, coleções e o usuário. Quem tem vínculo com auth.users saía junto, mas
-- a `community_prices` (os preços que a pessoa anota) nasceu sem vínculo: os
-- pontos ficavam no banco, com o id de uma conta que não existe mais. A
-- política de privacidade promete que sai tudo, e as lojas de app conferem.
--
-- O QUE FAZ:
--   1. apaga o que sobrou de contas JÁ apagadas (linhas cujo dono não existe);
--   2. nas seis tabelas com dono, garante o vínculo que apaga junto com a
--      conta. Quem já tem fica como está. Vale pra qualquer caminho: o botão
--      do site, o painel do Supabase (é por ele que se atende um pedido por
--      e-mail) e o segundo aparelho que ainda tenta gravar depois;
--   3. versiona a delete_account, agora apagando tabela por tabela.
--
-- APAGA DADO (só o do item 1). Pra ver antes quantas linhas são:
--   select count(*) from public.community_prices c
--    where not exists (select 1 from auth.users u where u.id = c.user_id);
--
-- Sem ordem com o JS: o botão chama a mesma função. Pode aplicar duas vezes.
-- REGRA de sempre: nenhum cifrão dentro de corpo de função.
--
-- Fora daqui, de propósito: `events` perde a conta pelo trigger da 20261009b;
-- as denúncias que a pessoa fez ficam sem autor (20261223a).
--
-- Desfazer a função (os vínculos podem ficar):
--   create or replace function public.delete_account() returns void
--   language sql security definer set search_path to 'public' as 'delete from
--   public.shares where user_id = auth.uid(); delete from public.collections
--   where user_id = auth.uid(); delete from auth.users where id = auth.uid();';
-- ============================================================================

-- ── 1 e 2) Sobras e vínculos ────────────────────────────────────────────────
do $$
declare
  tab text;
  velho text;
begin
  foreach tab in array array['community_prices', 'public_profiles', 'profiles', 'push_subs', 'shares', 'collections'] loop
    if exists (select 1 from pg_constraint
                where conrelid = format('public.%I', tab)::regclass and contype = 'f'
                  and confrelid = 'auth.users'::regclass and confdeltype = 'c') then
      continue;
    end if;
    -- Vínculo que existe mas SEGURA a exclusão em vez de acompanhar.
    for velho in select conname from pg_constraint
                  where conrelid = format('public.%I', tab)::regclass and contype = 'f'
                    and confrelid = 'auth.users'::regclass loop
      execute format('alter table public.%I drop constraint %I', tab, velho);
    end loop;
    execute format('delete from public.%I t where t.user_id is not null
      and not exists (select 1 from auth.users u where u.id = t.user_id)', tab);
    execute format('alter table public.%I add constraint %I foreign key (user_id)
      references auth.users (id) on delete cascade', tab, tab || '_dono_fkey');
  end loop;
end $$;

-- ── 3) A função ─────────────────────────────────────────────────────────────
create or replace function public.delete_account()
returns void language plpgsql security definer set search_path = public as $$
declare
  eu uuid := auth.uid();
begin
  if eu is null then raise exception 'sem conta' using errcode = '28000'; end if;
  delete from community_prices where user_id = eu;
  delete from public_profiles where user_id = eu;
  delete from profiles where user_id = eu;
  delete from push_subs where user_id = eu;
  delete from shares where user_id = eu;
  delete from collections where user_id = eu;
  delete from auth.users where id = eu;
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

notify pgrst, 'reload schema';

-- ── Conferência: 8 linhas, todas "ok" ───────────────────────────────────────
select t.tab as item,
       case when exists (select 1 from pg_constraint
                          where conrelid = format('public.%I', t.tab)::regclass and contype = 'f'
                            and confrelid = 'auth.users'::regclass and confdeltype = 'c')
            then 'ok' else 'FALTA o vínculo' end as situacao
  from unnest(array['community_prices', 'public_profiles', 'profiles', 'push_subs', 'shares', 'collections']) as t(tab)
union all
select 'função fechada pra visitante',
       case when not has_function_privilege('anon', 'public.delete_account()', 'execute')
             and has_function_privilege('authenticated', 'public.delete_account()', 'execute')
            then 'ok' else 'REVISAR permissão' end
union all
select 'preços sem dono',
       case when not exists (select 1 from public.community_prices c
                              where not exists (select 1 from auth.users u where u.id = c.user_id))
            then 'ok' else 'AINDA HÁ' end;

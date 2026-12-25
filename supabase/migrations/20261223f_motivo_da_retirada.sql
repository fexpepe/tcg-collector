-- 20261223f — a pessoa fica sabendo por que saiu do ar
--
-- A 20261223a tira um link do ar ou suspende a conta, e quem publicou não era
-- avisado de nada: o dono continua vendo o que é dele, então parecia tudo bem. A
-- Lei 15.211/2025 (art. 30) pede o aviso, o motivo e um caminho para recorrer.
--
-- O motivo é escolhido por quem decide, no /admin (o mais denunciado vem
-- marcado). Sem motivo não há aviso: é a saída para o caso em que avisar
-- atrapalha uma investigação, e é como ficam as decisões anteriores a esta.
--
-- Pode aplicar duas vezes. Aplicar ANTES de publicar o site: o /admin novo manda
-- o p_motivo, e o de antes segue funcionando (o parâmetro tem padrão). Nenhuma
-- linha existente muda.
--
-- Para desfazer: drop function public.minha_moderacao(); drop function
-- public.admin_denuncia_decide(text, text, text, text); e recriar a de três
-- parâmetros da 20261223a. As colunas podem ficar.

alter table public.shares_fora      add column if not exists motivo text;
alter table public.contas_suspensas add column if not exists motivo text;

-- Duas versões da função deixariam o PostgREST sem saber qual chamar.
drop function if exists public.admin_denuncia_decide(text, text, text);

-- A mesma da 20261223a, com o motivo gravado junto da decisão.
create or replace function public.admin_denuncia_decide(p_tipo text, p_alvo text, p_acao text, p_motivo text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare dono uuid; agora timestamptz := now();
begin
  if not _is_admin() then return null; end if;
  if p_acao is null or p_acao not in ('recusar', 'tirar', 'suspender') or (p_acao = 'tirar' and p_tipo is distinct from 'link') then return false; end if;
  if p_motivo is not null and p_motivo not in ('golpe', 'ofensivo', 'sexual', 'menor', 'falso', 'direitos', 'spam', 'outro') then return false; end if;
  select alvo_uid into dono from denuncias where tipo = p_tipo and alvo = p_alvo and estado = 'aberta' limit 1;
  if dono is null then return false; end if;
  if p_acao = 'tirar' then
    insert into shares_fora (share_id, motivo) select id, p_motivo from shares where id = p_alvo::uuid on conflict do nothing;
  elsif p_acao = 'suspender' then
    -- Conta de admin não se suspende por aqui (clique errado na própria).
    if exists (select 1 from profiles where user_id = dono and is_admin) then return false; end if;
    insert into contas_suspensas (user_id, rotulo, motivo)
    values (dono, (select '@' || handle from profiles where user_id = dono), p_motivo) on conflict do nothing;
    delete from public_profiles where user_id = dono;
  end if;
  update denuncias set estado = case when p_acao = 'recusar' then 'recusada' else 'acatada' end,
                       acao = p_acao, fechada_em = agora
   where estado = 'aberta'
     and ((tipo = p_tipo and alvo = p_alvo) or (p_acao = 'suspender' and alvo_uid = dono));
  return true;
end $$;
revoke all on function public.admin_denuncia_decide(text, text, text, text) from public, anon;
grant execute on function public.admin_denuncia_decide(text, text, text, text) to authenticated;

-- O que está fora do ar DE QUEM PERGUNTA: { conta: { desde, motivo } ou null,
-- links: [{ id, kind, titulo, desde, motivo }] }. Não diz que houve denúncia,
-- nem quantas, nem de quem.
create or replace function public.minha_moderacao()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'conta', (select jsonb_build_object('desde', c.desde, 'motivo', c.motivo)
              from contas_suspensas c where c.user_id = auth.uid() and c.motivo is not null),
    'links', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'titulo', s.title, 'desde', f.desde, 'motivo', f.motivo) order by f.desde desc), '[]'::jsonb)
              from shares_fora f join shares s on s.id = f.share_id
              where s.user_id = auth.uid() and f.motivo is not null))
$$;
revoke all on function public.minha_moderacao() from public, anon;
grant execute on function public.minha_moderacao() to authenticated;

notify pgrst, 'reload schema';

-- ── Conferência: tem de vir "ok" em todas as linhas ─────────────────────────
select peca, case when certo then 'ok' else 'FALTA' end as situacao from (values
  ('motivo nas duas tabelas', (select count(*) = 2 from information_schema.columns where table_schema = 'public' and table_name in ('shares_fora', 'contas_suspensas') and column_name = 'motivo')),
  ('as tabelas seguem trancadas', not has_table_privilege('authenticated', 'public.shares_fora', 'select') and not has_table_privilege('authenticated', 'public.contas_suspensas', 'select')),
  ('uma versão só da decisão', (select count(*) = 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'admin_denuncia_decide')),
  ('decidir só com conta', has_function_privilege('authenticated', 'public.admin_denuncia_decide(text,text,text,text)', 'execute') and not has_function_privilege('anon', 'public.admin_denuncia_decide(text,text,text,text)', 'execute')),
  ('aviso só com conta', has_function_privilege('authenticated', 'public.minha_moderacao()', 'execute') and not has_function_privilege('anon', 'public.minha_moderacao()', 'execute'))
) as v (peca, certo);

-- ============================================================================
-- 20261223b — Papel `sleevu_copia`: o acesso SÓ-LEITURA da cópia de segurança
--
-- POR QUE: o plano gratuito do Supabase não faz cópia do banco. A rotina
-- `.github/workflows/copia-banco.yml` faz uma por dia, e precisa entrar no
-- banco. Com a senha do `postgres` nos secrets do GitHub, um vazamento daria
-- poder de apagar tudo. Este papel só lê, e só o que a cópia usa.
--
-- O QUE ELE PODE: ler as tabelas do `public` e duas do `auth` (`users` e
-- `identities`, que são as contas). Sessões e tokens de acesso ficam de fora.
-- BYPASSRLS porque a cópia precisa de todas as linhas, não só as "do dono".
-- Não grava, não apaga, não altera.
--
-- TABELA NOVA no `public`, criada pelo SQL Editor, já nasce legível por ele
-- (o `alter default privileges` lá embaixo). Sem isso, a primeira migração que
-- criasse uma tabela derrubaria a cópia da noite.
--
-- A SENHA é sorteada aqui e aparece UMA VEZ, no resultado. Ela vai pro secret
-- `COPIA_DB_SENHA` do GitHub e pra mais lugar nenhum. Aplicar de novo sorteia
-- outra (é assim que se troca), e aí o secret tem de ser trocado junto.
--
-- Aplicar no SQL Editor do Supabase (projeto dlnalopazitfdgnmdguu), colando o
-- arquivo INTEIRO (o botão "Copy raw file" do GitHub):
--   https://supabase.com/dashboard/project/dlnalopazitfdgnmdguu/sql/new
-- Passo a passo completo: docs/COPIA-BANCO.md
--
-- Desfazer (a cópia para de funcionar; nada mais depende dele):
--   alter default privileges in schema public revoke select on tables from sleevu_copia;
--   alter default privileges in schema public revoke select on sequences from sleevu_copia;
--   drop owned by sleevu_copia;
--   drop role sleevu_copia;
-- ============================================================================

do $$
declare
  v_senha text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from pg_roles where rolname = 'sleevu_copia') then
    create role sleevu_copia with login bypassrls connection limit 4;
  end if;
  execute format('alter role sleevu_copia with login password %L', v_senha);
  perform set_config('sleevu.senha_copia', v_senha, false);
end $$;

-- Segunda tranca: mesmo que um dia alguém dê a ele permissão de gravar.
alter role sleevu_copia set default_transaction_read_only = on;

grant usage on schema public to sleevu_copia;
grant select on all tables in schema public to sleevu_copia;
grant select on all sequences in schema public to sleevu_copia;
alter default privileges in schema public grant select on tables to sleevu_copia;
alter default privileges in schema public grant select on sequences to sleevu_copia;

grant usage on schema auth to sleevu_copia;
grant select on auth.users, auth.identities to sleevu_copia;

-- Confere antes de mostrar a senha: `grant` sem direito de repassar só avisa,
-- não falha, e a cópia quebraria só de madrugada.
do $$
begin
  if not has_schema_privilege('sleevu_copia', 'auth', 'usage')
     or not has_table_privilege('sleevu_copia', 'auth.users', 'select')
     or not has_table_privilege('sleevu_copia', 'auth.identities', 'select') then
    raise exception 'O papel sleevu_copia ficou sem ler as contas (auth): nada foi aplicado';
  end if;
  if has_table_privilege('sleevu_copia', 'auth.users', 'insert, update, delete')
     or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relkind in ('r', 'p')
                  and has_table_privilege('sleevu_copia', c.oid, 'insert, update, delete, truncate')) then
    raise exception 'O papel sleevu_copia ficou podendo gravar: nada foi aplicado';
  end if;
end $$;

select 'COPIA_DB_SENHA' as nome_do_secret, current_setting('sleevu.senha_copia') as valor;

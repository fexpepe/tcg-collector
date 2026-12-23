#!/usr/bin/env bash
# Restaura uma cópia do banco (docs/COPIA-BANCO.md).
#
# É o MESMO arquivo nos três usos, de propósito: o que a rotina testa toda
# noite é o que vai rodar no dia do desastre. Ele viaja dentro da cópia.
#
#   restaura.sh <pasta da cópia aberta> teste          banco descartável
#   restaura.sh <pasta da cópia aberta> projeto-novo   Supabase recém-criado
#
# Conexão pelas variáveis do Postgres (PGHOST, PGPORT, PGUSER, PGPASSWORD,
# PGDATABASE). Nunca apontar pro banco de produção com dados.
set -euo pipefail
PASTA="${1:?falta a pasta da cópia}"
MODO="${2:?falta o modo: teste ou projeto-novo}"
export PGDATABASE="${PGDATABASE:-postgres}"
LISTA="$(mktemp)"
trap 'rm -f "$LISTA"' EXIT

sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
carrega() { pg_restore --exit-on-error --no-owner -d "$PGDATABASE" "$@"; }

# Banco com coleção dentro não é lugar de restaurar por cima.
if [ "$(sql -At -c "select to_regclass('public.collections') is not null")" = "t" ]; then
  echo "Este banco já tem a tabela collections: restaurar só em banco vazio." >&2
  exit 1
fi

# As permissões da cópia citam o papel que a fez. Sem senha aqui: quem liga o
# login é a 20261223b.
sql -c "do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'sleevu_copia') then create role sleevu_copia nologin; end if;
end \$\$;"

# As extensões que a origem tinha. Sem parar no erro: algumas são da plataforma
# e já vêm ligadas; se faltar uma que o site usa, a tabela dela reclama no 2.
psql -X -q < "$PASTA/extensoes.sql" >/dev/null 2>&1 || true

# 1) As contas primeiro: as tabelas do site apontam pra elas. Num Supabase novo
#    o esquema `auth` é da plataforma e já existe: entra só o dado, e só nas
#    colunas que a cópia tem (as outras ficam com o padrão delas). No banco de
#    teste, uma versão mínima basta pra provar que toda linha abre.
if [ "$MODO" = "teste" ]; then
  sql -c "set client_min_messages = error;
    drop table if exists auth.identities, auth.users cascade;
    create table auth.users (id uuid primary key, email text, created_at timestamptz);
    create table auth.identities (id uuid primary key, user_id uuid not null references auth.users (id), provider text not null);"
elif [ "$MODO" != "projeto-novo" ]; then
  echo "Modo desconhecido: $MODO" >&2
  exit 1
fi
{
  echo "create temp table _contas (tabela text, linha jsonb);"
  echo "\\copy _contas from '$PASTA/contas.tsv'"
  cat <<'SQL'
do $$
declare
  t text;
  colunas text;
begin
  foreach t in array array['users', 'identities'] loop
    select string_agg(quote_ident(a.attname), ', ') into colunas
    from pg_attribute a
    where a.attrelid = ('auth.' || t)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
      and a.attname in (select jsonb_object_keys(c.linha) from _contas c where c.tabela = t);
    if colunas is not null then
      execute format('insert into auth.%I (%s) select %s from _contas c, jsonb_populate_record(null::auth.%I, c.linha) r where c.tabela = %L',
                     t, colunas, colunas, t, t);
    end if;
  end loop;
end $$;
SQL
} | sql

# 2) O site inteiro: tabelas, dados, funções, políticas e permissões.
#
#    ANTES, tira o padrão do projeto novo, em que toda tabela criada no
#    `public` nasce liberada pra visitante. A cópia só diz quem PODE, nunca
#    quem não pode: sem isto, tabela fechada voltava ABERTA (o ensaio pegou em
#    23/12/2026). O padrão da origem volta no fim, junto com as permissões.
sql -c "alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
  alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
  alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;"
# O esquema `public` já existe no destino. E os padrões do `supabase_admin`
# são da plataforma: o `postgres` não mexe neles.
pg_restore -l "$PASTA/publico.dump" \
  | grep -vE ' (SCHEMA - public|COMMENT - SCHEMA public|ACL - SCHEMA public) ?| DEFAULT ACL .* supabase_admin$' > "$LISTA"
carrega -L "$LISTA" "$PASTA/publico.dump"

# 3) Os gatilhos das contas, agora que as funções existem.
sql < "$PASTA/gatilhos.sql"
echo "Restaurado."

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

# 1) As contas primeiro: as tabelas do site apontam pra elas. O gatilho de
#    conta apagada fica pro fim, porque chama uma função que ainda não existe.
if [ "$MODO" = "teste" ]; then
  sql -c "set client_min_messages = error; drop table if exists auth.identities, auth.users cascade;"
  pg_restore -l "$PASTA/contas.dump" | grep -vE ' (TRIGGER|ACL) ' > "$LISTA"
  carrega --no-acl -L "$LISTA" "$PASTA/contas.dump"
elif [ "$MODO" = "projeto-novo" ]; then
  # Num Supabase novo o esquema `auth` é da plataforma: entra só o dado.
  carrega --data-only "$PASTA/contas.dump"
else
  echo "Modo desconhecido: $MODO" >&2
  exit 1
fi

# 2) O site inteiro: tabelas, dados, funções, políticas e permissões. O esquema
#    `public` e os padrões dele já existem no destino.
pg_restore -l "$PASTA/publico.dump" \
  | grep -vE ' (SCHEMA - public|COMMENT - SCHEMA public|ACL - SCHEMA public|DEFAULT ACL) ?' > "$LISTA"
carrega -L "$LISTA" "$PASTA/publico.dump"

# 3) Os gatilhos das contas, agora que as funções existem.
pg_restore -l "$PASTA/contas.dump" | grep ' TRIGGER ' > "$LISTA" || true
if [ -s "$LISTA" ]; then carrega -L "$LISTA" "$PASTA/contas.dump"; fi
echo "Restaurado."

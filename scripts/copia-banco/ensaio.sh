#!/usr/bin/env bash
# Ensaio da cópia de ponta a ponta, num Supabase de mentira (CLI oficial):
# aplica a migração do papel, copia, destranca com uma chave jogada fora,
# restaura num Supabase NOVO e confere. Sem secret nenhum: roda em PR.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../.." && pwd)"
D="$(mktemp -d)"
IMAGEM="$(sed -n 's/^IMAGEM_17="\([^"]*\)".*/\1/p' "$AQUI/copia.sh")"
SEM="realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor"
cd "$D"
sb() { npx --yes supabase@3.8.0 "$@"; }
# Como `postgres`, que é o papel do SQL Editor: não é superusuário.
pg() { docker run --rm -i --network host -e PGHOST=127.0.0.1 -e PGPORT=54322 -e PGUSER="${U:-postgres}" \
  -e PGPASSWORD="${S:-postgres}" -e PGDATABASE=postgres -v "$D:/d" --entrypoint "${P:-psql}" "$IMAGEM" "$@"; }
certo() { echo "  ok: $1"; }
falhou() { echo "::error::Ensaio da cópia: $1"; exit 1; }

echo "== Supabase de mentira"
sb init --yes >/dev/null 2>&1 || sb init >/dev/null
sb start -x "$SEM" >/dev/null
pg -X -q -v ON_ERROR_STOP=1 < "$AQUI/ensaio.sql"
SENHA="$(pg -X -q -At -F' ' -v ON_ERROR_STOP=1 < "$RAIZ/supabase/migrations/20261223b_papel_copia.sql" | awk '$1 == "COPIA_DB_SENHA" { print $2 }')"
[ "${#SENHA}" -eq 64 ] || falhou "a migração não devolveu a senha"
OUTRA="$(pg -X -q -At -F' ' -v ON_ERROR_STOP=1 < "$RAIZ/supabase/migrations/20261223b_papel_copia.sql" | awk '$1 == "COPIA_DB_SENHA" { print $2 }')"
[ -n "$OUTRA" ] && [ "$OUTRA" != "$SENHA" ] || falhou "aplicar de novo devia trocar a senha"
SENHA="$OUTRA"
certo "a migração aplica como postgres, duas vezes, e troca a senha"

echo "== O papel só lê"
como() { U=sleevu_copia S="$SENHA" pg -X -q -At -v ON_ERROR_STOP=1 -c "$1" >/dev/null 2>&1; }
como "select count(*) from public.collections" || falhou "o papel não lê as coleções"
for c in "delete from public.collections" "update public.profiles set is_admin = true" "insert into public.vazia values (1)" \
         "set default_transaction_read_only = off; delete from public.collections" \
         "set transaction read write; truncate public.collections" "drop table public.vazia" \
         "delete from auth.users" "select * from auth.users" "select * from auth.refresh_tokens" "select * from auth.sessions" \
         "set role postgres" "create table public.x (i int)"; do
  if como "$c"; then falhou "o papel conseguiu: $c"; fi
done
como "select 1 / (count(*) = 100)::int from copia.contas()" || falhou "o papel não lê as contas"
como "select 1 / (count(*) = 0)::int from copia.contas() where linha::text like '%codigo-de-login%'" || falhou "a cópia leva código de login"
certo "lê coleções e contas; não grava, não apaga e não vê sessão nem código de login"
pg -X -q -v ON_ERROR_STOP=1 -c "create table public.criada_depois as select 1 as x"
como "select * from public.criada_depois" || falhou "tabela criada depois não nasce legível"
certo "tabela criada depois da migração já entra na cópia"

PERMISSOES="select * from (
  select c.relname || ' ' || coalesce(a.grantee::regrole::text, '-') || ' ' || a.privilege_type
    from pg_class c, aclexplode(c.relacl) a where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'S')
  union all select p.proname || ' ' || a.grantee::regrole::text || ' ' || a.privilege_type
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.pronamespace = 'public'::regnamespace
  union all select 'padrão ' || d.defaclobjtype::text || ' ' || a.grantee::regrole::text || ' ' || a.privilege_type
    from pg_default_acl d, aclexplode(d.defaclacl) a where d.defaclnamespace = 'public'::regnamespace and d.defaclrole = 'postgres'::regrole
  ) t(x) order by x collate \"C\""
P=psql pg -X -At -v ON_ERROR_STOP=1 -c "$PERMISSOES" > "$D/permissoes.txt"
[ "$(wc -l < "$D/permissoes.txt")" -gt 30 ] || falhou "a lista de permissões saiu curta demais"

echo "== A cópia"
age-keygen -o "$D/chave.txt" 2>/dev/null
export COPIA_ENSAIO=1 PGHOST=127.0.0.1 PGPORT=54322 PGUSER=sleevu_copia PGPASSWORD="$SENHA" PGSSLMODE=disable
export COPIA_AGE_PUBLICA="$(age-keygen -y "$D/chave.txt")" COPIA_SAIDA="$D/copia.age"
bash "$AQUI/copia.sh" | tee "$D/log.txt"
grep -qE "pessoa_?[0-9]|example\.com|$SENHA" "$D/log.txt" && falhou "o log mostrou dado de gente"
grep -aqE "pessoa_?1|example\.com" "$D/copia.age" && falhou "o arquivo saiu aberto"
certo "arquivo trancado e log sem dado de ninguém"

echo "== Falha fica muda e vermelha"
if PGPASSWORD=errada COPIA_SAIDA="$D/ruim.age" bash "$AQUI/copia.sh" > "$D/erro.txt" 2>&1; then falhou "senha errada passou"; fi
grep -q "etapa: entrar no banco" "$D/erro.txt" || falhou "a falha não disse a etapa"
[ ! -e "$D/ruim.age" ] || falhou "a falha deixou arquivo"
pg -X -q -v ON_ERROR_STOP=1 -c "create table public.guarda as table public.profiles; delete from public.profiles"
if COPIA_SAIDA="$D/ruim.age" bash "$AQUI/copia.sh" > "$D/erro.txt" 2>&1; then falhou "banco sem perfis passou"; fi
grep -q "Voltou vazia: public.profiles" "$D/erro.txt" || falhou "não avisou da tabela vazia"
pg -X -q -v ON_ERROR_STOP=1 -c "insert into public.profiles select * from public.guarda; drop table public.guarda"
certo "senha errada e tabela essencial vazia derrubam a rotina"

echo "== Desastre: Supabase novo"
mkdir "$D/aberta"
age -d -i "$D/chave.txt" "$D/copia.age" | tar -xz -C "$D/aberta"
chmod -R a+rX "$D" # o contêiner lê como outro usuário; é dado inventado
sb stop --no-backup >/dev/null
sb start -x "$SEM" >/dev/null
P=bash pg /d/aberta/restaura.sh /d/aberta projeto-novo
pg -X -At -v ON_ERROR_STOP=1 < "$AQUI/contagem.sql" > "$D/novo.tsv"
grep -v '^auth' "$D/aberta/contagem.tsv" | diff - "$D/novo.tsv" || falhou "o projeto novo não ficou igual à cópia"
q() { pg -X -At -v ON_ERROR_STOP=1 -c "$1"; }
# Quem pode o quê, objeto por objeto e no padrão pros próximos: tem de voltar
# IGUAL. O dono do padrão é o `postgres`; o do `supabase_admin` é da plataforma.
q "$PERMISSOES" > "$D/permissoes-novo.txt"
diff "$D/permissoes.txt" "$D/permissoes-novo.txt" || falhou "as permissões não voltaram iguais"
[ "$(q "select count(*) from public.collections where n = 2 and data #>> '{c,1}' = E'linha\nnova'")" = 100 ] || falhou "o conteúdo das coleções mudou"
[ "$(q "select count(*) from auth.users u join auth.identities i on i.user_id = u.id and i.email = u.email where u.recovery_token = ''")" = 50 ] || falhou "as contas não voltaram inteiras"
[ "$(q "select to_regclass('public.perfil_parecido') is not null")" = t ] || falhou "o índice que usa extensão não voltou"
[ "$(q "select count(*) from public.events")" = 0 ] || falhou "a medição bruta veio junto"
[ "$(q "select count(*) from pg_policies where schemaname = 'public'")" = 1 ] || falhou "a política não voltou"
[ "$(q "select relrowsecurity from pg_class where oid = 'public.shares'::regclass")" = t ] || falhou "a RLS não voltou"
[ "$(q "select has_table_privilege('anon', 'public.events', 'select')")" = f ] || falhou "tabela fechada voltou aberta"
[ "$(q "select has_function_privilege('anon', 'public.sem_conta()', 'execute')")" = f ] || falhou "função fechada voltou aberta"
q "insert into public.shares (data) values ('{}')" >/dev/null || falhou "a sequência voltou atrasada"
q "insert into public.events (uid, name) select id, 'x' from auth.users limit 1; delete from auth.users where id = (select uid from public.events)" >/dev/null
[ "$(q "select count(*) from public.events where uid is null")" = 1 ] || falhou "o gatilho das contas não voltou"
if P=bash pg /d/aberta/restaura.sh /d/aberta projeto-novo >/dev/null 2>&1; then falhou "restaurou por cima de banco com dado"; fi
certo "dados, políticas, permissões, sequências e gatilhos voltaram; não restaura por cima"
sb stop --no-backup >/dev/null
rm -rf "$D"
echo "Ensaio completo."

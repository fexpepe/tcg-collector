#!/usr/bin/env bash
# Cópia de segurança do banco: copia, RESTAURA num banco descartável pra provar
# que abre, tranca com chave pública e deixa pronta pra subir.
# Quem chama: .github/workflows/copia-banco.yml. Guia: docs/COPIA-BANCO.md
#
# O REPOSITÓRIO É PÚBLICO, E O LOG DO ACTIONS TAMBÉM. Regras deste arquivo:
#   - nenhum erro do Postgres vai cru pro log: o texto dele cita a linha que
#     falhou, e a linha é o dado de alguém. Só passa o "ERROR:", sem CONTEXT;
#   - nenhuma contagem vai pro log: diria quantas contas o site tem. Ela viaja
#     dentro da cópia trancada;
#   - o dado aberto só existe em $TRABALHO, no disco da máquina que o GitHub
#     joga fora, e é apagado no fim, dê certo ou errado.
#
# Entram: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE PGSSLMODE (a origem),
# COPIA_AGE_PUBLICA (a chave que tranca) e COPIA_SAIDA (o arquivo a gerar).
set -euo pipefail
umask 077
: "${PGHOST:?}" "${PGUSER:?}" "${PGPASSWORD:?}" "${COPIA_AGE_PUBLICA:?}" "${COPIA_SAIDA:?}"
export PGPORT="${PGPORT:-5432}" PGDATABASE="${PGDATABASE:-postgres}" PGSSLMODE="${PGSSLMODE:-require}"
export PGCONNECT_TIMEOUT=20
AQUI="$(cd "$(dirname "$0")" && pwd)"

# A imagem do próprio Supabase, da mesma versão grande da origem: traz o
# pg_dump certo e as extensões que as tabelas usam. Presa pelo digest.
#
# Tem de ser TÃO NOVA QUANTO a origem, até na versão pequena: do 17.12 em
# diante (correção de segurança de 12/11/2026) o Postgres marca as tabelas com
# um `pg_attver` que o 17.11 pra trás não entende, e a restauração para. O
# ensaio pegou isso em 23/12/2026. A etapa "comparar as versões" avisa antes.
IMAGEM_17="supabase/postgres@sha256:407e2a430da86b95e9bd135dc2fab113265a6074d9c64b20e4f098829c98f626" # 17.12.0.012
IMAGEM_15="supabase/postgres@sha256:3c3e1d90ca4cfe2b76c24a22ba56b0841fd8260f0b3add49da665c375299d0fe" # 15.20.0.012
IMAGEM="$IMAGEM_17"

TRABALHO="$(mktemp -d)"
ERRO="$TRABALHO/erro.txt"
ALVO="copia-teste-$$"
ETAPA="início"
termina() {
  local saida=$?
  set +e # um grep sem resultado aqui não pode pular a limpeza lá embaixo
  docker rm -f "$ALVO" >/dev/null 2>&1 || true
  if [ "$saida" -ne 0 ]; then
    echo "::error::Cópia do banco falhou na etapa: $ETAPA"
    # Só a frase do erro, sem a linha que falhou e sem nada com cara de e-mail.
    [ -s "$ERRO" ] && grep -iE '(error|fatal):' "$ERRO" | grep -viE 'context:|detail:|command was' \
      | sed -E 's/[^ "]+@[^ "]+/<oculto>/g' | cut -c1-220 | head -5
    rm -f "$COPIA_SAIDA"
    # Só o ensaio liga isto, com gente inventada: o erro inteiro, pra depurar.
    [ "${COPIA_ENSAIO:-}" = "1" ] && [ "$PGHOST" = "127.0.0.1" ] && { echo "--- erro inteiro (ensaio)"; head -c 4000 "$ERRO"; }
  fi
  rm -rf "$TRABALHO"
  exit "$saida"
}
trap termina EXIT

# A senha entra pelo ambiente (`-e NOME`, sem valor): nunca na linha de comando.
cliente() {
  local programa="$1"; shift
  docker run --rm -i --network host -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE \
    -e PGSSLMODE -e PGCONNECT_TIMEOUT --entrypoint "$programa" "$IMAGEM" "$@" 2>>"$ERRO"
}

ETAPA="baixar a imagem do Postgres"
docker pull -q "$IMAGEM" >/dev/null

ETAPA="entrar no banco"
VERSAO="$(cliente psql -X -At -v ON_ERROR_STOP=1 -c "select current_setting('server_version_num')::int / 10000")"
case "$VERSAO" in
  17) ;;
  15) IMAGEM="$IMAGEM_15"; docker pull -q "$IMAGEM" >/dev/null ;;
  *) echo "::error::Postgres $VERSAO na origem: falta a imagem dessa versão em copia.sh"; exit 1 ;;
esac
ETAPA="comparar as versões"
ORIGEM="$(cliente psql -X -At -v ON_ERROR_STOP=1 -c "select current_setting('server_version_num')::int % 10000")"
IMAGEM_MENOR="$(docker run --rm --entrypoint postgres "$IMAGEM" --version 2>>"$ERRO" | sed -E 's/^[^0-9]*[0-9]+\.([0-9]+).*/\1/')"
echo "Origem: Postgres $VERSAO.$ORIGEM. Banco de teste: $VERSAO.$IMAGEM_MENOR."
if [ "$ORIGEM" -gt "$IMAGEM_MENOR" ]; then
  echo "::warning::O Supabase atualizou o Postgres: trocar a IMAGEM_$VERSAO em copia.sh por uma $VERSAO.$ORIGEM ou mais nova. A restauração pode falhar até lá."
fi

ETAPA="contar as linhas da origem"
cliente psql -X -At -v ON_ERROR_STOP=1 < "$AQUI/contagem.sql" > "$TRABALHO/origem.tsv"
cliente psql -X -At -v ON_ERROR_STOP=1 \
  -c "select 'auth.' || tabela || E'\t' || count(*) from copia.contas() group by tabela" >> "$TRABALHO/origem.tsv"

# Ficam de fora os DADOS (a estrutura vai): `events`, a medição bruta, que é o
# grosso do banco e já tem resumo diário; e `rate_limits`, que guarda IP e
# vale por minutos. As contas vêm depois do site: assim toda linha do site
# tem a conta dela na cópia, mesmo com gente se cadastrando no meio.
ETAPA="copiar o site"
cliente pg_dump -Fc -Z0 -n public --exclude-table-data=public.events \
  --exclude-table-data=public.rate_limits > "$TRABALHO/publico.dump"
ETAPA="copiar as contas"
cliente psql -X -q -v ON_ERROR_STOP=1 -c "copy (select tabela, linha from copia.contas()) to stdout" > "$TRABALHO/contas.tsv"
# O gatilho mora na tabela de contas, que o pg_dump do `public` não leva.
cliente psql -X -At -v ON_ERROR_STOP=1 -c "select pg_get_triggerdef(g.oid) || ';' from pg_trigger g
  join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'auth' and c.relname in ('users', 'identities') and not g.tgisinternal" > "$TRABALHO/gatilhos.sql"
# As extensões ligadas, pra restauração ligar as mesmas: índice ou coluna que
# usa uma delas não volta sem ela.
cliente psql -X -At -v ON_ERROR_STOP=1 -c "select format('create schema if not exists %I; create extension if not exists %I with schema %I;',
  n.nspname, e.extname, n.nspname) from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname <> 'plpgsql' order by e.oid" > "$TRABALHO/extensoes.sql"

BYTES=$(( $(stat -c %s "$TRABALHO/publico.dump") + $(stat -c %s "$TRABALHO/contas.tsv") ))
MB=$(( BYTES / 1048576 + 1 ))
echo "Lido do banco: ~${MB} MB (~$(( MB * 30 )) MB por mês, da cota de 5 GB de saída do Supabase)."
if [ "$MB" -gt 100 ]; then
  echo "::warning::A cópia diária passou de 100 MB: em um mês leva mais da metade da cota de saída do Supabase. Ver docs/COPIA-BANCO.md."
fi

# Cópia que nunca foi aberta não é cópia. O banco de teste não tem rede.
ETAPA="abrir o banco de teste"
docker run -d --name "$ALVO" --network none -e POSTGRES_PASSWORD=teste "$IMAGEM" >/dev/null
no_alvo() { docker exec -i -e PGHOST=127.0.0.1 -e PGUSER=supabase_admin -e PGPASSWORD=teste \
  -e PGDATABASE=postgres -e PGSSLMODE=disable "$ALVO" "$@" 2>>"$ERRO"; }
PRONTO=""
for _ in $(seq 1 60); do
  # Por TCP: durante a preparação a imagem só atende no socket.
  if no_alvo psql -X -At -c "select 1 from auth.users limit 0" >/dev/null; then PRONTO=1; break; fi
  sleep 2
done
[ -n "$PRONTO" ] || { echo "::error::O banco de teste não abriu em 2 minutos"; exit 1; }
: > "$ERRO"

ETAPA="restaurar no banco de teste"
docker exec "$ALVO" mkdir -p /tmp/copia
for f in publico.dump contas.tsv gatilhos.sql extensoes.sql; do docker cp -q "$TRABALHO/$f" "$ALVO:/tmp/copia/$f"; done
docker cp -q "$AQUI/restaura.sh" "$ALVO:/tmp/copia/restaura.sh"
docker exec -u 0 "$ALVO" chmod -R a+rX /tmp/copia
no_alvo bash /tmp/copia/restaura.sh /tmp/copia teste >/dev/null

# A origem anda enquanto a cópia roda: folga de 2% (ou 20 linhas) pra menos.
# As três tabelas sem as quais o site não existe não podem voltar vazias.
ETAPA="conferir o que foi restaurado"
no_alvo psql -X -At -v ON_ERROR_STOP=1 < "$AQUI/contagem.sql" > "$TRABALHO/contagem.tsv"
no_alvo psql -X -At -v ON_ERROR_STOP=1 -c "select E'auth.users\t' || count(*) from auth.users
  union all select E'auth.identities\t' || count(*) from auth.identities" >> "$TRABALHO/contagem.tsv"
awk -F'\t' '
  NR == FNR { volta[$1] = $2; next }
  { n++; folga = $2 * 0.02; if (folga < 20) folga = 20
    if (!($1 in volta)) { print "::error::Tabela não voltou na restauração: " $1; ruim = 1 }
    else if (volta[$1] < $2 - folga) { print "::error::Voltaram linhas de menos em: " $1; ruim = 1 } }
  END {
    split("auth.users public.collections public.profiles", essencial, " ")
    for (i in essencial) if (volta[essencial[i]] + 0 == 0) { print "::error::Voltou vazia: " essencial[i]; ruim = 1 }
    if (!ruim) print "Restauração conferida: " n " tabelas voltaram inteiras."
    exit ruim
  }' "$TRABALHO/contagem.tsv" "$TRABALHO/origem.tsv"

ETAPA="trancar a cópia"
cp "$AQUI/restaura.sh" "$TRABALHO/restaura.sh"
tar -C "$TRABALHO" -cz publico.dump contas.tsv gatilhos.sql extensoes.sql contagem.tsv restaura.sh | age -r "$COPIA_AGE_PUBLICA" -o "$COPIA_SAIDA"
[ "$(head -c 21 "$COPIA_SAIDA")" = "age-encryption.org/v1" ] || { echo "::error::O arquivo não saiu trancado"; exit 1; }
echo "Cópia trancada: ~$(( $(stat -c %s "$COPIA_SAIDA") / 1048576 + 1 )) MB."

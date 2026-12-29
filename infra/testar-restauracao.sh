#!/usr/bin/env bash
# Restaura uma cópia em um banco temporário, confere e apaga o temporário. Não toca no banco em uso.
# Uso: DATABASE_OWNER_URL=... bash infra/testar-restauracao.sh backups/licita-AAAAMMDDTHHMMSSZ.dump
set -euo pipefail
: "${DATABASE_OWNER_URL:?defina}"
arquivo="${1:?informe o arquivo .dump}"
(cd "$(dirname "$arquivo")" && sha256sum --check --quiet "$(basename "$arquivo").sha256")
temp="licita_restauracao_$$"
consulta="${DATABASE_OWNER_URL#*\?}"; [[ "$consulta" == "$DATABASE_OWNER_URL" ]] && consulta="" || consulta="?$consulta"
sem="${DATABASE_OWNER_URL%%\?*}"; destino="${sem%/*}/$temp$consulta"
sql() { psql "$destino" -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
psql "$DATABASE_OWNER_URL" -Xq -v ON_ERROR_STOP=1 -c "create database $temp"
# a limpeza automática do Postgres pode estar usando o temporário: tenta de novo em vez de deixá-lo para trás
apagar() { for _ in 1 2 3 4 5 6; do psql "$DATABASE_OWNER_URL" -Xq -c "drop database if exists $temp with (force)" 2>/dev/null && return; sleep 3; done; echo "Não consegui apagar o banco temporário $temp. Apague à mão."; }
trap apagar EXIT
pg_restore --no-owner --exit-on-error --jobs=2 --dbname="$destino" "$arquivo"
falhas=0; confere() { if [[ "$2" == "$3" ]]; then echo "ok    $1"; else echo "FALHA $1: $2 (esperado $3)"; falhas=1; fi; }
confere "tabelas públicas sem RLS" "$(sql "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity")" "$(psql "$DATABASE_OWNER_URL" -XAtqc "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity")"
confere "web não lê senhas" "$(sql "select has_table_privilege('licita_app','users','select')")" "f"
confere "web sem empresa definida não vê clientes" "$(sql "set role licita_app; select count(*) from company_profiles")" "0"
confere "políticas de isolamento" "$(sql "select count(*) from pg_policies")" "$(psql "$DATABASE_OWNER_URL" -XAtqc "select count(*) from pg_policies")"
for t in tenants users opportunities contracts; do echo "      $t: $(sql "select count(*) from $t") na cópia, $(psql "$DATABASE_OWNER_URL" -XAtqc "select count(*) from $t") em uso"; done
exit $falhas

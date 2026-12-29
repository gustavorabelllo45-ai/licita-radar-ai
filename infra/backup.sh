#!/usr/bin/env bash
# Cópia do banco e dos editais. Só fica com o nome final depois de conferida.
set -euo pipefail
umask 077
: "${DATABASE_OWNER_URL:?defina}" "${BACKUP_DIR:?defina}"
DIAS="${BACKUP_DIAS:-14}"
[[ "$DIAS" =~ ^[1-9][0-9]*$ ]] || { echo "BACKUP_DIAS inválido" >&2; exit 1; }
mkdir -p "$BACKUP_DIR"
nome="licita-$(date -u +%Y%m%dT%H%M%SZ)"
trap 'rm -f "$BACKUP_DIR/$nome".*.parcial' EXIT
pg_dump --format=custom --no-owner --file="$BACKUP_DIR/$nome.dump.parcial" "$DATABASE_OWNER_URL"
# sem -q: o grep sairia no primeiro acerto, derrubaria o pg_restore e uma cópia boa pareceria ruim
pg_restore --list "$BACKUP_DIR/$nome.dump.parcial" | grep "TABLE DATA public tenants" > /dev/null || { echo "cópia sem os dados esperados" >&2; exit 1; }
if [[ -n "${ARQUIVOS_DIR:-}" && -d "$ARQUIVOS_DIR" ]]; then
  # editais são nomeados pelo conteúdo e nunca mudam: basta copiar os novos
  mkdir -p "$BACKUP_DIR/arquivos"
  cp -r --update=none --preserve=timestamps "$ARQUIVOS_DIR/." "$BACKUP_DIR/arquivos/"
fi
mv "$BACKUP_DIR/$nome.dump.parcial" "$BACKUP_DIR/$nome.dump"
(cd "$BACKUP_DIR" && sha256sum "$nome.dump" > "$nome.dump.sha256")
# descarta as antigas somente depois de uma cópia nova conferida
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'licita-*.dump' -o -name 'licita-*.dump.sha256' \) -mtime +"$DIAS" -delete
echo "backup concluído: $nome.dump ($(du -h "$BACKUP_DIR/$nome.dump" | cut -f1))"

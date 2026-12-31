#!/usr/bin/env bash
set -euo pipefail

CONTAINER="${1:-ckmos-postgres}"
DB_USER="${2:-ckmos}"
DB_NAME="${3:-ckmos}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SQL_DIR="${SCRIPT_DIR}/../../apps/api/prisma/sql"

shopt -s nullglob
FILES=("${SQL_DIR}"/*.sql)
IFS=$'\n' FILES=($(sort <<<"${FILES[*]}"))
unset IFS

if [ "${#FILES[@]}" -eq 0 ]; then
  echo "No SQL files found in ${SQL_DIR}" >&2
  exit 1
fi

echo "CKMOS SQL supplements (${#FILES[@]} files):"
for file in "${FILES[@]}"; do
  name="$(basename "${file}")"
  echo "  Applying ${name} ..."
  if [ -n "${DATABASE_URL:-}" ]; then
    psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "${file}"
  else
    docker exec -i "${CONTAINER}" psql -v ON_ERROR_STOP=1 -U "${DB_USER}" -d "${DB_NAME}" < "${file}"
  fi
done

echo "PASS: All ${#FILES[@]} SQL supplements applied cleanly to ${DB_NAME}."

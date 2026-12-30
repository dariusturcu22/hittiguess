#!/usr/bin/env bash
# Proves that both production databases can be restored. It dumps each one, restores the dump into a
# temporary local container and compares the number of rows of every table. Production is only read.
# The copy holds personal data, so it stays in the memory of the container and goes away with it.
#
# Usage: az login && scripts/rehearse-restore.sh
# The addresses and passwords come from the Container Apps secrets and are never printed.

set -euo pipefail

APP="${APP:-hittiguess-core}"
RESOURCE_GROUP="${RESOURCE_GROUP:-hittiguess-rg}"
SSL_MODE="${SSL_MODE:-require}"
SECRET_SOURCE="${SECRET_SOURCE:-azure}"
IMAGE="pgvector/pgvector:pg18"
MEMORY_LIMIT="2g"
START_ATTEMPTS=60
CONTAINER="hittiguess-restore-rehearsal-$$"
WORK_DIRECTORY="$(mktemp -d)"
JDBC_URL_PATTERN='^(jdbc:)?postgresql://([^/?@]+)/([^?]+)'
COUNT_ROWS_SQL="SELECT table_schema || '.' || table_name || ' ' ||
  (xpath('/row/total/text()', query_to_xml(format('SELECT count(*) AS total FROM %I.%I', table_schema, table_name), false, true, '')))[1]
  FROM information_schema.tables
  WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY 1"

clean_up() {
  docker rm --force "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIRECTORY"
}
trap clean_up EXIT

# Azure answers with the secret. SECRET_SOURCE=environment reads DB_URL for db-url, and so on.
read_secret() {
  local secret_name="$1"
  if [ "$SECRET_SOURCE" = "environment" ]; then
    local variable_name
    variable_name="$(tr 'a-z-' 'A-Z_' <<<"$secret_name")"
    printf '%s' "${!variable_name}"
  else
    az containerapp secret show --name "$APP" --resource-group "$RESOURCE_GROUP" \
      --secret-name "$secret_name" --query value --output tsv
  fi
}

in_production() {
  docker exec --env PGUSER --env PGPASSWORD --env PGSSLMODE="$SSL_MODE" "$CONTAINER" "$@"
}

rehearse() {
  local label="$1" secret_prefix="$2" url host_and_port database
  url="$(read_secret "${secret_prefix}db-url")"
  if [[ ! "$url" =~ $JDBC_URL_PATTERN ]]; then
    echo "The $label address has an unknown form." >&2
    return 1
  fi
  # A dump needs a real session, and the pooled address of Neon gives none.
  host_and_port="${BASH_REMATCH[2]/-pooler/}"
  database="${BASH_REMATCH[3]}"
  PGUSER="$(read_secret "${secret_prefix}db-username")"
  PGPASSWORD="$(read_secret "${secret_prefix}db-password")"
  export PGUSER PGPASSWORD
  local address="postgresql://$host_and_port/$database"

  echo "== $label"
  local started=$SECONDS
  in_production pg_dump --format=custom --no-owner --no-privileges --file "/dump/$label.dump" "$address"
  echo "Dump: $((SECONDS - started)) s, $(docker exec "$CONTAINER" du -h "/dump/$label.dump" | cut -f1)"
  in_production psql --no-psqlrc --tuples-only --no-align --command "$COUNT_ROWS_SQL" "$address" >"$WORK_DIRECTORY/$label.live"

  started=$SECONDS
  docker exec "$CONTAINER" createdb --username postgres "$label"
  docker exec "$CONTAINER" pg_restore --exit-on-error --no-owner --no-privileges --username postgres \
    --dbname "$label" "/dump/$label.dump"
  echo "Restore: $((SECONDS - started)) s"
  docker exec "$CONTAINER" psql --username postgres --no-psqlrc --tuples-only --no-align --dbname "$label" \
    --command "$COUNT_ROWS_SQL" >"$WORK_DIRECTORY/$label.restored"

  if [ ! -s "$WORK_DIRECTORY/$label.live" ]; then
    echo "[FAIL] The $label database has no tables."
    return 1
  fi
  if ! diff "$WORK_DIRECTORY/$label.live" "$WORK_DIRECTORY/$label.restored"; then
    echo "[FAIL] The rows of the $label database differ. Run it again when nobody plays."
    return 1
  fi
  echo "[PASS] $(wc -l <"$WORK_DIRECTORY/$label.live" | tr -d ' ') tables, every row is there."
}

docker run --detach --name "$CONTAINER" --memory "$MEMORY_LIMIT" --env POSTGRES_HOST_AUTH_METHOD=trust \
  --tmpfs /var/lib/postgresql --tmpfs /dump:mode=1777 "$IMAGE" >/dev/null
for ((attempt = 1; attempt <= START_ATTEMPTS; attempt++)); do
  # The first start of the image runs a temporary server that listens on the socket only.
  docker exec "$CONTAINER" pg_isready --host 127.0.0.1 --quiet 2>/dev/null && break
  sleep 1
done

rehearse core ""
rehearse analytics "analytics-"
echo "Both databases can be restored. The copies are deleted."

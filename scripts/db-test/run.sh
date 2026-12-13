#!/usr/bin/env bash
# Spins up a throwaway PostgreSQL 17 container, applies the Supabase migrations
# with a minimal auth shim, and runs the RLS / financial integrity test suite.
#
# Usage: ./scripts/db-test/run.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONTAINER="sandouq-pg-test"
PORT="${PG_TEST_PORT:-55432}"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" \
  -e POSTGRES_PASSWORD=postgres \
  -p "$PORT:5432" \
  postgres:17-alpine >/dev/null

for _ in $(seq 1 30); do
  if docker exec "$CONTAINER" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done

psql_run() {
  docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"
}

echo "==> applying Supabase shim and migrations"
psql_run < "$ROOT/scripts/db-test/00_shim.sql" >/dev/null
for migration in "$ROOT"/supabase/migrations/*.sql; do
  echo "    $(basename "$migration")"
  psql_run < "$migration" >/dev/null
done

echo "==> running database tests"
psql_run < "$ROOT/scripts/db-test/01_tests.sql"

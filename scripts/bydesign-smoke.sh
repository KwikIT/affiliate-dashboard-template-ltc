#!/usr/bin/env bash
# Runs every ByDesign check we have: unit tests, the scope check, discovery against the sandbox,
# each wrapper, the downline for three sample reps, and the health route.
#
#   npm run bydesign:smoke
#   npm run bydesign:smoke -- 1939099 1939104 1939109      # choose the three sample reps
#
# Reads credentials from .env.local. Prints sandbox rep data: don't paste the output anywhere public.
# Optional env: VOLUME_TYPE_ID (default 1), SKIP_HEALTH=1 to skip starting the dev server.

set -u
cd "$(dirname "$0")/.."

REP1="${1:-1939099}"
REP2="${2:-1939104}"
REP3="${3:-1939109}"
VOLUME_TYPE_ID="${VOLUME_TYPE_ID:-1}"

for arg in "$REP1" "$REP2" "$REP3" "$VOLUME_TYPE_ID"; do
  if ! [[ "$arg" =~ ^[A-Za-z0-9]{1,20}$ ]]; then
    echo "\"$arg\" isn't a RepDID or volume type. Usage: npm run bydesign:smoke [-- <rep1> <rep2> <rep3>]" >&2
    exit 2
  fi
done
TODAY="$(date +%Y-%m-%d)"
FAILED=()

step() {
  local name="$1"
  shift
  echo
  echo "=== $name"
  if "$@"; then
    echo "--- ok: $name"
  else
    echo "--- FAILED: $name"
    FAILED+=("$name")
  fi
}

step "unit tests" npm test --silent
step "package scope (no api/Personal, no NetFi)" npm run -s check:package-scope
step "discovery (shapes in bydesign-discovery.json)" npm run -s bydesign:discover -- --rep "$REP1"

step "rep-info $REP1" npm run -s bydesign:try -- rep-info "$REP1"
step "commissions $REP1" npm run -s bydesign:try -- commissions "$REP1"
step "bonus-runs (Weekly, this year)" npm run -s bydesign:try -- bonus-runs "$(date +%Y)-01-01" "$TODAY" Weekly
step "earnings $REP1 (current period)" npm run -s bydesign:try -- earnings "$REP1"
step "rank-progress $REP1" npm run -s bydesign:try -- rank-progress "$REP1" Monthly Current
step "volume $REP1" npm run -s bydesign:try -- volume "$REP1"
step "volume-by-leg $REP1 type $VOLUME_TYPE_ID" npm run -s bydesign:try -- volume-by-leg "$REP1" "$VOLUME_TYPE_ID"
step "addresses $REP1" npm run -s bydesign:try -- addresses "$REP1"

for rep in "$REP1" "$REP2" "$REP3"; do
  step "downline $rep" npm run -s bydesign:downline -- "$rep"
done
step "downline search ($REP1, \"test\")" npm run -s bydesign:downline -- "$REP1" test

if [ "${SKIP_HEALTH:-0}" != "1" ]; then
  health() {
    local port=3999 log status
    log="$(mktemp)"
    npx next dev -p "$port" >"$log" 2>&1 &
    local pid=$!
    for _ in $(seq 1 60); do
      curl -s -o /dev/null "http://localhost:$port/api/health/upstreams" && break
      sleep 1
    done
    curl -s -w "\nHTTP %{http_code}\n" "http://localhost:$port/api/health/upstreams"
    status=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:$port/api/health/upstreams")
    kill "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
    rm -f "$log"
    [ "$status" = "200" ]
  }
  step "health route (/api/health/upstreams)" health
fi

echo
if [ ${#FAILED[@]} -eq 0 ]; then
  echo "All checks passed."
else
  echo "Failed (${#FAILED[@]}):"
  printf '  - %s\n' "${FAILED[@]}"
  exit 1
fi

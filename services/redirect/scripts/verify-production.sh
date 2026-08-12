#!/usr/bin/env bash
# Post-deploy verification for the redirect service (issue #179).
# Usage: ./verify-production.sh <test-slug> [host]
set -euo pipefail

SLUG="${1:?usage: verify-production.sh <test-slug> [host]}"
HOST="${2:-https://go.eggflame.com}"

failures=0

check() {
    local label="$1" expected="$2" actual="$3"
    if [[ "$actual" == "$expected" ]]; then
        echo "ok   $label ($actual)"
    else
        echo "FAIL $label (expected $expected, got $actual)"
        failures=$((failures + 1))
    fi
}

headers_get=$(curl -sS -o /dev/null -D - "$HOST/$SLUG")
status_get=$(head -1 <<<"$headers_get" | cut -d' ' -f2)
check "GET /$SLUG returns 302" 302 "$status_get"

if grep -qi '^location:' <<<"$headers_get"; then
    echo "ok   GET /$SLUG has a Location header"
else
    echo "FAIL GET /$SLUG has no Location header"
    failures=$((failures + 1))
fi

if grep -qi '^set-cookie:' <<<"$headers_get"; then
    echo "FAIL GET /$SLUG sets a cookie (nothing may set cookies on this host)"
    failures=$((failures + 1))
else
    echo "ok   GET /$SLUG sets no cookie"
fi

status_head=$(curl -sS -o /dev/null -w '%{http_code}' -I "$HOST/$SLUG")
check "HEAD /$SLUG returns 302" 302 "$status_head"

status_miss=$(curl -sS -o /dev/null -w '%{http_code}' "$HOST/definitely-not-a-slug")
check "unknown slug returns 404" 404 "$status_miss"

status_health=$(curl -sS -o /dev/null -w '%{http_code}' "$HOST/health")
check "GET /health returns 200" 200 "$status_health"

echo
if [[ "$failures" -gt 0 ]]; then
    echo "$failures check(s) failed"
    exit 1
fi
echo "all checks passed"
echo "manual follow-ups: browser click increments both counters, curl/HEAD increment clickCount only,"
echo "Cloud Logging shows no request-log entries with httpRequest.remoteIp for this service."

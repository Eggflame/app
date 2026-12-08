#!/usr/bin/env bash
# Starts an app image against a MongoDB and the fake Stripe, then runs real database queries through it.
# Usage: scripts/smoke-image.sh <image>. SMOKE_DATABASE_URL overrides the default MongoDB on 127.0.0.1:27017.
# Needs the root dependencies installed for the fake Stripe server.
set -euo pipefail
cd "$(dirname "$0")/.."
image=$1
database_url=${SMOKE_DATABASE_URL:-mongodb://127.0.0.1:27017/smoke?directConnection=true}
app_port=${SMOKE_APP_PORT:-8080}
fake_port=${SMOKE_FAKE_PORT:-3112}
url=http://127.0.0.1:$app_port
fake_url=http://127.0.0.1:$fake_port

pnpm exec tsx tests/fakes/serve.ts "$fake_port" &
fake_pid=$!
docker run -d --name smoke-app --network host \
	-e PORT="$app_port" \
	-e DATABASE_URL="$database_url" \
	-e BETTER_AUTH_SECRET=smoke-test-secret-smoke-test-secret \
	-e BETTER_AUTH_URL="$url" \
	-e NEXT_PUBLIC_APP_URL="$url" \
	-e STRIPE_API_KEY=sk_test_smoke \
	-e STRIPE_API_BASE_URL="$fake_url" \
	-e STRIPE_PLATFORM_WEBHOOK_SECRET=whsec_smoke \
	-e STRIPE_CONNECT_WEBHOOK_SECRET=whsec_smoke \
	-e SHORT_LINK_BASE_URL=http://127.0.0.1:3005 \
	"$image" >/dev/null
trap 'docker logs smoke-app 2>&1 | tail -40; docker rm -f smoke-app >/dev/null; kill "$fake_pid" 2>/dev/null || true' EXIT

scripts/check-health.sh "$url"
status=$(curl -s -o /dev/null -w '%{http_code}' \
	-H 'Content-Type: application/json' \
	-H "Origin: $url" \
	-d '{"email":"nobody@example.com","password":"not-the-password"}' \
	"$url/api/auth/sign-in/email")
echo "sign-in with an unknown user: HTTP $status"
[[ $status == 401 ]]

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
image=$1
database_url=${SMOKE_DATABASE_URL:-mongodb://127.0.0.1:27017/smoke?directConnection=true}
app_port=${SMOKE_APP_PORT:-8080}
fake_port=${SMOKE_FAKE_PORT:-3112}
container=smoke-app-$$
url=http://127.0.0.1:$app_port
fake_url=http://127.0.0.1:$fake_port
fake_pid=

cleanup() {
	docker logs "$container" 2>&1 | tail -40 || true
	docker rm -f "$container" >/dev/null 2>&1 || true
	[[ -n $fake_pid ]] && kill "$fake_pid" 2>/dev/null || true
}
trap cleanup EXIT

node --import tsx tests/fakes/serve.ts "$fake_port" &
fake_pid=$!
for _ in $(seq 1 30); do
	curl -s -o /dev/null --max-time 2 "$fake_url" && break
	kill -0 "$fake_pid" 2>/dev/null || { echo "The fake Stripe server did not start."; exit 1; }
	sleep 1
done
curl -s -o /dev/null --max-time 2 "$fake_url" || { echo "The fake Stripe server is not reachable at $fake_url."; exit 1; }

docker run -d --name "$container" --network host \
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

scripts/check-health.sh "$url"
served_url=$(curl -sf --max-time 10 "$url/api/v0/openapi" | jq -r '.servers[0].url')
echo "NEXT_PUBLIC_APP_URL at runtime: $url, served: $served_url"
[[ $served_url == "$url" ]] || { echo "The image has a NEXT_PUBLIC_APP_URL baked in at build time."; exit 1; }
status=$(curl -s -o /dev/null --max-time 10 -w '%{http_code}' \
	-H 'Content-Type: application/json' \
	-H "Origin: $url" \
	-d '{"email":"nobody@example.com","password":"not-the-password"}' \
	"$url/api/auth/sign-in/email")
echo "sign-in with an unknown user: HTTP $status"
[[ $status == 401 ]]

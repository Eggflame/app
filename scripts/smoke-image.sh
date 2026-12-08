#!/usr/bin/env bash
# Starts the app image against the MongoDB on 127.0.0.1:27017, checks health, and signs in with an unknown user.
# A 401 proves Better Auth reached the database. A missing Prisma engine gives a 500.
set -euo pipefail
image=$1
url=http://127.0.0.1:8080
docker run -d --name smoke-app --network host \
	-e DATABASE_URL="mongodb://127.0.0.1:27017/smoke?directConnection=true" \
	-e BETTER_AUTH_SECRET=smoke-test-secret-smoke-test-secret \
	-e BETTER_AUTH_URL="$url" \
	-e NEXT_PUBLIC_APP_URL="$url" \
	-e STRIPE_API_KEY=sk_test_smoke \
	-e STRIPE_PLATFORM_WEBHOOK_SECRET=whsec_smoke \
	-e STRIPE_CONNECT_WEBHOOK_SECRET=whsec_smoke \
	-e SHORT_LINK_BASE_URL=http://127.0.0.1:3005 \
	"$image" >/dev/null
trap 'docker logs smoke-app 2>&1 | tail -40; docker rm -f smoke-app >/dev/null' EXIT
"$(dirname "$0")/check-health.sh" "$url"
status=$(curl -s -o /dev/null -w '%{http_code}' \
	-H 'Content-Type: application/json' \
	-H "Origin: $url" \
	-d '{"email":"nobody@example.com","password":"not-the-password"}' \
	"$url/api/auth/sign-in/email")
echo "sign-in with an unknown user: HTTP $status"
test "$status" = 401

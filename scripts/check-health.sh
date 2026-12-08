#!/usr/bin/env bash
# Fails unless the app at the given base URL answers its health check, which pings the database.
set -euo pipefail
url=$1/api/v0/health
status=
for _ in $(seq 1 12); do
	status=$(curl -s -o /dev/null -w '%{http_code}' "$url" || true)
	[[ $status == 200 ]] && break
	sleep 5
done
echo "$url: HTTP $status"
[[ $status == 200 ]]

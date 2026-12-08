#!/usr/bin/env bash
set -euo pipefail
url=${1%/}/api/v0/health
status=
body=
for _ in $(seq 1 12); do
	body=$(curl -s --max-time 10 -w '\n%{http_code}' "$url" || true)
	status=${body##*$'\n'}
	body=${body%$'\n'*}
	[[ $status == 200 && $body == '{"status":"ok"}' ]] && break
	sleep 5
done
echo "$url: HTTP $status $body"
[[ $status == 200 && $body == '{"status":"ok"}' ]]

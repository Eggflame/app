#!/usr/bin/env bash
# Sends a GET to <url> and passes when it answers <status>, and <body> when given. Follows no redirect and retries for a minute.
set -euo pipefail
url=$1
want_status=$2
want_body=${3-}
status=
body=
ok=
for attempt in $(seq 1 12); do
	response=$(curl -s --max-time 10 -w '\n%{http_code}' "$url" || true)
	status=${response##*$'\n'}
	body=${response%$'\n'*}
	if [[ $status == "$want_status" && (-z $want_body || $body == "$want_body") ]]; then
		ok=1
		break
	fi
	((attempt == 12)) || sleep 5
done
if [[ -n $ok ]]; then
	echo "$url: HTTP $status, as expected."
else
	echo "::error::$url answered HTTP $status, expected $want_status${want_body:+ with the body \"$want_body\"}."
	exit 1
fi

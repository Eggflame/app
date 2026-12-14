#!/usr/bin/env bash
# Passes when the app at <url> answers after it pings its database.
set -euo pipefail
exec "$(dirname "$0")/check-response.sh" "${1%/}/api/v0/health" 200 '{"status":"ok"}'

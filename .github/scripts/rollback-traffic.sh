#!/usr/bin/env bash
# Sends all traffic of a Cloud Run service back to the revision that served before this run's deploy.
set -euo pipefail
service=$1
previous=$2
deployed=$3
where=(--region "${REGION:?}" --project "${PROJECT_ID:?}")
if [[ -z $previous || -z $deployed || $previous == "$deployed" ]]; then
	echo "::error::No revision to roll back to. $service still serves ${deployed:-the new revision}."
	exit 1
fi
serving=$(gcloud run services describe "$service" "${where[@]}" --format json |
	"$(dirname "$0")/serving-revision.sh" | sed -n 's/^revision=//p')
if [[ $serving != "$deployed" ]]; then
	echo "::error::Rollback skipped: $service serves $serving, not $deployed, so a newer deploy replaced it."
	exit 1
fi
start=$(date +%s%N)
gcloud run services update-traffic "$service" "${where[@]}" --to-revisions "$previous=100" --quiet
seconds=$(awk -v ns=$(($(date +%s%N) - start)) 'BEGIN { printf "%.1f", ns / 1e9 }')
echo "::warning::Rolled $service back from $deployed to $previous in ${seconds}s."
echo "Rolled $service back from \`$deployed\` to \`$previous\` in ${seconds}s." >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

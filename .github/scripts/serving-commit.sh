#!/usr/bin/env bash
# Fails unless every Cloud Run revision that gets traffic of <service> carries the commit-sha label <commit>.
set -euo pipefail
service=$1
commit=$2
where=(--region "${REGION:?}" --project "${PROJECT_ID:?}")
serving=$(gcloud run services describe "$service" "${where[@]}" --format json |
	jq -r '.status.traffic // [] | .[] | select((.percent // 0) > 0) | "\(.revisionName)\t\(.percent)"')
if [[ -z $serving ]]; then
	echo "::error::No revision of $service gets traffic."
	exit 1
fi
ok=true
while IFS=$'\t' read -r revision percent; do
	served=$(gcloud run revisions describe "$revision" "${where[@]}" --format 'value(metadata.labels.commit-sha)')
	if [[ $served == "$commit" ]]; then
		echo "$revision serves $percent% of $service traffic with commit $commit."
	else
		echo "::error::$revision serves $percent% of $service traffic with commit ${served:-unknown}, not $commit."
		ok=false
	fi
done <<<"$serving"
$ok

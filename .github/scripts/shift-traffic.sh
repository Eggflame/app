#!/usr/bin/env bash
# Sends all traffic of a Cloud Run service to the revision that merge queue run <run> deployed without traffic for <commit>. Writes no outputs when no such revision is ready, so the caller deploys a new one.
set -euo pipefail
service=$1
commit=$2
run=$3
repo=${GITHUB_REPOSITORY:?}
out=${GITHUB_OUTPUT:-/dev/null}
where=(--region "${REGION:?}" --project "${PROJECT_ID:?}")

for _ in $(seq 1 60); do
	state=$(gh api "repos/$repo/actions/runs/$run/jobs?filter=latest&per_page=100" \
		--jq '[.jobs[] | select(.name == "queue-revision") | .status] | if length == 0 or all(. == "completed") then "done" else "running" end') || break
	[[ $state == running ]] || break
	echo "Waiting for the queue-revision job of run $run."
	sleep 5
done

revision=$(gcloud run revisions list --service "$service" "${where[@]}" --filter "metadata.labels.commit-sha=$commit" --format json |
	jq -r --arg prefix "$service-q$run-" '[.[] | select((.metadata.name | startswith($prefix))
		and any(.status.conditions[]?; .type == "Ready" and .status == "True"))]
		| sort_by(.metadata.creationTimestamp) | last | .metadata.name // ""')
if [[ -z $revision ]]; then
	echo "::notice::No ready revision of $commit from merge queue run $run. The deploy makes a new revision."
	exit 0
fi
previous=$(gcloud run services describe "$service" "${where[@]}" --format json |
	"$(dirname "$0")/serving-revision.sh" | sed -n 's/^revision=//p')
start=$(date +%s%N)
gcloud run services update-traffic "$service" "${where[@]}" --to-revisions "$revision=100" --quiet
seconds=$(awk -v ns=$(($(date +%s%N) - start)) 'BEGIN { printf "%.1f", ns / 1e9 }')
printf 'previous_revision=%s\nrevision=%s\n' "$previous" "$revision" >>"$out"
echo "Shifted $service traffic from \`$previous\` to \`$revision\` in ${seconds}s." | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

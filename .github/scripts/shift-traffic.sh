#!/usr/bin/env bash
# Sends all traffic of a Cloud Run service to the revision that merge queue run <run> deployed without traffic for <commit>, when it runs the image that $IMAGE:<commit> names, the tag a release promotes. Writes no outputs otherwise, so the caller deploys a new revision.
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

digest=$(gcloud artifacts docker images describe "${IMAGE:?}:$commit" --project "$PROJECT_ID" \
	--format 'value(image_summary.digest)' 2>/dev/null) || digest=
revision=
if [[ -n $digest ]]; then
	revision=$(gcloud run revisions list --service "$service" "${where[@]}" --filter "metadata.labels.commit-sha=$commit" --format json |
		jq -r --arg prefix "$service-q$run-" --arg image "$IMAGE@$digest" '[.[] | select((.metadata.name | startswith($prefix))
			and .spec.containers[0].image == $image
			and any(.status.conditions[]?; .type == "Ready" and .status == "True"))]
			| sort_by(.metadata.creationTimestamp) | last | .metadata.name // ""')
fi
if [[ -z $revision ]]; then
	echo "::notice::No ready revision of $commit from merge queue run $run runs $IMAGE:$commit (${digest:-no such tag}). The deploy makes a new revision."
	exit 0
fi
previous=$(gcloud run services describe "$service" "${where[@]}" --format json |
	"$(dirname "$0")/serving-revision.sh" | sed -n 's/^revision=//p')
start=$(date +%s%N)
gcloud run services update-traffic "$service" "${where[@]}" --to-revisions "$revision=100" --quiet
seconds=$(awk -v ns=$(($(date +%s%N) - start)) 'BEGIN { printf "%.1f", ns / 1e9 }')
printf 'previous_revision=%s\nrevision=%s\n' "$previous" "$revision" >>"$out"
echo "Shifted $service traffic from \`$previous\` to \`$revision\` in ${seconds}s." | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

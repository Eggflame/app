#!/usr/bin/env bash
# Refuses to release <sha> when a push run of the devserver workflow on main rolled it back, unless a later push run on main deployed and passed. Drills run through workflow_dispatch and fail on purpose, so they never count.
set -euo pipefail
commit=${1:?}
repo=${GITHUB_REPOSITORY:?}
workflow="repos/$repo/actions/workflows/devserver.yaml/runs?event=push&branch=main&per_page=100"
fail() {
	echo "::error::$1"
	exit 1
}
api() { gh api "$@" || fail "Could not read the devserver runs, so the release of $commit is unchecked."; }
job_results() { api "repos/$repo/actions/runs/$1/jobs?filter=all&per_page=100" --jq "$2"; }

runs=$(api "$workflow&head_sha=$commit" --jq '.workflow_runs[] | [.id, .status, .created_at] | @tsv')
[[ -n $runs ]] || {
	echo "No devserver run on main for $commit."
	exit 0
}
rolled_back=
while IFS=$'\t' read -r id status created; do
	[[ $status == completed ]] || fail "The devserver run $id of $commit is still running. Wait for it, then release."
	hit=$(job_results "$id" '.jobs[] | select(.name == "app-rollback" and .conclusion == "success") | .name')
	if [[ -n $hit ]]; then
		rolled_back=$id
		since=$created
	fi
done <<< "$runs"
[[ -n $rolled_back ]] || {
	echo "No devserver run of $commit rolled back."
	exit 0
}

later=$(api "$workflow&status=success&created=>$since" --jq '.workflow_runs[] | select(.head_sha != "'"$commit"'") | .id')
for id in $later; do
	hit=$(job_results "$id" '.jobs[] | select(.name == "app-deploy / deploy" and .conclusion == "success") | .name')
	if [[ -n $hit ]]; then
		echo "The devserver rolled back $commit (run $rolled_back), and a later run $id on main deployed and passed."
		exit 0
	fi
done
fail "The devserver rolled back $commit (run $rolled_back) and no later run on main deployed and passed. Do not release it."

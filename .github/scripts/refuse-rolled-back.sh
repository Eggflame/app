#!/usr/bin/env bash
# Refuses to release <sha> when any attempt of a push run of the devserver workflow on main rolled it back. No later run lifts it: release a later commit instead. Drills run through workflow_dispatch and fail on purpose, so they never count.
set -euo pipefail
commit=${1:?}
repo=${GITHUB_REPOSITORY:?}
workflow="repos/$repo/actions/workflows/devserver.yaml/runs?event=push&branch=main&per_page=100"
fail() {
	echo "::error::$1"
	exit 1
}
api() { gh api "$@" || fail "Could not read the devserver runs, so the release of $commit is unchecked."; }

runs=$(api "$workflow&head_sha=$commit" --jq '.workflow_runs[] | [.id, .status] | @tsv')
[[ -n $runs ]] || {
	echo "No devserver run on main for $commit."
	exit 0
}
while IFS=$'\t' read -r id status; do
	[[ $status == completed ]] || fail "The devserver run $id of $commit is still running. Wait for it, then release."
	hit=$(api "repos/$repo/actions/runs/$id/jobs?filter=all&per_page=100" --jq '.jobs[] | select(.name == "app-rollback" and .conclusion == "success") | .name')
	[[ -z $hit ]] || fail "The devserver rolled back $commit (run $id). Never release it. Release a later commit."
done <<< "$runs"
echo "No devserver run of $commit rolled back."

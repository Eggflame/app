#!/usr/bin/env bash
# Prints the id of the newest successful pull request run from this repository that built the app image for the given tree.
# Runs from forks are skipped: their workflow code is untrusted.
set -euo pipefail
tree=$1
repo=${GITHUB_REPOSITORY:?}
expected=$(printf 'pull_request\tsuccess\t.github/workflows/devserver.yaml\t%s' "$repo")

for run in $(gh api "repos/$repo/actions/artifacts?name=app-image-$tree&per_page=30" \
	--jq '.artifacts | sort_by(.created_at) | reverse | .[] | select(.expired | not) | .workflow_run.id'); do
	actual=$(gh api "repos/$repo/actions/runs/$run" \
		--jq '[.event, .conclusion, .path, .head_repository.full_name] | @tsv')
	if [[ $actual == "$expected" ]]; then
		echo "$run"
		exit 0
	fi
	echo "Skipping run $run: $actual" >&2
done

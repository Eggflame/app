#!/usr/bin/env bash
# The head check stops another branch from uploading an image under this tree's name. Fork runs are skipped: their workflow code is untrusted.
set -uo pipefail
tree=$1
head=$2
repo=${GITHUB_REPOSITORY:?}
expected=$(printf 'pull_request\tsuccess\t.github/workflows/devserver.yaml\t%s\t%s' "$repo" "$head")
if ! runs=$(gh api "repos/$repo/actions/artifacts?name=app-image-$tree&per_page=30" \
	--jq '.artifacts | sort_by(.created_at) | reverse | .[] | select(.expired | not) | .workflow_run.id'); then
	echo "::warning::Could not list the app image artifacts." >&2
	exit 0
fi
for run in $runs; do
	if ! actual=$(gh api "repos/$repo/actions/runs/$run" \
		--jq '[.event, .conclusion, .path, .head_repository.full_name, .head_sha] | @tsv'); then
		echo "::warning::Could not read run $run." >&2
		continue
	fi
	if [[ $actual == "$expected" ]]; then
		echo "$run"
		exit 0
	fi
	echo "Skipping run $run: $actual" >&2
done

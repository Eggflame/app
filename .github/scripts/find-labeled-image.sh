#!/usr/bin/env bash
# A labeled run checks out a fresh merge commit, so its tree rarely matches the artifact name; the PR head commit finds CI's image instead.
set -euo pipefail
head=${1:?}
repo=${GITHUB_REPOSITORY:?}
fail() {
	echo "::error::$1 A preview needs a passing CI run for a commit that changes app code. Push such a commit, or add the label again after CI passes." >&2
	exit 1
}
run=$(gh api "repos/$repo/actions/workflows/devserver.yaml/runs?event=pull_request&head_sha=$head&per_page=30" \
	--jq "[.workflow_runs[] | select(.head_repository.full_name == \"$repo\")] | max_by(.created_at) | .id // empty")
[[ -n $run ]] || fail "No CI run for $head."
gh run watch "$run" --repo "$repo" --interval 30 >/dev/null || true
conclusion=$(gh api "repos/$repo/actions/runs/$run" --jq '.conclusion // ""')
[[ $conclusion == success ]] || fail "CI run $run for $head ended with '$conclusion'."
artifact=$(gh api "repos/$repo/actions/runs/$run/artifacts?per_page=100" \
	--jq '[.artifacts[] | select((.name | startswith("app-image-")) and (.expired | not)) | .name] | first // empty')
[[ -n $artifact ]] || fail "CI run $run has no app image."
printf 'APP_IMAGE_RUN_ID=%s\nAPP_IMAGE_ARTIFACT=%s\n' "$run" "$artifact"

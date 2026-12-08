#!/usr/bin/env bash
# Prints hotfix=true when the commits from <base> to <head> hold one that skipped the full e2e suite as a pull request, or one it cannot check.
set -uo pipefail
base=$1
head=$2
here=$(dirname "$0")
run_full_suite() {
	echo "::warning::$1 The full e2e suite runs after the deploy." >&2
	echo "hotfix=true"
	exit 0
}
[[ -n $base ]] || run_full_suite "No earlier successful devserver run to compare with."
commits=$(gh api "repos/${GITHUB_REPOSITORY:?}/compare/$base...$head" \
	--jq 'if .total_commits == (.commits | length) then .commits[].sha else error("too many commits") end') ||
	run_full_suite "Could not list the commits since $base."
field() { jq -r "$1 // \"\"" <<< "$pr"; }
for commit in $commits; do
	pr=$(gh api "repos/$GITHUB_REPOSITORY/commits/$commit/pulls" --jq '[.[] | select(.merged_at != null)][0] // empty') ||
		run_full_suite "Could not find the pull request of $commit."
	[[ -n $pr ]] || run_full_suite "$commit has no merged pull request."
	if [[ $("$here/is-hotfix.sh" "$(field .head.ref)" "$(field .head.repo.full_name)" "$(field .base.ref)") == hotfix=true ]]; then
		run_full_suite "$commit comes from the hotfix pull request #$(field .number)."
	fi
done
echo "hotfix=false"

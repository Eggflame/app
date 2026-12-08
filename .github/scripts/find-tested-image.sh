#!/usr/bin/env bash
# Prints the run that built and tested the app image for <sha>. A drill may take an older commit's image when no commit since then changes the image or the deploy.
set -uo pipefail
commit=$1
tree=$2
drill=${3:-}
here=$(dirname "$0")
repo=${GITHUB_REPOSITORY:?}
lookup() {
	local run head
	run=$("$here/find-pr-image.sh" "$tree" "$commit" merge_group)
	if [[ -z $run ]]; then
		head=$(gh api "repos/$repo/commits/$commit/pulls" --jq '[.[] | select(.merged_at != null)][0].head.sha // ""') || head=
		[[ -n $head ]] && run=$("$here/find-pr-image.sh" "$tree" "$head")
	fi
	echo "$run"
}
found() {
	echo "run_id=$1"
	echo "artifact=app-image-$tree"
	exit 0
}
head_tree=$tree
for step in {1..20}; do
	run=$(lookup)
	[[ -n $run ]] && found "$run"
	[[ -n $drill && $step -lt 20 ]] || break
	info=$(gh api "repos/$repo/commits/$commit" --jq '[(.parents | length), (.parents[0].sha // ""), (.files | length)] | @tsv') || break
	IFS=$'\t' read -r parents parent files <<< "$info"
	[[ $parents == 1 && $files -lt 300 ]] || break
	paths=$(gh api "repos/$repo/commits/$commit" --jq '.files[] | .filename, (.previous_filename // empty)') || break
	flags=$("$here/changed-paths.sh" <<< "$paths") || break
	[[ $flags == *app_image=true* || $flags == *app_deploy=true* ]] && break
	echo "$commit changes neither the image nor the deploy, so the drill may use the image of $parent." >&2
	commit=$parent
	tree=$(gh api "repos/$repo/commits/$commit" --jq .commit.tree.sha) || break
done
tree=$head_tree
found ""

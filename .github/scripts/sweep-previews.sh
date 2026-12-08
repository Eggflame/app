#!/usr/bin/env bash
# Removes the previews of every PR that is no longer open: its tag, then its revisions. The image repository deletes the images after 7 days.
set -euo pipefail
: "${GITHUB_REPOSITORY:?}"
service=preview
region=europe-west1
project=eggflame
gcloud_args=(--region "$region" --project "$project")

is_open() {
	[[ $(gh api "repos/$GITHUB_REPOSITORY/pulls/$1" --jq .state) == open ]]
}

closed=()
revisions=$(gcloud run revisions list --service "$service" "${gcloud_args[@]}" --format json |
	jq -r '.[] | select(.metadata.labels.pr) | "\(.metadata.labels.pr) \(.metadata.name)"')
for pr in $(cut -d' ' -f1 <<<"$revisions" | sort -un); do
	is_open "$pr" || closed+=("$pr")
done
tags=$(gcloud run services describe "$service" "${gcloud_args[@]}" --format json |
	jq -r '.status.traffic[] | .tag // empty | select(test("^pr-[0-9]+$"))')
for tag in $tags; do
	pr=${tag#pr-}
	[[ " ${closed[*]} " == *" $pr "* ]] || is_open "$pr" || closed+=("$pr")
done
if ((${#closed[@]} == 0)); then
	echo "No previews of closed PRs."
	exit 0
fi
echo "Closed PRs with previews: ${closed[*]}"

remove=()
for pr in "${closed[@]}"; do
	grep -qx "pr-$pr" <<<"$tags" && remove+=("pr-$pr")
done
if ((${#remove[@]} > 0)); then
	gcloud run services update-traffic "$service" "${gcloud_args[@]}" --remove-tags "$(
		IFS=,
		echo "${remove[*]}"
	)"
fi
for pr in "${closed[@]}"; do
	for revision in $(awk -v pr="$pr" '$1 == pr { print $2 }' <<<"$revisions"); do
		gcloud run revisions delete "$revision" "${gcloud_args[@]}" --quiet
	done
done

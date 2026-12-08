#!/usr/bin/env bash
set -euo pipefail
: "${GITHUB_REPOSITORY:?}"
service=preview
region=europe-west1
project=eggflame
gcloud_args=(--quiet --region "$region" --project "$project")

revisions=$(gcloud run revisions list --service "$service" "${gcloud_args[@]}" --format json |
	jq -r '.[] | select(.metadata.labels.pr) | "\(.metadata.labels.pr) \(.metadata.name)"')
described=$(gcloud run services describe "$service" "${gcloud_args[@]}" --format json)
tags=$(jq -r '.spec.traffic[] | .tag // empty | select(test("^pr-[0-9]+$"))' <<<"$described")
latest=$(jq -r '.status.latestCreatedRevisionName // empty' <<<"$described")

prs=$({
	cut -d' ' -f1 <<<"$revisions"
	sed 's/^pr-//' <<<"$tags"
} | grep -E '^[0-9]+$' | sort -un || true)
closed=()
for pr in $prs; do
	state=$(gh api "repos/$GITHUB_REPOSITORY/pulls/$pr" --jq .state)
	case $state in
	open) ;;
	closed) closed+=("$pr") ;;
	*)
		echo "PR $pr has state '$state'." >&2
		exit 1
		;;
	esac
done
if ((${#closed[@]} == 0)); then
	echo "No previews of closed PRs."
	exit 0
fi
echo "Closed PRs with previews: ${closed[*]}"

remove=()
for pr in "${closed[@]}"; do
	if grep -qx "pr-$pr" <<<"$tags"; then
		remove+=("pr-$pr")
	fi
done
if ((${#remove[@]} > 0)); then
	gcloud run services update-traffic "$service" "${gcloud_args[@]}" --remove-tags "$(
		IFS=,
		echo "${remove[*]}"
	)"
fi

failed=0
for pr in "${closed[@]}"; do
	while read -r revision; do
		[[ -n $revision ]] || continue
		if [[ $revision == "$latest" ]]; then
			echo "Kept $revision: Cloud Run cannot delete the latest created revision. It has no tag, and the next deploy replaces it."
			continue
		fi
		gcloud run revisions delete "$revision" "${gcloud_args[@]}" || {
			echo "::warning::Could not delete revision $revision." >&2
			failed=1
		}
	done < <(awk -v pr="$pr" '$1 == pr { print $2 }' <<<"$revisions")
done
exit "$failed"

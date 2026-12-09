#!/usr/bin/env bash
# APP_IMAGE_RUN_ID loads the image that an earlier run uploaded, such as the pull request run of a merged commit. APP_IMAGE_ARTIFACT names it when the checkout's tree differs from that run's.
set -euo pipefail
image=$1
artifact=${APP_IMAGE_ARTIFACT:-"app-image-$(git rev-parse 'HEAD^{tree}')"}
source_run=${APP_IMAGE_RUN_ID:-$GITHUB_RUN_ID}
run="repos/$GITHUB_REPOSITORY/actions/runs/$source_run"
for attempt in $(seq 1 200); do
	if [[ $(gh api "$run/artifacts?name=$artifact" --jq .total_count) -gt 0 ]]; then
		dir=$(mktemp -d)
		for try in $(seq 1 10); do
			gh run download "$source_run" --name "$artifact" --dir "$dir" && break
			((try < 10)) || exit 1
			sleep 2
		done
		echo "Manifest digest: $(skopeo inspect --format '{{.Digest}}' "oci-archive:$dir/app-image.tar")"
		if [[ $image == *.tar ]]; then
			mv "$dir/app-image.tar" "$image"
		else
			skopeo copy --quiet "oci-archive:$dir/app-image.tar" "docker-daemon:$image"
		fi
		rm -rf "$dir"
		exit 0
	fi
	if [[ $source_run != "$GITHUB_RUN_ID" ]]; then
		echo "Run $source_run has no $artifact." >&2
		exit 1
	fi
	if ((attempt % 5 == 0)); then
		state=$(gh api "$run/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100" \
			--jq '.jobs[] | select(.name == "app-image") | .conclusion // ""')
		if [[ -n $state && $state != success ]]; then
			echo "The app-image job finished with $state." >&2
			exit 1
		fi
	fi
	sleep 3
done
echo "No $artifact after 10 minutes." >&2
exit 1

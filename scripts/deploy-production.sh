#!/usr/bin/env bash
# Fallback for when GitHub Actions cannot deploy. See docs/engineering/releasing.md.
set -euo pipefail

PROJECT=eggflame
REGION=europe-west1
REGISTRY=europe-west1-docker.pkg.dev
REPOSITORY=$REGISTRY/eggflame/app

usage() {
	echo "Usage: scripts/deploy-production.sh <app|redirect> <release-tag>" >&2
	exit 2
}

[[ $# -eq 2 ]] || usage
target=$1
tag=$2

case $target in
app)
	service=production
	context=.
	;;
redirect)
	service=redirect
	context=services/redirect
	;;
*) usage ;;
esac

repo_root=$(git rev-parse --show-toplevel)

if ! git -C "$repo_root" fetch --quiet --tags origin 2>/dev/null; then
	echo "Could not fetch tags from origin. Using the local tags." >&2
fi

if ! commit=$(git -C "$repo_root" rev-parse --quiet --verify "refs/tags/$tag^{commit}"); then
	echo "$tag is not a tag. Deploy only a release tag." >&2
	exit 1
fi

image=$REPOSITORY/$service:$commit
gcloud_target=(--project "$PROJECT" --region "$REGION")

current_revision=$(gcloud run services describe "$service" "${gcloud_target[@]}" \
	--format 'value(status.latestReadyRevisionName)')

rollback="gcloud run services update-traffic $service --to-revisions $current_revision=100 --project $PROJECT --region $REGION"

cat <<SUMMARY
Service:          $service ($PROJECT, $REGION)
Tag:              $tag
Commit:           $commit
Image:            $image
Current revision: $current_revision
Rollback:         $rollback
SUMMARY

read -r -p "Type the tag to build and deploy it: " answer
if [[ $answer != "$tag" ]]; then
	echo "Aborted. Nothing was built or deployed." >&2
	exit 1
fi

workdir=$(mktemp -d)
trap 'rm -rf "$workdir"' EXIT
git -C "$repo_root" archive "$commit" | tar -x -C "$workdir"

if [[ $target == app && -x "$workdir/scripts/build-standalone.sh" ]]; then
	node_image=$(sed -n 's/^ARG NODE_IMAGE=//p' "$workdir/Dockerfile")
	pnpm_version=$(sed -n 's/.*"packageManager": "\(pnpm@[^"]*\)".*/\1/p' "$workdir/package.json")
	docker run --rm \
		--platform linux/amd64 \
		--user "$(id -u):$(id -g)" \
		--env HOME=/tmp \
		--volume "$workdir:/app" \
		--workdir /app \
		"$node_image" \
		npm exec --yes --package="$pnpm_version" -- scripts/build-standalone.sh
fi

gcloud auth configure-docker "$REGISTRY" --quiet
docker buildx build \
	--platform linux/amd64 \
	--provenance=false \
	--sbom=false \
	--tag "$image" \
	--push \
	"$workdir/$context"

gcloud run deploy "$service" --image "$image" "${gcloud_target[@]}"
gcloud run services update-traffic "$service" --to-latest "${gcloud_target[@]}"

cat <<DONE
Deployed $tag ($commit) to $service.
To roll back to the previous revision:
  $rollback
DONE

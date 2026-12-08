#!/usr/bin/env bash
set -euo pipefail
: "${TAG:?}" "${IMAGE:?}" "${SEED_FILE:?}" "${MONGO_IMAGE:?}"
service=preview
region=europe-west1
project=eggflame
gcloud_args=(--quiet --region "$region" --project "$project")

service_url=$(gcloud run services describe "$service" "${gcloud_args[@]}" --format 'value(status.url)')
url="https://$TAG---${service_url#https://}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

jq -n --arg url "$url" --arg secret "$(openssl rand -hex 32)" '{
	NODE_ENV: "development",
	DATABASE_URL: "mongodb://127.0.0.1:27017/preview?replicaSet=rs0&directConnection=true",
	BETTER_AUTH_SECRET: $secret,
	BETTER_AUTH_URL: $url,
	NEXT_PUBLIC_APP_URL: $url,
	NEXT_PUBLIC_API_URL: $url,
	SHORT_LINK_BASE_URL: $url,
	STRIPE_API_KEY: "sk_test_preview_disabled",
	STRIPE_PLATFORM_WEBHOOK_SECRET: "whsec_preview_disabled",
	STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_preview_disabled"
}' >"$work/app.yaml"
jq -n --rawfile seed "$SEED_FILE" --rawfile init scripts/preview-mongo.sh \
	'{PREVIEW_SEED: $seed, PREVIEW_INIT: $init}' >"$work/mongo.yaml"

transient() {
	grep -qiE 'conflict|aborted|unavailable|in progress|deadline|try again|internal error|429|503' "$work/err"
}

retry() {
	local attempt
	for attempt in 1 2 3 4 5; do
		if "$@" 2>"$work/err"; then
			cat "$work/err" >&2
			return 0
		fi
		cat "$work/err" >&2
		if ! transient || ((attempt == 5)); then
			return 1
		fi
		echo "Attempt $attempt failed with a transient error. Retrying in $((attempt * 5)) s." >&2
		sleep $((attempt * 5))
	done
}

suffix="$TAG-$(openssl rand -hex 3)"
revision="$service-$suffix"
deploy() {
	gcloud run deploy "$service" "${gcloud_args[@]}" \
		--no-traffic --revision-suffix "$suffix" \
		--max-instances 1 --min-instances 0 --cpu-throttling --no-cpu-boost \
		--service-account "run-app-preview@$project.iam.gserviceaccount.com" \
		--labels "pr=${TAG#pr-}" \
		--add-volume name=mongo,type=in-memory,size-limit=384Mi \
		--container app --image "$IMAGE" --port 8080 --cpu 1 --memory 512Mi \
		--env-vars-file "$work/app.yaml" --depends-on mongo \
		--startup-probe httpGet.path=/api/v0/health,httpGet.port=8080,periodSeconds=2,timeoutSeconds=2,failureThreshold=60 \
		--container mongo --image "$MONGO_IMAGE" --cpu 1 --memory 1Gi \
		--command bash --args=-c,'eval "$PREVIEW_INIT"' \
		--env-vars-file "$work/mongo.yaml" \
		--add-volume-mount volume=mongo,mount-path=/data/db \
		--startup-probe tcpSocket.port=27017,periodSeconds=2,timeoutSeconds=1,failureThreshold=60
}

if ! retry deploy; then
	echo "::error::Revision $revision did not start. Its container logs are in Cloud Logging under service $service." >&2
	gcloud run revisions delete "$revision" "${gcloud_args[@]}" >/dev/null 2>&1 || true
	exit 1
fi
retry gcloud run services update-traffic "$service" "${gcloud_args[@]}" --update-tags "$TAG=$revision"

served=$(gcloud run services describe "$service" "${gcloud_args[@]}" --format json |
	jq -r --arg tag "$TAG" '.status.traffic[] | select(.tag == $tag) | .url')
[[ $served == "$url" ]] || {
	echo "Tag $TAG serves $served, expected $url." >&2
	exit 1
}
echo "url=$url" >>"${GITHUB_OUTPUT:-/dev/null}"
echo "$url"

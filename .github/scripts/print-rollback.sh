#!/usr/bin/env bash
# Prints the commands that roll a production Cloud Run service back to the revision that served before this run. It runs none of them.
set -euo pipefail
service=$1
previous=${2-}
where="--project eggflame --region europe-west1"
if [[ -z $previous ]]; then
	previous='<previous revision>'
	find_previous="gcloud run revisions list --service $service $where"
fi
{
	echo "### Smoke checks failed for \`$service\`"
	echo
	echo "Nothing was rolled back. First check in docs/engineering/releasing.md § Smoke checks that a rollback is safe. Then run:"
	echo
	echo '```sh'
	[[ -z ${find_previous-} ]] || echo "$find_previous"
	echo "gcloud run services update-traffic $service --to-revisions $previous=100 $where"
	echo '```'
	echo
	echo "That pins traffic. Once the fix is deployed, run:"
	echo
	echo '```sh'
	echo "gcloud run services update-traffic $service --to-latest $where"
	echo '```'
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

#!/usr/bin/env bash
# Reads the plan that the phase check logged in the execution <execution> of the Cloud Run Job <job>.
#   digest: prints the plan's digest, for the phase tasks-run. Never echo it: it stays out of the public GitHub log.
#   summary: writes how many pending tasks would write to the job summary and to the step output `writes`. Ids and counts stay in Cloud Logging.
set -euo pipefail
mode=$1
job=$2
execution=$3
[[ $job =~ ^[a-z0-9-]+$ && $execution =~ ^[a-z0-9-]+$ ]] || { echo "::error::No plan execution to read. Re-run all jobs of the workflow."; exit 1; }
filter="resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$job\" AND labels.\"run.googleapis.com/execution_name\"=\"$execution\" AND jsonPayload.message=\"Release plan\""
entry=""
for _ in {1..24}; do
	entries=$(gcloud logging read "$filter" --project "${PROJECT_ID:?}" --freshness 30d --limit 2 --format json)
	if (($(jq 'length' <<<"$entries") > 1)); then
		echo "::error::The log of $job execution $execution holds more than one release plan, so it cannot be trusted. Re-run all jobs of the workflow."
		exit 1
	fi
	entry=$(jq -c '.[0].jsonPayload // empty' <<<"$entries")
	[[ -n $entry ]] && break
	sleep 5
done
if [[ -z $entry ]]; then
	echo "::error::No release plan in the log of $job execution $execution. Re-run all jobs of the workflow."
	exit 1
fi
case $mode in
digest)
	digest=$(jq -r '.releasePlanDigest // empty' <<<"$entry")
	[[ $digest =~ ^[0-9a-f]{64}$ ]] || { echo "::error::The release plan has no valid digest."; exit 1; }
	printf '%s' "$digest"
	;;
summary)
	writes=$(jq -r '.releasePlanWrites // empty' <<<"$entry")
	pending=$(jq -r '.releasePlanTasks | length' <<<"$entry")
	[[ $writes =~ ^[0-9]+$ && $pending =~ ^[0-9]+$ ]] || { echo "::error::The release plan has no valid count of writing tasks."; exit 1; }
	echo "writes=$writes" >>"${GITHUB_OUTPUT:-/dev/null}"
	if ((writes > 0)); then
		line="Data: $writes of $pending pending tasks change data. Approval needed."
	else
		line="Data: $writes of $pending pending tasks change data."
	fi
	echo "$line" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
	;;
*)
	echo "Usage: release-plan.sh digest|summary <job> <execution>" >&2
	exit 2
	;;
esac

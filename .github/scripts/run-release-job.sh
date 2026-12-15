#!/usr/bin/env bash
# Runs the Cloud Run Job <job> once and waits for it. The job's log stays in Cloud Logging: the GitHub log is public, so the summary gets only the result and a link.
# PHASE names the release-job phase; the deploy does not wait for sync-webhooks. With PLAN_DIGEST set, the execution gets it as RELEASE_PLAN_DIGEST. Writes the execution's name to the step output `execution`.
set -euo pipefail
job=$1
where=(--region "${REGION:?}" --project "${PROJECT_ID:?}")
overrides=()
if [[ -n ${PLAN_DIGEST:-} ]]; then
	[[ $PLAN_DIGEST =~ ^[0-9a-f]{64}$ ]] || { echo "::error::The plan digest is malformed."; exit 1; }
	overrides=(--update-env-vars "RELEASE_PLAN_DIGEST=$PLAN_DIGEST")
fi
status=0
execution=$(gcloud run jobs execute "$job" "${where[@]}" "${overrides[@]}" --wait --format 'value(metadata.name)') || status=$?
if [[ -z $execution ]]; then
	execution=$(gcloud run jobs executions list --job "$job" "${where[@]}" --limit 1 --sort-by '~metadata.creationTimestamp' --format 'value(metadata.name)')
fi
echo "execution=$execution" >> "${GITHUB_OUTPUT:-/dev/null}"
query=$(jq -rn --arg job "$job" --arg execution "$execution" \
	'"resource.type=\"cloud_run_job\" resource.labels.job_name=\"\($job)\" labels.\"run.googleapis.com/execution_name\"=\"\($execution)\"" | @uri')
logs="https://console.cloud.google.com/logs/query;query=$query?project=$PROJECT_ID"
if ((status == 0)); then
	echo "Release job \`$job\` passed. [Its log]($logs) is in Cloud Logging." | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
else
	if [[ ${PHASE:-} == sync-webhooks ]]; then
		outcome="The deploy does not wait for this job: fix the endpoint, then re-run this job."
	else
		outcome="Nothing deployed."
	fi
	echo "Release job \`$job\` failed. [Its log]($logs) in Cloud Logging says what to fix. $outcome" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
	echo "::error::Release job $job failed (execution ${execution:-unknown}). See its log in Cloud Logging."
fi
exit "$status"

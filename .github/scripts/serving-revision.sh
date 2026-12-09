#!/usr/bin/env bash
# Reads `gcloud run services describe --format json` on stdin. Prints the revision with the most traffic.
set -euo pipefail
jq -r '.status.traffic // [] | map(select(.percent != null)) |
	"revision=\(max_by(.percent).revisionName // "")"'

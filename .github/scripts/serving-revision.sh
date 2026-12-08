#!/usr/bin/env bash
# Reads `gcloud run services describe --format json` on stdin. Prints the revision with the most traffic, and pinned=true unless the latest revision gets all of it.
set -euo pipefail
jq -r '.status.traffic // [] | map(select(.percent != null)) |
	"revision=\(max_by(.percent).revisionName // "")",
	"pinned=\(any(.latestRevision == true and .percent == 100) | not)"'

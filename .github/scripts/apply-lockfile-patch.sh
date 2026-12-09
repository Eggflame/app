#!/usr/bin/env bash
# Applies the Dependabot lockfile repair patch, then fails unless it only modified the lockfiles and package.json files in place.
set -euo pipefail
git apply "$1"
bad=$(git status --porcelain --no-renames --untracked-files=all | grep -vxE ' M (services/redirect/)?(pnpm-lock\.yaml|package\.json)' || true)
if [[ -n $bad ]]; then
	echo "The repair may only modify pnpm-lock.yaml and package.json. It also changed:" >&2
	echo "$bad" >&2
	exit 1
fi
if [[ -n $(git diff --summary) ]]; then
	echo "The repair may not change a file mode:" >&2
	git diff --summary >&2
	exit 1
fi

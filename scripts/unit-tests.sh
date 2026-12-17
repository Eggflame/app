#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if (($#)); then
	exec vitest run "$@"
fi

if base=$(git merge-base origin/main HEAD 2>/dev/null); then
	changed=$(git diff --no-renames --name-only "$base")
	untracked=$(git ls-files --others --exclude-standard)
	tooling=$(printf '%s\n%s\n' "$changed" "$untracked" | .github/scripts/changed-paths.sh | sed -n 's/^tooling=//p')
else
	tooling=true
fi

if [[ $tooling == true ]]; then
	exec vitest run --project app --project tooling
fi
echo "No tooling file differs from origin/main, so only the app tests run. pnpm test:tooling runs the rest." >&2
exec vitest run --project app

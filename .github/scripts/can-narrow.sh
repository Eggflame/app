#!/usr/bin/env bash
set -euo pipefail

narrow=true

while IFS= read -r file || [[ -n $file ]]; do
	[[ -z $file ]] && continue

	case $file in
	docs/* | .vscode/* | *.md | tests/e2e/*.spec.ts | tests/api/*.spec.ts | *.test.ts | *.test.tsx | \
		src/features/brand-app/components/* | src/features/brands/components/* | \
		src/features/campaigns/components/* | src/features/creator-app/components/* | \
		src/features/creators/components/* | src/features/deliverables/components/* | \
		src/features/notifications/components/* | src/features/team/components/*) ;;
	*) narrow=false ;;
	esac
done

echo "narrow=$narrow"

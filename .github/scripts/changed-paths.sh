#!/usr/bin/env bash
set -euo pipefail

all=false workflows=false app_checks=false tooling=false integration=false app_image=false app_deploy=false redirect=false cache=false codeql=false

while IFS= read -r file || [[ -n $file ]]; do
	[[ -z $file ]] && continue

	case $file in
	.github/workflows/* | .github/actions/* | .github/scripts/changed-paths.sh | .github/scripts/can-narrow.sh)
		all=true
		;;
	esac

	case $file in
	.github/workflows/* | .github/actions/* | .github/dependabot.yml | .github/zizmor.yml | .github/actionlint.yaml | .github/scripts/install-tool.sh) workflows=true ;;
	esac

	case $file in
	services/redirect/*) redirect=true ;;
	esac

	case $file in
	pnpm-lock.yaml | services/redirect/pnpm-lock.yaml) cache=true ;;
	esac

	case $file in
	Dockerfile | .dockerignore | scripts/build-standalone.sh | scripts/smoke-image.sh | scripts/check-health.sh | scripts/check-response.sh | tests/fakes/* | \
		prisma/* | next.config.ts | package.json | pnpm-lock.yaml) app_image=true ;;
	esac

	case $file in
	*.md | docs/* | .vscode/* | .github/dependabot.yml | .github/zizmor.yml | .github/actionlint.yaml | \
		tests/* | src/test/* | *.test.ts | *.test.tsx | */__mocks__/* | \
		.gitignore | .dockerignore | env.example | Dockerfile | docker-compose.yml) ;;
	*) codeql=true ;;
	esac

	case $file in
	*.md | docs/* | .vscode/* | .github/* | services/redirect/* | \
		.gitignore | .dockerignore | env.example | Dockerfile | docker-compose.yml) ;;
	*) app_checks=true ;;
	esac

	case $file in
	src/test/*) tooling=true ;;
	src/*/*) ;;
	src/*.test.ts | src/*.test.tsx) tooling=true ;;
	src/* | public/* | prisma/* | lint/* | tests/integration/* | tests/fakes/* | tests/contract/*) ;;
	*) tooling=true ;;
	esac

	case $file in
	*.md | *.css | docs/* | public/* | .vscode/* | .github/* | services/redirect/* | tests/e2e/* | tests/api/* | \
		.gitignore | .dockerignore | env.example | Dockerfile | docker-compose.yml | playwright.config.ts) ;;
	*) integration=true ;;
	esac

	case $file in
	scripts/build-standalone.sh) app_deploy=true ;;
	*.md | *.test.ts | *.test.tsx | docs/* | tests/* | scripts/* | lint/* | .vscode/* | .github/* | services/redirect/* | \
		.gitignore | env.example | docker-compose.yml | biome.json | playwright.config.ts | vitest.config.ts) ;;
	*) app_deploy=true ;;
	esac
done

if [[ $app_deploy == true ]]; then
	cache=true
fi

if [[ $all == true ]]; then
	workflows=true app_checks=true tooling=true integration=true app_image=true app_deploy=true redirect=true cache=true codeql=true
fi

echo "workflows=$workflows"
echo "app_checks=$app_checks"
echo "tooling=$tooling"
echo "integration=$integration"
echo "app_image=$app_image"
echo "app_deploy=$app_deploy"
echo "redirect=$redirect"
echo "cache=$cache"
echo "codeql=$codeql"

#!/usr/bin/env bash
# Builds the Next.js standalone output that the Dockerfile packs.
# Run it on linux/amd64 with glibc: the native packages it installs go into the image as they are.
set -euo pipefail
cd "$(dirname "$0")/.."

export MONGOMS_DISABLE_POSTINSTALL=1
export NEXT_TELEMETRY_DISABLED=1

# Next.js inlines NEXT_PUBLIC_* at build time. One image serves CI, the devserver and production, so each sets it at runtime.
if [[ -n ${NEXT_PUBLIC_APP_URL:-} ]]; then
	echo "Unset NEXT_PUBLIC_APP_URL: the image reads it at runtime."
	exit 1
fi

pnpm install --frozen-lockfile
pnpm db:generate
# `next build` evaluates the env schema, so it needs a placeholder database URL.
DATABASE_URL=test SKIP_BUILD_TYPECHECK=true pnpm build

# The app uses the native MongoDB query engine. The WebAssembly engines are for other databases.
rm -f .next/standalone/node_modules/.pnpm/@prisma+client@*/node_modules/@prisma/client/runtime/query_compiler_bg.* \
	.next/standalone/node_modules/.pnpm/@prisma+client@*/node_modules/@prisma/client/runtime/query_engine_bg.*

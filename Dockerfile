ARG BUILD_PLATFORM=linux/amd64
ARG NODE_IMAGE=node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f

FROM --platform=${BUILD_PLATFORM} ${NODE_IMAGE} AS node
RUN apk add --no-cache libc6-compat openssl

FROM node AS base
RUN npm install -g corepack@latest && corepack enable pnpm
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Placeholder required because `next build` evaluates the env schema at build time.
ENV DATABASE_URL="test"
RUN pnpm run db:generate
RUN --mount=type=cache,id=next-cache,target=/app/.next/cache pnpm build
# Alpine loads the musl builds of the native packages, so the glibc builds never run.
RUN cd .next/standalone/node_modules/.pnpm \
  && rm -rf @img+sharp-libvips-linux-x64@* @img+sharp-linux-x64@* @node-rs+argon2-linux-x64-gnu@*
# The app uses the native MongoDB query engine. The WebAssembly engines are for other databases.
RUN rm -f .next/standalone/node_modules/.pnpm/@prisma+client@*/node_modules/@prisma/client/runtime/query_compiler_bg.* \
  .next/standalone/node_modules/.pnpm/@prisma+client@*/node_modules/@prisma/client/runtime/query_engine_bg.*

FROM node AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder /app/public ./public
RUN mkdir .next && chown nextjs:nodejs .next
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --chown=nextjs:nodejs prisma ./prisma/
USER nextjs
ENV PORT=8080
ENV HOSTNAME="0.0.0.0"
EXPOSE $PORT
CMD ["node", "server.js"]
LABEL probe="1"

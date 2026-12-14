# The release job: src/scripts and its dependencies, run with tsx as a Cloud Run Job. See .github/workflows/release-job.yaml.
ARG NODE_IMAGE=node:26-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389

FROM --platform=linux/amd64 ${NODE_IMAGE}
WORKDIR /app
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm=$(node -p 'require("./package.json").packageManager') \
    && npm exec --yes --package="$pnpm" -- pnpm install --frozen-lockfile --config.store-dir=/tmp/pnpm-store \
    && rm -rf /tmp/pnpm-store /root/.npm
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
RUN node_modules/.bin/prisma generate
COPY src ./src
ENV NODE_ENV=production
USER node
ENTRYPOINT ["node_modules/.bin/tsx", "src/scripts/release-job.ts"]

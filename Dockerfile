# Packs the output of scripts/build-standalone.sh. Nothing is installed or built in the image.
ARG BUILD_PLATFORM=linux/amd64
ARG NODE_IMAGE=node:26-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389

FROM --platform=${BUILD_PLATFORM} ${NODE_IMAGE}
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=8080
ENV HOSTNAME="0.0.0.0"
# The generated Prisma client looks for its engine at the absolute build path, which only exists on the build host.
ENV PRISMA_QUERY_ENGINE_LIBRARY=/app/generated/prisma/libquery_engine-debian-openssl-3.0.x.so.node
COPY public ./public
COPY --chown=node:node .next/standalone ./
COPY --chown=node:node .next/static ./.next/static
USER node
EXPOSE $PORT
CMD ["node", "server.js"]

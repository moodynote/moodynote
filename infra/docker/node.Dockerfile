# syntax=docker/dockerfile:1.7
#
# One build for the three Node services, selected with --build-arg APP=api|realtime|worker.
# Build from the repository root:
#   docker build -f infra/docker/node.Dockerfile --build-arg APP=api -t moodynote-api .

ARG NODE_VERSION=24-alpine

FROM node:${NODE_VERSION} AS base
RUN corepack enable
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

# turbo prune keeps only this app and the workspace packages it depends on, so a change elsewhere
# does not invalidate the install layer. The API's image also carries the web app, which it serves.
FROM base AS pruner
ARG APP
COPY . .
RUN pnpm dlx turbo@2.10.7 prune "@moodynote/${APP}" $(if [ "$APP" = "api" ]; then echo "@moodynote/web"; fi) --docker

FROM base AS builder
ARG APP
# Manifests and the pruned lockfile only: editing a source file does not reinstall node_modules.
COPY --from=pruner /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile

COPY --from=pruner /app/out/full/ .
# turbo prune copies no root config but turbo.json, and every package's tsconfig extends this one.
COPY --from=pruner /app/tsconfig.base.json ./
RUN pnpm turbo run build --filter="@moodynote/${APP}" $(if [ "$APP" = "api" ]; then echo "--filter=@moodynote/web"; fi)

# A self-contained directory: production dependencies only, workspace packages resolved in place.
# The flags go after the subcommand: pnpm does not reliably accept --legacy before it.
RUN pnpm deploy --filter="@moodynote/${APP}" --prod --legacy /deploy
RUN if [ "$APP" = "api" ]; then cp -r apps/web/dist /deploy/web; fi

FROM node:${NODE_VERSION} AS runtime
ARG APP
ARG APP_VERSION=dev
WORKDIR /app

ENV NODE_ENV=production
ENV APP_VERSION=${APP_VERSION}
# Read by the API only.
ENV WEB_ROOT=/app/web

# pdftoppm draws the first page of an uploaded PDF. The Liberation fonts stand in, at the same
# widths, for the Helvetica, Times and Courier a PDF names without carrying: with no font at all,
# the text of such a page is not drawn.
RUN if [ "$APP" = "api" ]; then apk add --no-cache poppler-utils font-liberation; fi

# The worker converts uploaded videos with ffmpeg.
RUN if [ "$APP" = "worker" ]; then apk add --no-cache ffmpeg; fi

COPY --from=builder --chown=node:node /deploy .
USER node

# No dumb-init: each service installs its own SIGTERM handler, which Node runs as PID 1.
CMD ["node", "dist/main.js"]

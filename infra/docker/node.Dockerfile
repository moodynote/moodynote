# syntax=docker/dockerfile:1.7

ARG NODE_VERSION=24-alpine

FROM node:${NODE_VERSION} AS base
RUN corepack enable
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

FROM base AS pruner
ARG APP
COPY . .
RUN pnpm dlx turbo@2.10.7 prune "@moodynote/${APP}" $(if [ "$APP" = "api" ]; then echo "@moodynote/web"; fi) --docker

FROM base AS builder
ARG APP
COPY --from=pruner /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile

COPY --from=pruner /app/out/full/ .
COPY --from=pruner /app/tsconfig.base.json ./
RUN pnpm turbo run build --filter="@moodynote/${APP}" $(if [ "$APP" = "api" ]; then echo "--filter=@moodynote/web"; fi)

RUN pnpm deploy --filter="@moodynote/${APP}" --prod --legacy /deploy
RUN if [ "$APP" = "api" ]; then cp -r apps/web/dist /deploy/web; fi

FROM node:${NODE_VERSION} AS runtime
ARG APP
ARG APP_VERSION=dev
WORKDIR /app

ENV NODE_ENV=production
ENV APP_VERSION=${APP_VERSION}
ENV WEB_ROOT=/app/web

RUN if [ "$APP" = "api" ]; then apk add --no-cache poppler-utils font-liberation; fi

RUN if [ "$APP" = "worker" ]; then apk add --no-cache ffmpeg; fi

COPY --from=builder --chown=node:node /deploy .
USER node

CMD ["node", "dist/main.js"]

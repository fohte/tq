# syntax=docker/dockerfile:1

# Keep the Node.js version in sync with .mise.toml.
FROM node:24.21.0-slim AS base
RUN corepack enable
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Frozen installs require a manifest for every workspace importer in the lockfile.
COPY api/package.json api/
COPY web/package.json web/
COPY cli/package.json cli/
COPY extension/package.json extension/
COPY desktop/package.json desktop/
RUN pnpm install --frozen-lockfile

# Build
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/api/node_modules ./api/node_modules
COPY --from=deps /app/web/node_modules ./web/node_modules
COPY . .
RUN pnpm --filter web build

# Production runtime: serve static files with nginx
FROM nginx:stable-alpine AS runtime
COPY --from=builder /app/web/dist /usr/share/nginx/html
COPY web/nginx.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 80

LABEL org.opencontainers.image.source=https://github.com/fohte/tq

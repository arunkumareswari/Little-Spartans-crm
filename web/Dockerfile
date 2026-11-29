# syntax=docker/dockerfile:1
# Web image: Vite build served by Caddy, which also proxies /api to the API container.
# Build from the repository root:  docker build -f web/Dockerfile .

FROM node:22-slim AS build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build

FROM caddy:2-alpine
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/web/dist /srv

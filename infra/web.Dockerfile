# syntax=docker/dockerfile:1
# Web image: the Vite build served by Caddy, which also proxies /api to the API container.
# Build from the repository root:  docker build -f infra/web.Dockerfile .

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js postcss.config.js tailwind.config.js ./
COPY public ./public
COPY src ./src
# The receipt design is shared with the API.
COPY server/src/shared ./server/src/shared
RUN npm run build

FROM caddy:2-alpine
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv

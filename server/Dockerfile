# syntax=docker/dockerfile:1
# API image: build with TypeScript, run on a slim Node with production dependencies only.
# One image serves three jobs (see infra/docker-compose.prod.yml): the API, `prisma migrate deploy`,
# and the one-off first-run seed (`npx tsx prisma/seed.ts`).

FROM node:22-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && apt-get clean
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && apt-get clean
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY prisma ./prisma
RUN npx prisma generate
# Logos for the receipt PDF sent on WhatsApp.
COPY assets ./assets
COPY --from=build /app/dist ./dist
# The seed script imports a few source files; they are tiny and only used by the one-off seed command.
COPY src ./src
# Coach check-in photos (UPLOAD_DIR); a volume is mounted here in production and must be writable by node.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]

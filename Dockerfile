# syntax=docker/dockerfile:1

# ---------- Build stage: install deps + vite build + pre-render ----------
FROM oven/bun:1 AS build
WORKDIR /app

# Chromium is required by the build-time pre-renderer (scripts/prerender.mjs)
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium \
  && rm -rf /var/lib/apt/lists/*

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

# The public origin baked into canonical/OG/sitemap URLs — pass at build time:
#   docker build --build-arg APP_URL=https://your-domain.com -t thebakebox .
ARG APP_URL=http://localhost:3000
ENV APP_URL=${APP_URL} CHROME_PATH=/usr/bin/chromium
RUN bun run build

# ---------- Runtime stage: production server only ----------
FROM oven/bun:1 AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000

COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile

# Pre-rendered frontend + SEO assets
COPY --from=build /app/dist ./dist
# server.ts imports src/lib/similarity.ts at runtime (bun runs TS natively)
COPY server.ts ./
COPY src/lib/similarity.ts ./src/lib/similarity.ts

EXPOSE 3000
# Set APP_URL at runtime too — server.ts uses it for robots/sitemap/llms.txt
CMD ["bun", "server.ts"]

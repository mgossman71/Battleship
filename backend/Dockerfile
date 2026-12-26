# syntax=docker/dockerfile:1

# ---------- Base: Node LTS with build tools for native modules ----------
FROM node:22-slim AS base
ENV NODE_ENV=production
WORKDIR /app
# better-sqlite3 ships prebuilt binaries for Node LTS; keep build tools as
# a fallback so the image builds even if a prebuilt is unavailable.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# ---------- Install deps (cached layer) ----------
FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

# ---------- Compile TypeScript ----------
FROM base AS build
ENV NODE_ENV=development
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---------- Runtime ----------
FROM base AS runtime
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
RUN mkdir -p /app/data
EXPOSE 8787
# Run as non-root
RUN chown -R node:node /app
USER node
CMD ["node", "dist/index.js"]

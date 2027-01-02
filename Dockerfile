# ── Production dependencies only ────────────────────────────────────────────
FROM node:22-alpine AS deps
WORKDIR /app
# git fetches the plugin framework (mythicalpluginmk3), a dependency pinned to a GitHub tag.
RUN apk add --no-cache git
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ── Compile TypeScript (needs devDependencies) ──────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache git
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ── Runtime: compiled JS + production node_modules, as a non-root user ──────
# Files stay owned by root and are only readable by the `node` user, so a
# compromised process cannot rewrite the app or its dependencies.
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
# AegisDB keeps its WAL and snapshots under /data, the host disk that
# survives deploys and restarts (FadeHost keeps /data between deploys).
ENV AEGIS_DB_PATH=/data/aegis-db
RUN apk add --no-cache su-exec \
 && mkdir -p /data/aegis-db \
 && chown -R node:node /data

COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
# The website renders /changelog, /dashboard/changelog, /changelog/framework and
# /changelog/website from these files at runtime.
COPY CHANGELOG.md DASHBOARD_CHANGELOG.md FRAMEWORK_CHANGELOG.md WEBSITE_CHANGELOG.md ./
COPY docker/entrypoint.sh /usr/local/bin/aegis-entrypoint
RUN chmod 755 /usr/local/bin/aegis-entrypoint

# The entrypoint starts as root only to chown the mounted volume (a volume
# may be mounted root-owned), then execs the bot as `node` via su-exec.
ENTRYPOINT ["/usr/local/bin/aegis-entrypoint"]

# Web server port
EXPOSE 3000

# GET /health on the app's own port (PORT, default 3000). node's built-in fetch,
# so no curl in the image; 503 (gateway or database down for a while) or no
# answer within 5 seconds marks the container unhealthy.
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health',{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

# Heap capped at 192 MB (three quarters of the 256 MB plan), the same flag as
# `npm start`, so V8 collects garbage before the host's memory limit is reached.
CMD ["node", "--max-old-space-size=192", "dist/main.js"]

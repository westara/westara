# Sovereign production image — build from monorepo root:
#   docker build -f packaging/start9/Dockerfile -t westara:sovereign .
#
# Product app: apps/westara (package name: westara).
# Requires next.config.ts `output: "standalone"` (on unless SKIP_STANDALONE_OUTPUT=1).
# The build needs ~6 GB of memory (apps/westara build script sets the heap).
# .env files stay out of the build context (.dockerignore); pass runtime
# settings with `docker run --env-file`.

FROM node:24-alpine AS base
# pnpm version comes from package.json "packageManager" via corepack.
RUN corepack enable

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY patches/@sentry__bundler-plugins.patch ./patches/@sentry__bundler-plugins.patch
# Only the product app: marketing-web is not part of the image (and not in
# the public repo), and the frozen install works without it.
COPY apps/westara/package.json ./apps/westara/
COPY packages/billing-shared/package.json ./packages/billing-shared/
COPY packages/brand-shared/package.json ./packages/brand-shared/
COPY packages/deployment-shared/package.json ./packages/deployment-shared/
COPY packages/entitlements-shared/package.json ./packages/entitlements-shared/
COPY packages/marketing-shared/package.json ./packages/marketing-shared/
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
ARG WESTARA_GIT_COMMIT=""
# Resolved on the host (no .git in the build context): node scripts/release-version.mjs resolve
ARG WESTARA_VERSION=""
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps ./apps
COPY --from=deps /app/packages ./packages
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV WESTARA_GIT_COMMIT=${WESTARA_GIT_COMMIT}
ENV WESTARA_VERSION=${WESTARA_VERSION}
# next.config.ts reads the mode while building, not only at start.
ENV DEPLOYMENT_MODE=sovereign
RUN pnpm --filter westara build
# Database preparation, job scheduler, and account recovery CLI — one file each, without node_modules.
RUN node packaging/start9/bundle-scripts.mjs /app/image-scripts

FROM base AS runner
WORKDIR /app
ARG WESTARA_GIT_COMMIT=""
LABEL org.opencontainers.image.title="Westara" \
  org.opencontainers.image.description="Self-hosted wealth and household budget console (sovereign mode)" \
  org.opencontainers.image.source="https://github.com/westara/westara" \
  org.opencontainers.image.licenses="AGPL-3.0-only"
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV DEPLOYMENT_MODE=sovereign
ENV WESTARA_GIT_COMMIT=${WESTARA_GIT_COMMIT}
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/apps/westara/public ./apps/westara/public
# Monorepo standalone nests under apps/westara; copy the whole standalone tree.
COPY --from=builder --chown=nextjs:nodejs /app/apps/westara/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/westara/.next/static ./apps/westara/.next/static
# Bundled scripts (prepare-self-host-db, run-internal-cron, reset-captain-password) + SQL migrations.
# Second process, same image: node scripts/run-internal-cron.mjs
COPY --from=builder --chown=nextjs:nodejs /app/image-scripts ./scripts
COPY --from=builder --chown=nextjs:nodejs /app/apps/westara/db/migrations ./apps/westara/db/migrations
COPY --from=builder --chown=nextjs:nodejs /app/packaging/start9/entrypoint.sh ./entrypoint.sh

USER nextjs
EXPOSE 3003
ENV PORT=3003
ENV HOSTNAME=0.0.0.0
# The first start runs every migration, so give it time before it counts as down.
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/health/ready"
CMD ["./entrypoint.sh"]

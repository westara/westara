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
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps ./apps
COPY --from=deps /app/packages ./packages
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter westara build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/apps/westara/public ./apps/westara/public
# Monorepo standalone nests under apps/westara; copy the whole standalone tree.
COPY --from=builder --chown=nextjs:nodejs /app/apps/westara/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/westara/.next/static ./apps/westara/.next/static

USER nextjs
EXPOSE 3003
ENV PORT=3003
ENV HOSTNAME=0.0.0.0
# Next monorepo standalone entry is under apps/westara/server.js
CMD ["node", "apps/westara/server.js"]

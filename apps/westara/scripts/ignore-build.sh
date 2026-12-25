#!/bin/sh
# Skip only when product paths are unchanged since the last successful deploy.
# HEAD^ misses app commits that sit under a DONE.md-only tip on the same push.
# Exit 0 = skip the build, exit 1 = build. Test: bash scripts/ignore-build.test.sh
#
# Packages are an allowlist of what westara imports for the production build
# (the app package.json workspace dependencies). The packages tsconfig is
# typecheck-only and is not watched.
#
# Docs are the Ops + Brand Lab bake (inAppDocCatalog), not the whole docs tree.
# Add a new catalog markdown path here. The test fails when one is missing.
#
# pnpm-lock.yaml and root package.json stay. Vercel installs with
# --frozen-lockfile, and root pnpm.overrides change the production module
# graph without an edit under apps/westara.
#
# Excluded paths never ship: e2e/tests, test configs, top-level agent notes.
set -e
# Staging always builds. A docs-only tip must not skip that branch.
if [ "$VERCEL_GIT_COMMIT_REF" = "staging" ]; then
  exit 1
fi
# Env-only changes (e.g. NEXT_PUBLIC flags) build nothing new: WESTARA_FORCE_BUILD=1 builds anyway, set per deploy or temporarily.
if [ "${WESTARA_FORCE_BUILD:-}" = "1" ]; then exit 1; fi
cd ../..
# A production rebuild of an older main commit must not replace a newer live
# deploy. See scripts/ignore-stale-production-sha.sh (fails open).
if [ -f scripts/ignore-stale-production-sha.sh ] &&
  [ "$(sh scripts/ignore-stale-production-sha.sh)" = "skip" ]; then
  exit 0
fi
if [ -z "$VERCEL_GIT_PREVIOUS_SHA" ]; then
  exit 1
fi
if ! git cat-file -e "$VERCEL_GIT_PREVIOUS_SHA^{commit}" 2>/dev/null; then
  git fetch --depth=200 origin "$VERCEL_GIT_PREVIOUS_SHA" || exit 1
fi
git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" HEAD -- \
  apps/westara \
  packages/billing-shared \
  packages/brand-shared \
  packages/deployment-shared \
  packages/entitlements-shared \
  packages/marketing-shared \
  docs/ops.md \
  docs/auth-ops-runbook.md \
  docs/setup-dev.md \
  docs/env-inventory.md \
  docs/secrets-hygiene.md \
  docs/disaster-recovery.md \
  docs/support-runbook.md \
  docs/saas-readiness-roadmap.md \
  docs/second-operator-guide.md \
  docs/email.md \
  docs/integrations.md \
  docs/account-aggregation-contract.md \
  docs/ais-compliance-contract.md \
  docs/etoro-connect-v1-contract.md \
  docs/wealthapi-connect-v1-contract.md \
  docs/adr/0004-btc-watch-only.md \
  docs/btcpay-billing.md \
  docs/adr/0001-btcpay-bitcoin-payments.md \
  docs/marketing-web.md \
  docs/marketing/pricing-strategy-contract.md \
  docs/deployment-modes-contract.md \
  docs/ai-contract.md \
  docs/onboarding-contract.md \
  docs/data-retention.md \
  docs/import-guide.md \
  docs/brand/README.md \
  docs/brand/assets.md \
  docs/brand/cutover.md \
  docs/brand/designer-brief.md \
  docs/ui-guidelines.md \
  docs/brand/surfaces.md \
  docs/brand/public-kit.md \
  scripts/generate-in-app-docs.mts \
  scripts/migrate-deploy.mts \
  scripts/migrate-deploy-summary.ts \
  scripts/repo-paths.mts \
  scripts/vercel-prune-build-cache.sh \
  tsconfig.scripts.json \
  apps/marketing-web/public/brand \
  drizzle.config.ts \
  pnpm-lock.yaml \
  package.json \
  pnpm-workspace.yaml \
  packaging \
  .npmrc \
  ':(exclude,glob)apps/westara/e2e/**' \
  ':(exclude,glob)apps/westara/test/**' \
  ':(exclude,glob)apps/westara/*.md' \
  ':(exclude,glob)apps/westara/playwright.config.ts' \
  ':(exclude,glob)apps/westara/tsconfig.playwright.json' \
  ':(exclude,glob)apps/westara/vitest*.config.ts' \
  ':(exclude,glob)apps/westara/doctor.config.json' \
  ':(exclude,glob)**/*.test.ts' \
  ':(exclude,glob)**/*.test.tsx' \
  ':(exclude,glob)**/*.test.mts'

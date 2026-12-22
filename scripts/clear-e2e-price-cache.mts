/**
 * Remove Playwright quote stubs from the global price_cache table.
 *
 * Future-proof hygiene:
 * - App code no longer writes e2e_stub into price_cache (see instruments.ts).
 * - Run this once (or anytime) to purge legacy pollution on shared Neon DBs.
 *
 * Usage:
 *   pnpm db:clear-e2e-price-cache              # dry-run
 *   pnpm db:clear-e2e-price-cache -- --execute # delete
 */
import { config } from "dotenv";

import {
  countE2ePriceCacheStubs,
  deleteE2ePriceCacheStubs,
} from "../apps/westara/lib/captain/pricing/price-cache-admin";
import { PRICE_CACHE_E2E_SOURCE } from "../apps/westara/lib/captain/pricing/price-cache-source-shared";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

const execute = process.argv.includes("--execute");

const stats = await countE2ePriceCacheStubs();
console.log(
  `price_cache source=${PRICE_CACHE_E2E_SOURCE}: ${stats.count} row(s)` +
    (stats.latestFetchedAt ? ` · latest ${stats.latestFetchedAt}` : ""),
);

if (stats.count === 0) {
  console.log("Nothing to delete.");
  process.exit(0);
}

if (!execute) {
  console.log(
    "Dry-run only. Re-run with --execute to delete these rows from the global price_cache.",
  );
  process.exit(0);
}

const { deleted } = await deleteE2ePriceCacheStubs();
console.log(`Deleted ${deleted} e2e_stub row(s).`);
process.exit(0);

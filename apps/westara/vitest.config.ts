import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { config as loadEnv } from "dotenv";
import { defineConfig } from "vitest/config";

import {
  blankRemoteDatabaseUrls,
  remoteDatabaseNotice,
} from "./lib/db/test-database-guard-shared";

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(appRoot, "../..");

const envLocal = [
  path.resolve(appRoot, ".env.local"),
  path.resolve(repoRoot, ".env.local"),
].find((p) => existsSync(p));
if (envLocal) {
  loadEnv({ path: envLocal, quiet: true });
}

const blanked = blankRemoteDatabaseUrls();
if (blanked.length > 0) console.warn(remoteDatabaseNotice(blanked));

// Unit tests must not require a full .env.local. Integration suites that need
// DATABASE_URL still skip via describe.skipIf when it is unset.
if (!process.env.NEXTAUTH_SECRET?.trim() && !process.env.AUTH_SECRET?.trim()) {
  process.env.NEXTAUTH_SECRET = "vitest-nexaauth-secret";
  process.env.AUTH_SECRET = "vitest-nexaauth-secret";
}

/** GitHub Actions sets CI=true. Local `pnpm test:unit` leaves this unset. */
const ci = process.env.CI === "true" || process.env.CI === "1";
/**
 * Set by scripts/run-westara-vitest.mts on CI only.
 * `fast` skips DB/integration files (they run next, one file at a time).
 * `db` is that second pass. Unset keeps the local single-process suite.
 */
const vitestSuite = process.env.VITEST_SUITE;
const dbAndIntegration = ["**/*.db.test.ts", "**/*.integration.test.ts"];

function ciMaxWorkers(): number {
  const n = Number.parseInt(process.env.VITEST_CI_MAX_WORKERS ?? "", 10);
  return Number.isInteger(n) && n >= 1 && n <= 8 ? n : 2;
}

export default defineConfig({
  root: appRoot,
  test: {
    name: "westara",
    environment: "node",
    exclude: [
      "**/node_modules/**",
      "**/e2e/**",
      "**/.next/**",
      "**/.generated/**",
      ...(vitestSuite === "fast" ? dbAndIntegration : []),
    ],
    ...(vitestSuite === "db"
      ? {
          include: dbAndIntegration,
          // One file at a time. Vitest forces maxWorkers to 1 when this is false.
          fileParallelism: false,
        }
      : {}),
    // Fork startup timed out on the shared Mac runner under load. A fixed cap
    // beats 50% of a many-core box. Local loops do not set CI.
    // ci.yml sets VITEST_CI_MAX_WORKERS (4 on a self-hosted Mac, which runs one
    // job at a time; 2 on hosted ubuntu). Unset or invalid keeps 2.
    ...(ci && vitestSuite !== "db" ? { maxWorkers: ciMaxWorkers() } : {}),
    /** Neon register + RLS writes exceed Vitest's 5s default in a full suite. */
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
  resolve: {
    alias: {
      "@": appRoot,
      "server-only": path.resolve(appRoot, "test/mocks/server-only.ts"),
    },
  },
});

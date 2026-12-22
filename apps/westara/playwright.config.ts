import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

import { assertE2eDatabaseSafe } from "@/lib/db/e2e-database-guard-shared";
import { DEFAULT_TEST_TIMEOUT } from "./e2e/helpers/timeouts";
import { resolveE2ePort } from "./e2e/resolve-e2e-port";

const appRoot = __dirname;
const repoRoot = resolve(appRoot, "../..");

for (const envPath of [
  resolve(appRoot, ".env.local"),
  resolve(repoRoot, ".env.local"),
]) {
  if (existsSync(envPath)) {
    loadEnv({ path: envPath, quiet: true });
    break;
  }
}

// Isolated E2E DB (Neon branch / local Postgres) — overrides DATABASE_URL* when set.
const e2eEnvPath = resolve(repoRoot, ".env.e2e.local");
if (existsSync(e2eEnvPath)) {
  loadEnv({ path: e2eEnvPath, override: true, quiet: true });
}

const stripeE2eEnv = resolve(repoRoot, ".e2e-artifacts/stripe-e2e.env");
if (existsSync(stripeE2eEnv)) {
  loadEnv({ path: stripeE2eEnv, override: true, quiet: true });
}

// Prefer E2E_DATABASE_URL; refuse non-local Neon unless E2E_ALLOW_SHARED_DB=true.
assertE2eDatabaseSafe(process.env);

const PORT = resolveE2ePort({ strictDefault: !!process.env.CI });
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`;
const AUTH_FILE = "e2e/.auth/captain.json";
const E2E_BILLING_ANALYTICS_FILE = resolve(
  repoRoot,
  ".e2e-artifacts/billing-analytics.ndjson",
);

/** Public marketing pages — no captain session; skip global-auth setup. */
const PUBLIC_MARKETING_SPECS =
  /\/(login-marketing|public-help|plans-marketing)\.spec\.ts/;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: require.resolve("./e2e/global-setup"),
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Nightly (e2e-scheduled.yml) sets E2E_FAIL_ON_FLAKY=1: a test that only passed on retry
  // fails the run there. PR runs keep the retry as a tolerance.
  failOnFlakyTests: process.env.E2E_FAIL_ON_FLAKY === "1",
  // Single worker: all specs share one E2E captain + Postgres tenant.
  workers: 1,
  timeout: DEFAULT_TEST_TIMEOUT,
  expect: { timeout: 15_000 },
  // skip-guard: runtime test.skip() is reported (or fails the run) per E2E_SKIP_POLICY.
  reporter: process.env.CI
    ? [
        ["github"],
        ["html", { open: "never" }],
        ["list"],
        ["./e2e/skip-guard-reporter.ts"],
      ]
    : [["list"], ["./e2e/skip-guard-reporter.ts"]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "setup",
      testMatch: /global-auth\.setup\.ts/,
    },
    {
      name: "marketing-public",
      use: {
        ...devices["Desktop Chrome"],
        storageState: { cookies: [], origins: [] },
      },
      testMatch: PUBLIC_MARKETING_SPECS,
    },
    {
      name: "chromium",
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: AUTH_FILE,
      },
      testIgnore: [
        /\/captain-mobile-flow\.spec\.ts/,
        /\/command-palette-mobile\.spec\.ts/,
        PUBLIC_MARKETING_SPECS,
      ],
    },
    {
      name: "mobile-pixel-7",
      dependencies: ["setup"],
      use: {
        ...devices["Pixel 7"],
        storageState: AUTH_FILE,
      },
      testMatch:
        /captain-mobile-flow\.spec\.ts|command-palette-mobile\.spec\.ts/,
    },
  ],
  ...(process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? {}
    : {
        webServer: {
          // Root script delegates to this package; run from monorepo root so
          // `pnpm --filter westara` and shared migrate scripts resolve cleanly.
          command: "pnpm --filter westara start:e2e",
          cwd: repoRoot,
          url: `${baseURL}/login`,
          // Always boot start:e2e (E2E_SKIP_RATE_LIMITS + quote stub). Opt in to
          // reuse with PLAYWRIGHT_REUSE_SERVER=true when you already run start:e2e.
          reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === "true",
          timeout: 120_000,
          env: {
            ...process.env,
            PLAYWRIGHT_PORT: String(PORT),
            PORT: String(PORT),
            NEXTAUTH_URL: baseURL,
            AUTH_URL: baseURL,
            DEPLOYMENT_MODE: process.env.DEPLOYMENT_MODE ?? "saas",
            REGISTRATION_ENABLED: "true",
            ALLOW_REGISTRATION: "true",
            E2E_SKIP_RATE_LIMITS: "true",
            // The MCP connector ships dark. E2E switches it on so the
            // connector spec can exercise the OAuth + tool-call path.
            MCP_CONNECTOR_ENABLED: "true",
            // Ops ships off on deployed builds; E2E covers the console.
            OPS_ENABLED: "true",
            SKIP_STANDALONE_OUTPUT: "1",
            E2E_CAPTURE_BILLING_ANALYTICS: "true",
            E2E_BILLING_ANALYTICS_FILE,
          },
        },
      }),
});

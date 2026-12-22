import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import { isE2eCompatibleBuild } from "../apps/westara/e2e/e2e-build";
import { assertE2eDatabaseSafe } from "../apps/westara/lib/db/e2e-database-guard-shared";
import { REPO_ROOT, resolveEnvLocal, WESTARA_ROOT } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) {
  loadEnv({ path: envLocal, quiet: true });
}

// Isolated E2E DB overrides (same file as pnpm test:e2e:isolated*).
const e2eEnvPath = resolve(REPO_ROOT, ".env.e2e.local");
if (existsSync(e2eEnvPath)) {
  loadEnv({ path: e2eEnvPath, override: true, quiet: true });
}

// Playwright writes this before start. Sandbox mode and STRIPE_TEST_* live
// here when .env.local still keeps the test key on STRIPE_SECRET_KEY.
const stripeE2eEnv = resolve(REPO_ROOT, ".e2e-artifacts/stripe-e2e.env");
if (existsSync(stripeE2eEnv)) {
  loadEnv({ path: stripeE2eEnv, override: true, quiet: true });
}

// Prefer E2E_DATABASE_URL; refuse non-local Neon unless E2E_ALLOW_SHARED_DB=true.
assertE2eDatabaseSafe(process.env);

const port = process.env.PLAYWRIGHT_PORT ?? process.env.PORT ?? "3003";
const baseUrl = `http://localhost:${port}`;

process.env.PORT = port;
process.env.HOSTNAME = "0.0.0.0";
process.env.E2E_SKIP_RATE_LIMITS = "true";
// Ops is off by default outside dev; E2E specs drive the console.
process.env.OPS_ENABLED = process.env.OPS_ENABLED ?? "true";
// next.config enables `output: "standalone"` in production unless this is set.
// Build already stamps a non-standalone .next; keep the runtime config in sync
// or `next start` warns and static CSS/JS can fail mid-suite.
process.env.SKIP_STANDALONE_OUTPUT = "1";
process.env.ALLOW_REGISTRATION = process.env.ALLOW_REGISTRATION ?? "true";
process.env.REGISTRATION_ENABLED = process.env.REGISTRATION_ENABLED ?? "true";
// Always pin auth URLs to the E2E port (not .env.local NEXTAUTH_URL=:3003).
process.env.NEXTAUTH_URL = baseUrl;
process.env.AUTH_URL = baseUrl;
const nodeOptions = process.env.NODE_OPTIONS ?? "";
if (!/\bmax-old-space-size\b/.test(nodeOptions)) {
  process.env.NODE_OPTIONS = [nodeOptions, "--max-old-space-size=4096"]
    .filter((part) => part.trim().length > 0)
    .join(" ");
}

if (!isE2eCompatibleBuild()) {
  console.error(
    "E2E server requires a non-standalone .next build stamped by ensure-e2e-build.",
  );
  console.error(
    "Run: pnpm test:e2e  (or: pnpm exec tsx scripts/ensure-e2e-build.mts)",
  );
  process.exit(1);
}

const child = spawn(
  "pnpm",
  ["exec", "next", "start", "-p", port, "-H", "0.0.0.0"],
  {
    stdio: "inherit",
    cwd: WESTARA_ROOT,
    env: process.env,
  },
);
const shutdown = (signal: NodeJS.Signals) => {
  if (!child.killed) child.kill(signal);
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});

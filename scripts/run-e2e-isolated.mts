/**
 * Run Playwright against a dedicated E2E database (Neon branch or local Postgres).
 *
 * Loads:
 *   1) .env.local          — secrets (auth, Stripe, …) without remapping prod DB if
 *                            E2E_DATABASE_URL is set in the e2e file
 *   2) .env.e2e.local      — E2E_DATABASE_URL* (required for isolated runs)
 *
 * Usage:
 *   pnpm test:e2e:isolated:fast
 *   pnpm test:e2e:isolated
 *   pnpm test:e2e:isolated:billing
 *   pnpm db:migrate:e2e
 *   pnpm exec tsx scripts/run-e2e-isolated.mts fast --migrate
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

import { assertE2eDatabaseSafe } from "../apps/westara/lib/db/e2e-database-guard-shared";
import { REPO_ROOT, resolveEnvLocal } from "./repo-paths.mts";

const e2eEnvPath = resolve(REPO_ROOT, ".env.e2e.local");
const examplePath = resolve(REPO_ROOT, ".env.e2e.local.example");

function printMissingE2eEnv(): never {
  console.error(
    "Missing .env.e2e.local — isolated E2E refuses to use production Neon.",
  );
  console.error("");
  console.error("Setup:");
  console.error(`  1. cp ${examplePath} ${e2eEnvPath}`);
  console.error("  2. Neon → create branch `e2e` → paste pooler + direct URLs");
  console.error("  3. pnpm db:migrate:e2e");
  console.error("  4. pnpm test:e2e:isolated:fast");
  console.error("");
  console.error(
    "Or use local Postgres (CI style) and set E2E_DATABASE_URL=postgresql://…@localhost:5432/…",
  );
  process.exit(1);
}

function run(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<number> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: REPO_ROOT,
      stdio: "inherit",
      env,
      shell: process.platform === "win32",
    });
    child.on("error", reject);
    child.on("exit", (code) => resolvePromise(code ?? 1));
  });
}

const args = process.argv.slice(2);
const migrateOnly = args[0] === "migrate-only";
const mode = migrateOnly ? "migrate-only" : (args[0] ?? "fast");
const wantMigrate = args.includes("--migrate") || migrateOnly;

if (!existsSync(e2eEnvPath)) {
  printMissingE2eEnv();
}

// Base secrets (Auth, Stripe, …) then E2E DB overrides.
const baseEnv = resolveEnvLocal();
if (baseEnv) {
  loadEnv({ path: baseEnv, quiet: true });
}
loadEnv({ path: e2eEnvPath, override: true, quiet: true });

if (
  !process.env.E2E_DATABASE_URL?.trim() &&
  !process.env.DATABASE_URL?.trim()
) {
  console.error(
    ".env.e2e.local must set E2E_DATABASE_URL (or DATABASE_URL for local Postgres).",
  );
  process.exit(1);
}

// Prefer E2E_DATABASE_URL → DATABASE_URL and enforce isolation guard.
assertE2eDatabaseSafe(process.env);

const env: NodeJS.ProcessEnv = {
  ...process.env,
  // Ensure child processes (start:e2e, playwright) see remapped URLs.
  DATABASE_URL: process.env.DATABASE_URL,
  DATABASE_URL_UNPOOLED:
    process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,
};

console.log(
  `[e2e:isolated] DATABASE_URL host → ${(() => {
    try {
      return new URL(
        (env.DATABASE_URL ?? "").replace(/^postgresql:/i, "postgres:"),
      ).hostname;
    } catch {
      return "(unparseable)";
    }
  })()}`,
);

if (wantMigrate) {
  console.log("[e2e:isolated] Migrating isolated database…");
  const migrateCode = await run("pnpm", ["db:migrate"], env);
  if (migrateCode !== 0) process.exit(migrateCode);
  const rlsCode = await run("pnpm", ["db:migrate:force-rls"], env);
  if (rlsCode !== 0) process.exit(rlsCode);
  if (migrateOnly) {
    console.log("[e2e:isolated] Migrations complete.");
    process.exit(0);
  }
}

const scriptByMode: Record<string, string> = {
  full: "test:e2e",
  fast: "test:e2e:fast",
  billing: "test:e2e:billing",
  ui: "test:e2e:ui",
};

const filterScript = scriptByMode[mode];
if (!filterScript) {
  console.error(
    `Unknown mode "${mode}". Use: full | fast | billing | ui | migrate-only`,
  );
  process.exit(1);
}

const code = await run("pnpm", ["--filter", "westara", filterScript], env);
process.exit(code);

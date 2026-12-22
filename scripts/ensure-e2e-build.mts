import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { config } from "dotenv";

import {
  hasStandaloneBuildArtifact,
  isE2eCompatibleBuild,
  removeStandaloneArtifacts,
  WESTARA_APP_ROOT,
  writeE2eBuildMarker,
} from "../apps/westara/e2e/e2e-build";
import { clearE2ePortCache } from "../apps/westara/e2e/resolve-e2e-port";
import { assertE2eDatabaseSafe } from "../apps/westara/lib/db/e2e-database-guard-shared";
import { REPO_ROOT, resolveEnvLocal } from "./repo-paths.mts";

const SOURCE_WATCH_ROOTS = ["app", "components", "hooks", "lib", "messages"];
const SOURCE_FILE_RE = /\.(ts|tsx|json|css)$/;

function hasSourceNewerThanBuild(buildMtimeMs: number): boolean {
  const stack = SOURCE_WATCH_ROOTS.map((root) =>
    resolve(WESTARA_APP_ROOT, root),
  );
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir || !existsSync(dir)) continue;

    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(path);
        continue;
      }
      if (!SOURCE_FILE_RE.test(entry.name)) continue;
      if (statSync(path).mtimeMs > buildMtimeMs) {
        return true;
      }
    }
  }
  return false;
}

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

// Isolated E2E DB (Neon branch / local Postgres) — same as start-e2e / playwright.
const e2eEnvPath = resolve(REPO_ROOT, ".env.e2e.local");
if (existsSync(e2eEnvPath)) {
  config({ path: e2eEnvPath, override: true });
}

// Remap E2E_DATABASE_URL → DATABASE_URL* and refuse accidental shared Neon.
assertE2eDatabaseSafe(process.env);

clearE2ePortCache();

// CI jobs migrate (and apply FORCE RLS + grants) in their own steps first and set
// E2E_SKIP_MIGRATE=1, so this would be a second, redundant pass. Local runs keep it.
if (process.env.E2E_SKIP_MIGRATE === "1") {
  console.log("E2E_SKIP_MIGRATE=1: migrations already applied by this CI job.");
} else if (process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL) {
  console.log("Applying database migrations before E2E…");
  const migrate = spawnSync("pnpm", ["db:migrate"], {
    stdio: "inherit",
    cwd: REPO_ROOT,
    env: process.env,
  });
  if (migrate.status !== 0) {
    process.exit(migrate.status ?? 1);
  }
}

// === CI cost optimization support ===
// When CI reuses a build artifact from the quality job, we can skip
// the expensive rebuild entirely if the artifact looks valid.
if (process.env.CI_REUSE_E2E_BUILD === "1" || process.env.CI === "true") {
  // Belt-and-suspenders: ensure no standalone output snuck into the reused artifact
  removeStandaloneArtifacts();

  if (isE2eCompatibleBuild()) {
    console.log(
      "CI build reuse: compatible .next + marker found. Skipping rebuild.",
    );
    process.exit(0);
  } else {
    console.log(
      "CI_REUSE_E2E_BUILD requested but build not yet compatible — continuing to build logic.",
    );
  }
}

const buildIdPath = resolve(WESTARA_APP_ROOT, ".next/BUILD_ID");
const forceBuild = process.env.E2E_FORCE_BUILD === "1";

let rebuildReason: string | null = null;
if (forceBuild) {
  rebuildReason = "E2E_FORCE_BUILD=1";
} else if (!isE2eCompatibleBuild()) {
  if (!existsSync(buildIdPath)) {
    rebuildReason = "missing .next/BUILD_ID";
  } else if (hasStandaloneBuildArtifact()) {
    rebuildReason = "standalone build is incompatible with E2E (next start)";
  } else {
    rebuildReason = "missing E2E build marker";
  }
} else {
  const buildMtimeMs = statSync(buildIdPath).mtimeMs;
  if (hasSourceNewerThanBuild(buildMtimeMs)) {
    rebuildReason = "source files changed since last build";
  }
}

if (!rebuildReason) {
  console.log("Using existing E2E Next.js production build (.next/BUILD_ID).");
  process.exit(0);
}

console.log(`Rebuilding for E2E (${rebuildReason})…`);
console.log("Running pnpm build for E2E (SKIP_STANDALONE_OUTPUT=1)…");
const result = spawnSync("pnpm", ["--filter", "westara", "build"], {
  stdio: "inherit",
  cwd: REPO_ROOT,
  env: {
    ...process.env,
    SKIP_STANDALONE_OUTPUT: "1",
    // Client bundle: skip Turnstile UI so Sign in is not stuck on token ready.
    // Server already skips siteverify when E2E_SKIP_RATE_LIMITS=true.
    NEXT_PUBLIC_E2E_SKIP_TURNSTILE: "true",
  },
});
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

removeStandaloneArtifacts();
writeE2eBuildMarker();
console.log("E2E build ready (apps/westara/.next/e2e-build.marker).");
process.exit(0);

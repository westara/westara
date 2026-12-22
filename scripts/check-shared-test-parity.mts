#!/usr/bin/env tsx
/**
 * Reports pure `*-shared.ts` / package src modules without a colocated `*.test.ts`.
 *
 * Exit 0 always (advisory). Use for local hygiene; not a CI hard gate — many
 * shared files are thin re-exports or UI copy wiring.
 *
 *   pnpm exec tsx scripts/check-shared-test-parity.mts
 *   pnpm exec tsx scripts/check-shared-test-parity.mts --json
 */
import { readdirSync, type Stats, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const asJson = process.argv.includes("--json");

const ROOTS = [
  path.join(repoRoot, "apps/westara/lib"),
  path.join(repoRoot, "packages"),
] as const;

/** Paths that are intentionally untested (re-export shims, pure types-only). */
const IGNORE_BASENAME = new Set(["index.ts", "types.ts", "types-shared.ts"]);

/**
 * Relative path prefixes that only re-export packages or are deprecated shims.
 * Counting these as “missing tests” is noise — real logic lives in packages/*.
 */
const IGNORE_REL_PREFIXES = [
  "apps/westara/lib/billing/",
  "apps/westara/lib/entitlements/",
  "apps/westara/lib/deployment/",
] as const;

const IGNORE_REL_EXACT = new Set([
  // Deprecated re-export barrels
  "apps/westara/lib/captain/budget/budget-default-categories-shared.ts",
  "apps/westara/lib/captain/ai/bank-csv-save-plan-shared.ts",
]);

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === "node_modules" || name === "dist") continue;
    const full = path.join(dir, name);
    let st: Stats;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(full, out);
    else if (
      st.isFile() &&
      name.endsWith(".ts") &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".d.ts")
    ) {
      out.push(full);
    }
  }
  return out;
}

function isCandidate(file: string): boolean {
  const base = path.basename(file);
  if (IGNORE_BASENAME.has(base)) return false;
  const rel = path.relative(repoRoot, file).split(path.sep).join("/");
  if (IGNORE_REL_EXACT.has(rel)) return false;
  if (IGNORE_REL_PREFIXES.some((prefix) => rel.startsWith(prefix))) {
    return false;
  }
  // Prefer *-shared.ts and package pure modules under packages/*/src
  if (base.endsWith("-shared.ts")) return true;
  if (
    file.includes(`${path.sep}packages${path.sep}`) &&
    file.includes(`${path.sep}src${path.sep}`)
  ) {
    return base.endsWith(".ts");
  }
  return false;
}

const missing: string[] = [];
const covered: string[] = [];

for (const root of ROOTS) {
  for (const file of walk(root)) {
    if (!isCandidate(file)) continue;
    const testPath = file.replace(/\.ts$/, ".test.ts");
    const rel = path.relative(repoRoot, file);
    try {
      statSync(testPath);
      covered.push(rel);
    } catch {
      missing.push(rel);
    }
  }
}

missing.sort();
covered.sort();

const report = {
  covered: covered.length,
  missing: missing.length,
  missingSample: missing.slice(0, 40),
  ratio:
    covered.length + missing.length === 0
      ? 1
      : covered.length / (covered.length + missing.length),
};

if (asJson) {
  console.log(JSON.stringify({ ...report, missing }, null, 2));
} else {
  console.log(
    `Shared/package pure modules: ${covered.length} with tests, ${missing.length} without (${(report.ratio * 100).toFixed(1)}% colocated).`,
  );
  if (missing.length) {
    console.log("\nMissing tests (first 40):");
    for (const m of report.missingSample) console.log(`  - ${m}`);
    if (missing.length > 40) {
      console.log(`  … and ${missing.length - 40} more`);
    }
  }
  console.log(
    "\nAdvisory only — re-export shims and thin UI copy helpers may stay untested.",
  );
}

process.exit(0);

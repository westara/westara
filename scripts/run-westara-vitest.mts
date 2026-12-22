#!/usr/bin/env tsx
/**
 * Westara vitest entry. Local runs stay one command.
 * On CI, DB and integration files run after the rest, with fileParallelism off,
 * so a loaded self-hosted runner is not asked to fork a worker per file.
 *
 *   pnpm --filter westara test
 */
import { spawnSync } from "node:child_process";

const ci = process.env.CI === "true" || process.env.CI === "1";
const extra = process.argv.slice(2);

function vitest(suite: string | undefined): number {
  const env = { ...process.env };
  if (suite) env.VITEST_SUITE = suite;
  else delete env.VITEST_SUITE;
  const result = spawnSync("pnpm", ["exec", "vitest", "run", ...extra], {
    cwd: process.cwd(),
    stdio: "inherit",
    env,
  });
  return result.status ?? 1;
}

if (!ci) {
  process.exit(vitest(undefined));
}

const fast = vitest("fast");
if (fast !== 0) process.exit(fast);
process.exit(vitest("db"));

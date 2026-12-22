import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const westaraRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(westaraRoot, "../..");

/**
 * Package unit tests (`packages/*-shared`) and marketing-web unit tests.
 * Run via root `pnpm test:packages` (also chained from `pnpm test`).
 * Config lives next to the westara vitest install so `vitest/config` resolves.
 */
const ci = process.env.CI === "true" || process.env.CI === "1";

export default defineConfig({
  root: repoRoot,
  test: {
    name: "packages",
    environment: "node",
    include: [
      "packages/**/src/**/*.test.ts",
      "apps/marketing-web/**/*.test.ts",
      "quality/livecheck/**/*.test.ts",
    ],
    exclude: ["**/node_modules/**"],
    // Same fork-startup cap as the westara suite. Local runs leave CI unset.
    ...(ci ? { maxWorkers: 2 } : {}),
  },
});

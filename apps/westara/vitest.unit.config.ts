import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, mergeConfig } from "vitest/config";

import baseConfig from "./vitest.config";

const appRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * Fast pure/unit suite — excludes Postgres integration tests.
 * Prefer for local loops; CI still runs full `pnpm test`.
 *
 * Integration files self-skip without DATABASE_URL; excluding them here
 * keeps the unit loop free of setup/teardown cost even when .env.local
 * points at a real database.
 */
export default mergeConfig(
  baseConfig,
  defineConfig({
    root: appRoot,
    test: {
      name: "westara-unit",
      exclude: [
        "**/node_modules/**",
        "**/e2e/**",
        "**/.next/**",
        "**/.generated/**",
        "**/rls-isolation.test.ts",
        "**/bot-digest-purge.integration.test.ts",
      ],
      testTimeout: 5_000,
      hookTimeout: 10_000,
    },
  }),
);

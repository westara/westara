/**
 * Runs Drizzle migrations with .env.local loaded (same as other db scripts).
 */

import { spawnSync } from "node:child_process";
import { config } from "dotenv";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

const result = spawnSync("pnpm", ["exec", "drizzle-kit", "migrate"], {
  stdio: "inherit",
  env: process.env,
});

process.exit(result.status ?? 1);

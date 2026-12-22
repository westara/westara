/**
 * Monorepo path helpers for root scripts (migrate, e2e, seeds).
 * Product app lives at apps/westara; shared packages at packages/*.
 */
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Repository root (contains pnpm-workspace.yaml). */
export const REPO_ROOT = resolve(here, "..");

/** Westara product app root. */
export const WESTARA_ROOT = resolve(REPO_ROOT, "apps/westara");

/** Prefer app-local .env.local, then monorepo root (developer convenience). */
export function resolveEnvLocal(): string | null {
  const candidates = [
    resolve(WESTARA_ROOT, ".env.local"),
    resolve(REPO_ROOT, ".env.local"),
  ];
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return null;
}

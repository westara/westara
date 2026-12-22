import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Resolve the monorepo root (directory with pnpm-workspace.yaml).
 * Works when Vitest cwd is apps/westara or the repository root.
 */
export function monorepoRoot(from = process.cwd()): string {
  // turbopackIgnore: the walk is a runtime fallback (production reads the
  // baked in-app docs). Without it Turbopack traces all of apps/westara into
  // every route that imports this (e.g. /api/ops/docs/[docId]).
  let dir = path.resolve(/* turbopackIgnore: true */ from);
  for (let i = 0; i < 6; i++) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(/* turbopackIgnore: true */ from);
}

/** Product app root (apps/westara). */
export function westaraAppRoot(from = process.cwd()): string {
  const root = monorepoRoot(from);
  return path.join(root, "apps", "westara");
}

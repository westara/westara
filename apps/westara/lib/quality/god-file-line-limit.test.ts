/**
 * Inventory guard: no new product source file over 1000 lines unless allowlisted.
 * Roadmap Phase 5.1 — split on touch; shrink this list, do not grow it.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const MAX_LINES = 1000;
const SKIP_DIRS = new Set([".next", "node_modules", "coverage", "dist", "e2e"]);

/** Existing files over the cap. Remove an entry when a split lands under 1000. */
const ALLOWLIST = new Set<string>([]);

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...walkSourceFiles(full));
      continue;
    }
    if (!name.endsWith(".ts") && !name.endsWith(".tsx")) continue;
    if (
      name.endsWith(".test.ts") ||
      name.endsWith(".test.tsx") ||
      name.endsWith(".spec.ts") ||
      name.endsWith(".spec.tsx")
    ) {
      continue;
    }
    out.push(full);
  }
  return out;
}

function lineCount(file: string): number {
  const text = readFileSync(file, "utf8");
  if (text.length === 0) return 0;
  const lines = text.split("\n");
  return text.endsWith("\n") ? lines.length - 1 : lines.length;
}

describe("god-file line cap", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const appRoot = path.resolve(here, "../..");

  it("does not add new files over 1000 lines", () => {
    const offenders: string[] = [];
    for (const file of walkSourceFiles(appRoot)) {
      const rel = path.relative(appRoot, file).replaceAll("\\", "/");
      const n = lineCount(file);
      if (n > MAX_LINES && !ALLOWLIST.has(rel)) {
        offenders.push(`${rel} (${n})`);
      }
    }
    expect(
      offenders,
      `new files over ${MAX_LINES} lines (split or add to allowlist with PR note):\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  it("drops allowlist entries that are now under the cap", () => {
    const stale: string[] = [];
    for (const rel of ALLOWLIST) {
      const full = path.join(appRoot, rel);
      const n = lineCount(full);
      if (n <= MAX_LINES) stale.push(`${rel} (${n})`);
    }
    expect(
      stale,
      `allowlist stale — remove entries now ≤${MAX_LINES}:\n${stale.join("\n")}`,
    ).toEqual([]);
  });
});

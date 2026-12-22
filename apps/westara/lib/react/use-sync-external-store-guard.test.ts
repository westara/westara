/**
 * Mechanical guard: fail CI if useSyncExternalStore snapshots look unstable.
 *
 * Object snapshots must be cached singletons (see sync-external-store-shared.ts
 * and pwa-install-shared dismiss cache). Inline `() => ({ ... })` as
 * getServerSnapshot is the disaster mode that froze PwaProvider in dev.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const ROOT = westaraAppRoot();
const SCAN_DIRS = ["components", "hooks", "providers", "lib"] as const;

/** Third-arg (or nearby) getServerSnapshot that allocates a new object literal. */
// No /s (dotAll) — tsconfig target is ES2017; \s already matches newlines.
const UNSTABLE_SERVER_OBJECT =
  /useSyncExternalStore\s*\(\s*[^,]+,\s*[^,]+,\s*\(\s*\)\s*=>\s*\(\s*\{/;

/** getServerSnapshot helper that returns a fresh object literal every call. */
const UNSTABLE_GET_SERVER_FN =
  /function\s+get\w*ServerSnapshot\w*\s*\([^)]*\)\s*(?::\s*[^{]+)?\{\s*return\s*\{/;

function walkTsFiles(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (
      name === "node_modules" ||
      name === ".next" ||
      name === "test-results"
    ) {
      continue;
    }
    const full = path.join(dir, name);
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkTsFiles(full, out);
      continue;
    }
    if (
      (name.endsWith(".ts") || name.endsWith(".tsx")) &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("useSyncExternalStore snapshot stability guard", () => {
  it("rejects getServerSnapshot patterns that allocate a new object every call", () => {
    const files = SCAN_DIRS.flatMap((d) => walkTsFiles(path.join(ROOT, d)));
    expect(files.length).toBeGreaterThan(50);

    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (!src.includes("useSyncExternalStore")) continue;
      // This guard file documents the anti-pattern — skip self if ever colocated.
      if (file.includes("use-sync-external-store-guard")) continue;

      if (UNSTABLE_SERVER_OBJECT.test(src)) {
        offenders.push(
          `${path.relative(ROOT, file)}: inline getServerSnapshot returns object literal`,
        );
      }
      if (UNSTABLE_GET_SERVER_FN.test(src)) {
        offenders.push(
          `${path.relative(ROOT, file)}: getServerSnapshot* returns object literal`,
        );
      }
    }

    expect(
      offenders,
      [
        "Unstable useSyncExternalStore object snapshots cause infinite re-renders.",
        "Use a module-level EMPTY singleton + createKeyedObjectSnapshotCache (or key cache).",
        "See docs/quality-gate.md § useSyncExternalStore.",
        ...offenders,
      ].join("\n"),
    ).toEqual([]);
  });
});

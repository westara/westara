import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { monorepoRoot, westaraAppRoot } from "./monorepo-root";

/**
 * Every in-app `/help?item=<id>` link (literal or via a `*_HELP_ITEM` constant)
 * must resolve to an existing Help answer id. A removed answer id must not leave
 * dead deep links in the app.
 */

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".generated",
  ".turbo",
  "coverage",
  "test-results",
  "playwright-report",
]);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      sourceFiles(full, out);
    } else if (/\.(ts|tsx|mts)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

function helpIds(): Set<string> {
  const payload = JSON.parse(
    readFileSync(
      path.join(
        monorepoRoot(),
        "packages/marketing-shared/content/help-en.json",
      ),
      "utf8",
    ),
  ) as { sections: Array<{ items: Array<{ id: string }> }> };
  return new Set(
    payload.sections.flatMap((section) => section.items.map((i) => i.id)),
  );
}

describe("in-app Help deep links", () => {
  it("every /help?item=<id> and *_HELP_ITEM constant points to an existing Help id", () => {
    const ids = helpIds();
    const repo = monorepoRoot();
    const roots = [
      westaraAppRoot(),
      path.join(repo, "packages/marketing-shared/src"),
      // Not in the open-source tree.
      path.join(repo, "apps/marketing-web"),
    ].filter((root) => existsSync(root));
    const found: Array<{ file: string; id: string }> = [];
    for (const root of roots) {
      for (const file of sourceFiles(root)) {
        const text = readFileSync(file, "utf8");
        for (const match of text.matchAll(/help\?item=([a-z0-9-]+)/g)) {
          found.push({ file, id: match[1] ?? "" });
        }
        for (const match of text.matchAll(
          /_HELP_ITEM\s*=\s*["']([a-z0-9-]+)["']/g,
        )) {
          found.push({ file, id: match[1] ?? "" });
        }
        // `helpItem: "id"` (landing cards) and `item: "id"` (help href builders).
        for (const match of text.matchAll(
          /\b(?:helpItem|item)\s*:\s*["']([a-z0-9-]+)["']/g,
        )) {
          found.push({ file, id: match[1] ?? "" });
        }
      }
    }
    // Marketing locale JSON carries the same landing `helpItem` ids.
    const localesDir = path.join(
      repo,
      "packages/marketing-shared/content/locales",
    );
    for (const name of readdirSync(localesDir)) {
      if (!name.endsWith(".json")) continue;
      const file = path.join(localesDir, name);
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/"helpItem"\s*:\s*"([a-z0-9-]+)"/g)) {
        found.push({ file, id: match[1] ?? "" });
      }
    }
    expect(found.length).toBeGreaterThan(10);
    // Landing `helpItem` ids live in marketing-shared. marketing-web is still
    // scanned above; Phase 2 renders those ids and does not repeat them.
    expect(
      found.some((row) =>
        row.file.includes(`${path.sep}marketing-shared${path.sep}`),
      ),
    ).toBe(true);
    const dead = found
      .filter((row) => !ids.has(row.id))
      .map((row) => `${path.relative(repo, row.file)} → ${row.id}`);
    expect(dead).toEqual([]);
  });
});

/**
 * Mechanical guard: money-critical product surfaces must not use micro mono
 * (font-mono + text-xs + tabular-nums). Floor is text-sm (14 px) — see
 * docs/ui-guidelines.md § Density & scale / money-critical.
 *
 * Intentional chrome (pagination, filter counts, dates-only columns) is
 * allowlisted below — do not expand the allowlist for primary EUR amounts.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const ROOT = westaraAppRoot();

/** Paths under apps/westara that hold primary finance tables / amount cells. */
const SCAN_REL_DIRS = [
  "components/captain/fleet",
  "components/captain/logbook",
  "components/captain/reports",
  "components/captain/budget",
  "components/captain/radar",
  "components/captain/accounts",
  "components/ui",
] as const;

/** Additional single files outside those dirs. */
const SCAN_REL_FILES = [
  "components/captain/market-value-fx-cell.tsx",
  "components/captain/pnl-bar-cell.tsx",
  "components/captain/intelligence/bank-csv-supercharger.tsx",
  "components/captain/intelligence/bank-csv-upload-panel.tsx",
  "components/captain/intelligence/bank-csv-review-table.tsx",
  "components/captain/intelligence/bank-csv-save-panel.tsx",
  "components/captain/intelligence/household-scenarios-panel.tsx",
] as const;

/**
 * Relative paths allowed to still use micro mono tabular (counts, dates,
 * rank chrome, secondary companions — not primary AUM/P&L cells).
 */
const ALLOWLIST = new Set([
  // Rank / filter counts
  "components/captain/fleet/fleet-page-toolbar.tsx",
  "components/captain/radar/radar-scan-table.tsx",
  "components/captain/radar/watchlist-panel.tsx",
  "components/captain/radar/radar-page-client.tsx",
  // Masked IBAN, not a money amount
  "components/captain/accounts/account-detail-sheet.tsx",
  // Date columns + imported count chips (not amount columns)
  "components/captain/logbook/logbook-table-desktop.tsx",
  "components/captain/logbook/logbook-filter-collapsible.tsx",
  "components/captain/logbook/logbook-table-footer.tsx",
  "components/captain/logbook/logbook-transaction-form-sheet.tsx",
  "components/captain/budget/budget-transaction-inbox.tsx",
  // Date column extracted from the inbox table (not the amount column)
  "components/captain/budget/budget-inbox-desktop-table.tsx",
  "components/captain/budget/budget-draft-from-actuals-panel.tsx",
  // Impact preview: telemetry/FX native cash under the base decision (12px)
  "components/captain/logbook/logbook-transaction-impact-preview.tsx",
]);

/** font-mono … text-xs … tabular-nums (any order of the three tokens on one line). */
const MICRO_MONO_TABULAR = /(?=.*font-mono)(?=.*text-xs)(?=.*tabular-nums).+/;

function walkTsxFiles(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === "node_modules" || name === ".next") continue;
    const full = path.join(dir, name);
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walkTsxFiles(full, out);
      continue;
    }
    if (
      (name.endsWith(".tsx") || name.endsWith(".ts")) &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

function collectScanFiles(): string[] {
  const files = new Set<string>();
  for (const rel of SCAN_REL_DIRS) {
    for (const f of walkTsxFiles(path.join(ROOT, rel))) {
      files.add(f);
    }
  }
  for (const rel of SCAN_REL_FILES) {
    files.add(path.join(ROOT, rel));
  }
  return [...files];
}

describe("money-critical type floor guard", () => {
  it("rejects font-mono + text-xs + tabular-nums on primary finance surfaces", () => {
    const files = collectScanFiles();
    expect(files.length).toBeGreaterThan(20);

    const offenders: string[] = [];
    for (const file of files) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (ALLOWLIST.has(rel)) continue;
      if (rel.includes("money-critical-type-floor-guard")) continue;

      let src: string;
      try {
        src = readFileSync(file, "utf8");
      } catch {
        continue;
      }

      const lines = src.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        if (!line.includes("font-mono") || !line.includes("text-xs")) continue;
        // Join a small window so multi-line className templates still match.
        const window = lines.slice(i, i + 4).join(" ");
        if (MICRO_MONO_TABULAR.test(window)) {
          offenders.push(`${rel}:${i + 1}`);
          break;
        }
      }
    }

    expect(
      offenders,
      [
        "Money-critical mono amounts must be ≥ text-sm (14 px), not text-xs.",
        "Use AmountDisplay md/lg or font-mono text-sm tabular-nums.",
        "See docs/ui-guidelines.md § Density & scale principles.",
        "If this is intentional chrome (counts/dates), add the path to ALLOWLIST in money-critical-type-floor-guard.test.ts.",
        ...offenders,
      ].join("\n"),
    ).toEqual([]);
  });

  it("keeps PreviewCard impact values at the 14px money floor", () => {
    const css = readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
    const block = css.match(/\.captain-preview-grid-value\s*\{([^}]+)\}/)?.[1];
    expect(block, "missing .captain-preview-grid-value rule").toBeTruthy();
    expect(block).toMatch(/font-size:\s*0\.875rem/);
    expect(block).not.toMatch(/font-size:\s*0\.75rem/);
  });
});

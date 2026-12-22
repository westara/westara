import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function source(file: string): string {
  return readFileSync(path.join(process.cwd(), file), "utf8");
}

/**
 * Screen readers hear one short line per change, never the whole result
 * section or chart wrapper again on every keystroke or filter change.
 */
describe("report live regions", () => {
  it.each([
    "components/captain/reports/benchmark-report-panel.tsx",
    "components/captain/calculators/fire-report-panel.tsx",
    "components/captain/calculators/loan-calculator-panel.tsx",
    "components/captain/calculators/investment-calculator-panel.tsx",
  ])("%s announces only through one sr-only line", (file) => {
    const text = source(file);
    const live = text.match(/<[a-z][^>]*aria-live=[^>]*>/gi) ?? [];
    expect(live).toHaveLength(1);
    expect(live[0]).toMatch(/^<p\b/);
    expect(live[0]).toContain('className="sr-only"');
  });
});

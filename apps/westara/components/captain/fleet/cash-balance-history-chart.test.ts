import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { formatDateDayMonth } from "@/lib/captain/core/formatters";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

const source = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/fleet/cash-balance-history-chart.tsx",
  ),
  "utf8",
);

describe("cash saldo chart x-axis", () => {
  it("formats ticks with the locale's day-month order, not ISO MM-DD", () => {
    expect(source).toContain("formatDateDayMonth(String(value), formatLocale)");
    expect(source).not.toContain("label.slice(5)");
  });

  it("reads 15.03. for de, not 03-15", () => {
    const de = formatLocaleForUiLocale("de");
    const tick = formatDateDayMonth("2026-03-15", de);
    expect(tick).toMatch(/15\.03\.?/);
    expect(tick).not.toContain("03-15");
  });
});

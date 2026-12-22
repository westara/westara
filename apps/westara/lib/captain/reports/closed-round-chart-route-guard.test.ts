import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

describe("closed round chart route", () => {
  it("reads stored history only — no vendor seed on open", () => {
    const route = readFileSync(
      path.join(
        westaraAppRoot(),
        "app/api/reports/closed/round-chart/route.ts",
      ),
      "utf8",
    );
    expect(route).toContain("getSymbolPriceHistory");
    expect(route).toContain("getSymbolChartEventsBetween");
    expect(route).toContain("resolveHistoryInstrumentRef");
    expect(route).not.toContain("ensurePriceHistoryForSymbol");
    expect(route).not.toContain("getSymbolChartEvents(");
  });
});

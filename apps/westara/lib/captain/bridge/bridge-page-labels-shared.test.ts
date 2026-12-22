import { describe, expect, it } from "vitest";

import {
  bridgeAccountSummaryLabel,
  perMonthUnit,
  preciousMetalFootnoteLabel,
} from "@/lib/captain/bridge/bridge-page-labels-shared";

const t = ((key: string) => key) as never;

describe("bridge page labels", () => {
  it("keeps the slash unit from a committed hint", () => {
    expect(perMonthUnit("Verträge / Monat")).toBe("/ Monat");
    expect(perMonthUnit("monthly")).toBeNull();
  });

  it("maps a precious-metal footnote or returns empty", () => {
    expect(preciousMetalFootnoteLabel(t, "gold")).toBe("illiquid.metals.gold");
    expect(preciousMetalFootnoteLabel(t, null)).toBe("");
    expect(preciousMetalFootnoteLabel(t, "unobtainium")).toBe("");
  });

  it("uses the many-label only when the type count is above one", () => {
    expect(bridgeAccountSummaryLabel("giro", 2, t, t, t)).toBe(
      "kpi.accountsTypeMany.giro",
    );
    expect(bridgeAccountSummaryLabel("giro", 1, t, t, t)).toBe("kindCash");
  });
});

describe("Portemonnaie v3 Konten row", () => {
  it("cashOnHand reads cash.accountRowLabel when tCash is given", async () => {
    const { bridgeAccountSummaryLabel } = await import(
      "@/lib/captain/bridge/bridge-page-labels-shared"
    );
    const t = ((key: string) => key) as never;
    const tCash = ((key: string) => `cash.${key}`) as never;
    for (const count of [1, 2]) {
      expect(
        bridgeAccountSummaryLabel("cashOnHand", count, t, t, t, tCash),
      ).toBe("cash.accountRowLabel");
    }
    expect(bridgeAccountSummaryLabel("giro", 2, t, t, t, tCash)).toBe(
      "kpi.accountsTypeMany.giro",
    );
  });
});

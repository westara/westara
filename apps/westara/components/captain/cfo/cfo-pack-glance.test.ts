import { describe, expect, it } from "vitest";

import { cfoPackGlanceTexts } from "@/components/captain/cfo/cfo-pack-cards";
import { buildCfoPack } from "@/lib/captain/ai/cfo-pack-shared";

function runwayText(firstBooking: string) {
  const pack = buildCfoPack({
    asOf: "2026-12-25",
    cashOnHand: 1250,
    actuals: [
      {
        id: "a",
        date: firstBooking,
        payee: "REWE",
        flow: "expense",
        amount: 48.2,
        category: "Groceries",
      },
    ],
  });
  return cfoPackGlanceTexts(
    pack,
    { runwayUnit: "Monate", spendMultiple: undefined },
    "de-DE",
  ).runwayText;
}

describe("Reichweite on Haushalt", () => {
  it("waits until a month of spending is known", () => {
    expect(runwayText("2026-12-25")).toBeNull();
    expect(runwayText("2026-11-27")).toBeNull();
  });

  it("shows once the first spending is 30 days back", () => {
    expect(runwayText("2026-11-26")).toContain("Monate");
  });
});

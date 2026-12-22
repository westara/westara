import { describe, expect, it } from "vitest";

import {
  formatBridgeDayDriverOpenAria,
  formatBridgeDayDriversAria,
  formatBridgeDayDriversOne,
  formatBridgeDayDriversTwo,
  joinBridgeDayDriverSymbols,
} from "@/lib/captain/bridge/bridge-day-drivers-copy-shared";

describe("bridge day drivers copy fallbacks", () => {
  it("formats EN templates", () => {
    expect(formatBridgeDayDriversOne("en", "NVDA")).toBe("NVDA");
    expect(formatBridgeDayDriversTwo("en", "NVDA", "BTC")).toBe("NVDA · BTC");
    expect(formatBridgeDayDriversAria("en", "NVDA")).toContain("NVDA");
  });

  it("formats DE templates without English jargon", () => {
    expect(formatBridgeDayDriversOne("de", "SAP")).toBe("SAP");
    expect(formatBridgeDayDriversTwo("de", "SAP", "BTC")).toBe("SAP · BTC");
    expect(formatBridgeDayDriversAria("de", "SAP")).toMatch(/Tagesergebnis/);
  });

  it("keeps two-symbol lines short enough for a 2-up mobile KPI", () => {
    expect(formatBridgeDayDriversTwo("de", "BTC", "DN3").length).toBeLessThan(
      16,
    );
    expect(formatBridgeDayDriversTwo("en", "BTC", "DN3").length).toBeLessThan(
      16,
    );
  });

  it("joins three tickers and names the Holdings sheet on open", () => {
    expect(joinBridgeDayDriverSymbols(["BTC", "CLSK", "NVDA"])).toBe(
      "BTC · CLSK · NVDA",
    );
    expect(formatBridgeDayDriverOpenAria("en", "CLSK")).toMatch(/CLSK/);
    expect(formatBridgeDayDriverOpenAria("de", "CLSK")).toMatch(/Positionen/);
  });
});

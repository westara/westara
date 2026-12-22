import { describe, expect, it } from "vitest";

import { resolveBridgeChromeCopy } from "@/lib/captain/core/bridge-focus-copy-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

describe("resolveBridgeChromeCopy", () => {
  it("uses household titles without investment language", () => {
    const chrome = resolveBridgeChromeCopy(
      EN_FAMILY_WEALTH_COPY_EXPORT,
      "household",
    );
    expect(chrome.title).toBe(
      EN_FAMILY_WEALTH_COPY_EXPORT.bridgeTitleHousehold,
    );
    expect(chrome.title).toBe("Overview");
    expect(chrome.description).toBe(
      EN_FAMILY_WEALTH_COPY_EXPORT.bridgeDescriptionHousehold,
    );
    expect(chrome.description).toBe("Where you stand and where it's heading");
    expect(chrome.description).not.toMatch(/invest/i);
    expect(chrome.barEmptyHint).not.toMatch(/invest/i);
    expect(chrome.liveMomentLead).not.toMatch(/invest/i);
  });

  it("uses portfolio titles without household spend language", () => {
    const chrome = resolveBridgeChromeCopy(
      EN_FAMILY_WEALTH_COPY_EXPORT,
      "portfolio",
    );
    expect(chrome.title).toBe(
      EN_FAMILY_WEALTH_COPY_EXPORT.bridgeTitlePortfolio,
    );
    expect(chrome.description).toBe(
      EN_FAMILY_WEALTH_COPY_EXPORT.bridgeDescriptionPortfolio,
    );
    expect(chrome.description).toBe("Where you stand and where it's heading");
    expect(chrome.description).not.toMatch(/household finances/i);
  });

  it("keeps unified wealth chrome for default focus", () => {
    const chrome = resolveBridgeChromeCopy(
      EN_FAMILY_WEALTH_COPY_EXPORT,
      "unified",
    );
    expect(chrome.title).toBe(EN_FAMILY_WEALTH_COPY_EXPORT.bridgeTitle);
    expect(chrome.title).toBe("Overview");
    expect(chrome.description).toBe(
      EN_FAMILY_WEALTH_COPY_EXPORT.bridgeDescription,
    );
    expect(chrome.description).toBe("Where you stand and where it's heading");
  });
});

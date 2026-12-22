import { describe, expect, it } from "vitest";

import {
  INTEGRATION_CATEGORIES,
  INTEGRATION_SOON_SLOTS,
  soonSlotsForCategory,
} from "@/lib/captain/integrations/integrations-catalog";

describe("integrations catalog", () => {
  it("defines navigable categories", () => {
    expect(INTEGRATION_CATEGORIES.map((c) => c.id)).toEqual([
      "intelligence",
      "market-data",
      "brokers",
      "roadmap",
    ]);
  });

  it("groups soon slots by category for grid sections", () => {
    // Open Banking graduated to AIS pilot — only broker OAuth roadmap slots remain
    expect(soonSlotsForCategory("brokers").map((s) => s.id)).toEqual([
      "retail-broker",
      "multi-asset-broker",
    ]);
    expect(
      INTEGRATION_SOON_SLOTS.every((slot) =>
        INTEGRATION_CATEGORIES.some((c) => c.id === slot.category),
      ),
    ).toBe(true);
  });
});

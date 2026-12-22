import { describe, expect, it } from "vitest";

import { alertTypeLabel } from "@/lib/captain/alerts/alerts-shared";

describe("alerts-shared", () => {
  it("maps alert types to labels", () => {
    expect(alertTypeLabel("price_above")).toBe("Price above");
    expect(alertTypeLabel("aum_change")).toBe("AUM change %");
  });

  it("falls back to the raw type when unknown", () => {
    expect(alertTypeLabel("custom_rule" as "price_above")).toBe("custom_rule");
  });
});

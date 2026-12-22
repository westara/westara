import { describe, expect, it } from "vitest";

import {
  FREE_OPEN_RECEIVABLES,
  openReceivablesLimit,
} from "@/lib/captain/receivables/receivable-plan-shared";

describe("open receivables cap", () => {
  it("limits Free to two open receivables", () => {
    expect(
      openReceivablesLimit({
        planId: "saas_free",
        billingMode: "subscription",
      }),
    ).toBe(FREE_OPEN_RECEIVABLES);
    expect(
      openReceivablesLimit({ planId: "saas_free", billingMode: "none" }),
    ).toBe(2);
  });

  it("leaves the signup trial, Solo, Family, and Sovereign unlimited", () => {
    expect(
      openReceivablesLimit({ planId: "saas_free", billingMode: "trial" }),
    ).toBeNull();
    expect(openReceivablesLimit({ planId: "saas_pro" })).toBeNull();
    expect(openReceivablesLimit({ planId: "saas_family" })).toBeNull();
    expect(openReceivablesLimit({ planId: "sovereign_full" })).toBeNull();
  });
});

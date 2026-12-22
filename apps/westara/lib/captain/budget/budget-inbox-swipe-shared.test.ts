import { describe, expect, it } from "vitest";

import { resolveBudgetInboxSwipeLeft } from "@/lib/captain/budget/budget-inbox-swipe-shared";

describe("resolveBudgetInboxSwipeLeft", () => {
  it("hides the rail when the module is off or the row is still queued", () => {
    expect(
      resolveBudgetInboxSwipeLeft({
        contractsEnabled: false,
        transactionId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      }),
    ).toBeNull();
    expect(
      resolveBudgetInboxSwipeLeft({
        contractsEnabled: true,
        transactionId: "temp-abc",
      }),
    ).toBeNull();
  });

  it("marks an unlinked live booking and opens a linked one", () => {
    expect(
      resolveBudgetInboxSwipeLeft({
        contractsEnabled: true,
        transactionId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      }),
    ).toBe("mark-contract");
    expect(
      resolveBudgetInboxSwipeLeft({
        contractsEnabled: true,
        transactionId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        contractId: "contract-1",
      }),
    ).toBe("open-contract");
  });
});

import { describe, expect, it } from "vitest";

import { HOUSEHOLD_BILLING_ARCHIVE_REASON } from "@/lib/billing/household-billing-archive-shared";

describe("HOUSEHOLD_BILLING_ARCHIVE_REASON", () => {
  it("uses a stable household_deleted reason for retention rows", () => {
    expect(HOUSEHOLD_BILLING_ARCHIVE_REASON.householdDeleted).toBe(
      "household_deleted",
    );
  });
});

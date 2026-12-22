import { describe, expect, it } from "vitest";

import {
  formatArchivedAmount,
  formatArchiveReason,
} from "@/lib/ops/tenant-billing-archive-shared";

describe("formatArchiveReason", () => {
  it("maps household_deleted to a readable label", () => {
    expect(formatArchiveReason("household_deleted")).toBe("Household deleted");
  });

  it("falls back to spaced unknown reasons", () => {
    expect(formatArchiveReason("manual_export")).toBe("manual export");
  });
});

describe("formatArchivedAmount", () => {
  it("formats cents with currency", () => {
    const formatted = formatArchivedAmount(1999, "EUR");
    expect(formatted).toContain("19.99");
  });

  it("returns dash when amount is missing", () => {
    expect(formatArchivedAmount(null, "EUR")).toBe("—");
  });
});

import { describe, expect, it } from "vitest";

import { labelForHouseholdPersonFilter } from "@/lib/household/household-person-filter-label-shared";

const OPTIONS = [
  { value: "all", label: "All" },
  { value: "me", label: "Me" },
  { value: "person-a", label: "Alex" },
];

describe("labelForHouseholdPersonFilter", () => {
  it("returns null when the chip is hidden", () => {
    expect(labelForHouseholdPersonFilter([], "me")).toBeNull();
  });

  it("uses the current filter when it is in the option list", () => {
    expect(labelForHouseholdPersonFilter(OPTIONS, "me")).toBe("Me");
    expect(labelForHouseholdPersonFilter(OPTIONS, "person-a")).toBe("Alex");
  });

  it("falls back to All when the serialized value is unknown", () => {
    expect(labelForHouseholdPersonFilter(OPTIONS, "missing")).toBe("All");
  });
});

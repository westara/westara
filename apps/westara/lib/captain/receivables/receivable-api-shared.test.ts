import { describe, expect, it } from "vitest";

import { receivableCreateSchema } from "@/lib/captain/receivables/receivable-api-shared";

describe("receivableCreateSchema ownerLabel", () => {
  const base = {
    label: "GÖ",
    amount: 5000,
    date: "2026-01-15",
  };

  it("stores a trimmed Inhaber and clears a blank", () => {
    expect(
      receivableCreateSchema.parse({ ...base, ownerLabel: "  Max Beispiel " })
        .ownerLabel,
    ).toBe("Max Beispiel");
    expect(
      receivableCreateSchema.parse({ ...base, ownerLabel: "   " }).ownerLabel,
    ).toBeNull();
    expect(
      receivableCreateSchema.parse({ ...base, ownerLabel: null }).ownerLabel,
    ).toBeNull();
    expect(receivableCreateSchema.parse(base).ownerLabel).toBeUndefined();
  });
});

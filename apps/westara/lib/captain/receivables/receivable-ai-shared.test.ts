import { describe, expect, it } from "vitest";

import { maskAccountsForXaiOutbound } from "@/lib/captain/receivables/receivable-ai-shared";

describe("receivable AI masking", () => {
  it("placeholders borrower labels and leaves other account names", () => {
    const raw = "M.K.";
    const masked = maskAccountsForXaiOutbound([
      { id: "giro", name: "Giro", accountType: "bank_cash" },
      { id: "a", name: raw, accountType: "receivable" },
      { id: "b", name: "Oma", accountType: "receivable" },
    ]);
    const serialized = JSON.stringify(masked);
    expect(serialized).not.toContain(raw);
    expect(serialized).not.toContain("Oma");
    expect(masked[0]?.name).toBe("Giro");
    expect(masked[1]?.name).toBe("Forderung 1");
    expect(masked[2]?.name).toBe("Forderung 2");
  });
});

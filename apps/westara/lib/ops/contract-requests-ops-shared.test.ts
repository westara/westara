import { describe, expect, it } from "vitest";

import {
  contractRefundDueAt,
  contractRequestSlaDueAt,
} from "@/lib/ops/contract-requests-ops-shared";

describe("contract request SLA (1 working day)", () => {
  it("Monday → end of Tuesday (Berlin)", () => {
    expect(
      contractRequestSlaDueAt(new Date("2026-09-28T08:00:00Z")).toISOString(),
    ).toBe("2026-09-29T21:59:59.999Z");
  });

  it("Friday and Saturday → end of Monday", () => {
    for (const iso of ["2026-10-02T15:00:00Z", "2026-10-03T10:00:00Z"]) {
      expect(contractRequestSlaDueAt(new Date(iso)).toISOString()).toBe(
        "2026-10-05T21:59:59.999Z",
      );
    }
  });

  it("refund due 14 days after receipt", () => {
    expect(
      contractRefundDueAt(new Date("2026-09-27T10:00:00Z")).toISOString(),
    ).toBe("2026-10-11T10:00:00.000Z");
  });
});

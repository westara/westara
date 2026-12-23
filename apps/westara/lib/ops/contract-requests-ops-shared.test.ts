import { describe, expect, it } from "vitest";

import {
  contractRefundDueAt,
  contractRequestSlaDueAt,
  summarizeOpsContractDigest,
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

describe("summarizeOpsContractDigest", () => {
  const now = new Date("2026-10-10T12:00:00Z");

  it("returns zeroes on empty input", () => {
    expect(summarizeOpsContractDigest([], now)).toEqual({
      pendingReview: 0,
      slaOverdue: 0,
      refundDue: 0,
    });
  });

  it("counts pending review, overdue non-objected SLAs, and active refunds due", () => {
    const overdueSubmit = new Date("2026-10-06T09:00:00Z"); // Tue -> SLA Wed end of day
    const freshSubmit = new Date("2026-10-09T15:00:00Z"); // Fri -> SLA Mon end of day
    expect(
      summarizeOpsContractDigest(
        [
          {
            status: "pending_review",
            submittedAt: overdueSubmit,
            refundReviewRequired: true,
            objectedAt: null,
          },
          {
            status: "received",
            submittedAt: freshSubmit,
            refundReviewRequired: false,
            objectedAt: null,
          },
          {
            // Objected rows should not count as overdue SLA
            status: "pending_review",
            submittedAt: overdueSubmit,
            refundReviewRequired: false,
            objectedAt: freshSubmit,
          },
          {
            // Processed refund rows should not count as refundDue
            status: "processed",
            submittedAt: overdueSubmit,
            refundReviewRequired: true,
            objectedAt: null,
          },
          {
            // Rejected refund rows should not count as refundDue
            status: "rejected",
            submittedAt: overdueSubmit,
            refundReviewRequired: true,
            objectedAt: null,
          },
          {
            // Verified row still needing manual refund payout
            status: "verified",
            submittedAt: overdueSubmit,
            refundReviewRequired: true,
            objectedAt: null,
          },
        ],
        now,
      ),
    ).toEqual({
      pendingReview: 3,
      slaOverdue: 1,
      refundDue: 2,
    });
  });
});

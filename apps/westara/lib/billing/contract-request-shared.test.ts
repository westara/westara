import { describe, expect, it } from "vitest";

import {
  berlinDayKey,
  type ContractMatchFacts,
  type ContractSubscriptionFacts,
  contractRequestInputSchema,
  decideContractRequest,
  isYearlyAfterFirstTerm,
  resolveWithdrawalWindowStatus,
  withdrawalWindowEndsAt,
  YEARLY_AFTER_FIRST_TERM_NOTICE_MONTHS,
  yearlyAfterFirstTermEndAt,
  yearlyNoticeEndAt,
} from "@/lib/billing/contract-request-shared";

const NOW = new Date("2026-09-27T10:00:00Z");

function sub(
  over: Partial<ContractSubscriptionFacts> = {},
): ContractSubscriptionFacts {
  return {
    id: "sub_test_remappable",
    status: "active",
    cancelAtPeriodEnd: false,
    periodEnd: new Date("2026-10-15T08:00:00Z"),
    startedAt: new Date("2026-09-15T08:00:00Z"),
    interval: "month",
    ...over,
  };
}

function owner(
  s: ContractSubscriptionFacts | null = sub(),
): ContractMatchFacts {
  return { role: "owner", paymentMethod: "stripe", subscription: s };
}

describe("withdrawal window (Berlin, § 187/188 BGB)", () => {
  it("ends at the end of day 14 in Berlin, conclusion day not counted", () => {
    const concluded = new Date("2026-09-01T09:00:00Z");
    const end = withdrawalWindowEndsAt(concluded);
    expect(berlinDayKey(end)).toBe("2026-09-15");
    // 23:59:59.999 CEST = 21:59:59.999Z
    expect(end.toISOString()).toBe("2026-09-15T21:59:59.999Z");
  });

  it("handles late-evening Berlin conclusion across UTC midnight", () => {
    // 23:30 Berlin on 1 Sep = 21:30Z → still Berlin day 1 Sep.
    const end = withdrawalWindowEndsAt(new Date("2026-09-01T21:30:00Z"));
    expect(berlinDayKey(end)).toBe("2026-09-15");
  });

  it("classifies within / outside / unknown", () => {
    const concluded = new Date("2026-09-01T09:00:00Z");
    expect(
      resolveWithdrawalWindowStatus(
        concluded,
        new Date("2026-09-15T21:00:00Z"),
      ),
    ).toBe("within");
    expect(
      resolveWithdrawalWindowStatus(
        concluded,
        new Date("2026-09-15T22:00:01Z"),
      ),
    ).toBe("outside_window");
    expect(resolveWithdrawalWindowStatus(null, NOW)).toBe("unknown");
  });
});

describe("contractRequestInputSchema", () => {
  const base = { type: "cancel", name: "Anna", email: "Anna@Example.com " };

  it("normalizes email and defaults confirmation email", () => {
    const out = contractRequestInputSchema.parse(base);
    expect(out.email).toBe("anna@example.com");
    expect(out.confirmationEmail).toBe("anna@example.com");
    expect(out.kind).toBe("ordinary");
  });

  it("treats extraordinary without reason as ordinary and flags it", () => {
    const out = contractRequestInputSchema.parse({
      ...base,
      kind: "extraordinary",
    });
    expect(out.kind).toBe("ordinary");
    expect(out.extraordinaryWithoutReason).toBe(true);
  });

  it("never stores a withdrawal reason or requested date", () => {
    const out = contractRequestInputSchema.parse({
      ...base,
      type: "withdraw",
      kind: "extraordinary",
      reason: "x",
      requestedDate: "2026-12-01",
      orderDate: "2026-09-01",
    });
    expect(out.reason).toBeNull();
    expect(out.requestedDate).toBeNull();
    expect(out.orderDate).toBe("2026-09-01");
  });

  it("rejects invalid email", () => {
    expect(
      contractRequestInputSchema.safeParse({ ...base, email: "nope" }).success,
    ).toBe(false);
  });
});

describe("decideContractRequest — cancel", () => {
  const input = {
    type: "cancel" as const,
    kind: "ordinary" as const,
    requestedDate: null,
    windowStatus: null,
    now: NOW,
  };

  it("ordinary owner with active Stripe sub → cancel_at_period_end, processed", () => {
    const d = decideContractRequest({ ...input, match: owner() });
    expect(d.status).toBe("processed");
    expect(d.stripeAction).toBe("set_cancel_at_period_end");
    expect(d.contractEndAt?.toISOString()).toBe("2026-10-15T08:00:00.000Z");
    expect(d.refundReviewRequired).toBe(false);
  });

  it("requested date after period end → cancel_at on that Berlin day", () => {
    const d = decideContractRequest({
      ...input,
      requestedDate: "2026-12-31",
      match: owner(),
    });
    expect(d.stripeAction).toBe("set_cancel_at_date");
    expect(berlinDayKey(d.cancelAt as Date)).toBe("2026-12-31");
  });

  it("already scheduled stays processed without a new Stripe call", () => {
    const d = decideContractRequest({
      ...input,
      match: owner(sub({ cancelAtPeriodEnd: true })),
    });
    expect(d.stripeAction).toBe("already_scheduled");
    expect(d.status).toBe("processed");
  });

  it.each([
    ["no_match", { role: "none", paymentMethod: null, subscription: null }],
    [
      "non_owner",
      { role: "member", paymentMethod: "stripe", subscription: sub() },
    ],
    [
      "bitcoin_plan",
      { role: "owner", paymentMethod: "btcpay", subscription: null },
    ],
    [
      "ambiguous_household",
      {
        role: "owner",
        ambiguous: true,
        paymentMethod: "stripe",
        subscription: sub(),
      },
    ],
    ["no_active_subscription", owner(sub({ status: "canceled" }))],
  ] as const)("%s → needs_review, no Stripe action", (reason, match) => {
    const d = decideContractRequest({
      ...input,
      match: match as ContractMatchFacts,
    });
    expect(d.status).toBe("needs_review");
    expect(d.reviewReason).toBe(reason);
    expect(d.stripeAction).toBe("none");
  });

  it("extraordinary → needs_review but still schedules the ordinary end", () => {
    const d = decideContractRequest({
      ...input,
      kind: "extraordinary",
      match: owner(),
    });
    expect(d.status).toBe("needs_review");
    expect(d.reviewReason).toBe("extraordinary");
    expect(d.stripeAction).toBe("set_cancel_at_period_end");
  });

  it("yearly within first year keeps cancel_at_period_end", () => {
    const d = decideContractRequest({
      ...input,
      match: owner(
        sub({
          interval: "year",
          startedAt: new Date("2026-03-01T00:00:00Z"),
          periodEnd: new Date("2027-03-01T00:00:00Z"),
        }),
      ),
    });
    expect(d.stripeAction).toBe("set_cancel_at_period_end");
    expect(d.status).toBe("processed");
  });

  it("yearly after year one → cancel_at next anniversary ≥ 1 month + refund review", () => {
    const d = decideContractRequest({
      ...input,
      match: owner(
        sub({
          interval: "year",
          startedAt: new Date("2025-03-01T00:00:00Z"),
          periodEnd: new Date("2027-03-01T00:00:00Z"),
        }),
      ),
    });
    expect(d.stripeAction).toBe("set_cancel_at_date");
    // Declared 27 Sep → earliest 27 Oct → next 1st-of-month anniversary: 1 Nov.
    expect((d.cancelAt as Date).toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(d.contractEndAt).toEqual(d.cancelAt);
    expect(d.reviewReason).toBe("yearly_refund_due");
    expect(d.refundReviewRequired).toBe(true);
  });

  it("yearly after year one honours a later requested date", () => {
    const d = decideContractRequest({
      ...input,
      requestedDate: "2027-01-31",
      match: owner(
        sub({
          interval: "year",
          startedAt: new Date("2025-03-01T00:00:00Z"),
          periodEnd: new Date("2027-03-01T00:00:00Z"),
        }),
      ),
    });
    expect(berlinDayKey(d.cancelAt as Date)).toBe("2027-01-31");
  });

  it("yearly after year one never goes past the paid period (+ one notice step)", () => {
    const d = decideContractRequest({
      ...input,
      requestedDate: "2028-06-30",
      match: owner(
        sub({
          interval: "year",
          startedAt: new Date("2025-03-01T00:00:00Z"),
          periodEnd: new Date("2027-03-01T00:00:00Z"),
        }),
      ),
    });
    expect((d.cancelAt as Date).toISOString()).toBe("2027-03-01T00:00:00.000Z");
  });

  it("extraordinary yearly after year one still schedules the notice date", () => {
    const d = decideContractRequest({
      ...input,
      kind: "extraordinary",
      match: owner(
        sub({
          interval: "year",
          startedAt: new Date("2025-03-01T00:00:00Z"),
          periodEnd: new Date("2027-03-01T00:00:00Z"),
        }),
      ),
    });
    expect(d.reviewReason).toBe("extraordinary");
    expect((d.cancelAt as Date).toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("decideContractRequest — withdraw", () => {
  const input = {
    type: "withdraw" as const,
    kind: "ordinary" as const,
    requestedDate: null,
    now: NOW,
  };

  it("within window → cancel immediately + refund review (never auto-refund)", () => {
    const d = decideContractRequest({
      ...input,
      windowStatus: "within",
      match: owner(),
    });
    expect(d.stripeAction).toBe("cancel_immediately");
    expect(d.refundReviewRequired).toBe(true);
    expect(d.status).toBe("needs_review");
    expect(d.reviewReason).toBe("refund_due");
  });

  it("outside window is still accepted, flagged for ops, no Stripe action", () => {
    const d = decideContractRequest({
      ...input,
      windowStatus: "outside_window",
      match: owner(),
    });
    expect(d.reviewReason).toBe("outside_window");
    expect(d.stripeAction).toBe("none");
  });

  it("unknown window → review", () => {
    const d = decideContractRequest({
      ...input,
      windowStatus: "unknown",
      match: owner(),
    });
    expect(d.reviewReason).toBe("window_unknown");
  });
});

describe("yearly helpers", () => {
  it("notice is one month (single constant)", () => {
    expect(YEARLY_AFTER_FIRST_TERM_NOTICE_MONTHS).toBe(1);
  });

  it("yearlyNoticeEndAt picks the first anniversary ≥ declaration + 1 month", () => {
    const start = new Date("2024-10-15T08:00:00Z");
    // 27 Sep → floor 27 Oct → 15 Oct too early → 15 Nov.
    expect(
      yearlyNoticeEndAt(start, new Date("2026-09-27T10:00:00Z")).toISOString(),
    ).toBe("2026-11-15T08:00:00.000Z");
    // 10 Sep → floor 10 Oct → 15 Oct qualifies.
    expect(
      yearlyNoticeEndAt(start, new Date("2026-09-10T10:00:00Z")).toISOString(),
    ).toBe("2026-10-15T08:00:00.000Z");
    // Exactly one month before an anniversary lands on that anniversary.
    expect(
      yearlyNoticeEndAt(start, new Date("2026-09-15T08:00:00Z")).toISOString(),
    ).toBe("2026-10-15T08:00:00.000Z");
  });

  it("anniversaries of a 31st start clamp and never drift", () => {
    const start = new Date("2025-01-31T09:00:00Z");
    // 5 Mar → floor 5 Apr → 31 Mar too early → 30 Apr (clamped).
    expect(
      yearlyNoticeEndAt(start, new Date("2026-03-05T10:00:00Z")).toISOString(),
    ).toBe("2026-04-30T09:00:00.000Z");
    // 5 Apr → floor 5 May → 30 Apr too early → 31 May (back to the 31st).
    expect(
      yearlyNoticeEndAt(start, new Date("2026-04-05T10:00:00Z")).toISOString(),
    ).toBe("2026-05-31T09:00:00.000Z");
    // Across the year boundary into February.
    expect(
      yearlyNoticeEndAt(start, new Date("2026-12-20T10:00:00Z")).toISOString(),
    ).toBe("2027-01-31T09:00:00.000Z");
    expect(
      yearlyNoticeEndAt(start, new Date("2027-01-05T10:00:00Z")).toISOString(),
    ).toBe("2027-02-28T09:00:00.000Z");
  });

  it("yearlyAfterFirstTermEndAt caps at max(notice, paid period end)", () => {
    const startedAt = new Date("2024-10-15T08:00:00Z");
    const now = new Date("2026-09-27T10:00:00Z");
    // Paid through 15 Oct, notice lands 15 Nov → cap is exactly one notice
    // step past the paid period, even for a far-future requested date.
    const periodEnd = new Date("2026-10-15T08:00:00Z");
    const capped = yearlyAfterFirstTermEndAt({
      startedAt,
      periodEnd,
      now,
      requestedDate: "2027-12-31",
    });
    expect(capped.toISOString()).toBe("2026-11-15T08:00:00.000Z");
    const oneStep = new Date(periodEnd);
    oneStep.setUTCMonth(
      oneStep.getUTCMonth() + YEARLY_AFTER_FIRST_TERM_NOTICE_MONTHS,
    );
    expect(capped.getTime()).toBeLessThanOrEqual(oneStep.getTime());
    // Paid through next year: requested date within it is honoured.
    expect(
      berlinDayKey(
        yearlyAfterFirstTermEndAt({
          startedAt,
          periodEnd: new Date("2027-10-15T08:00:00Z"),
          now,
          requestedDate: "2027-02-28",
        }),
      ),
    ).toBe("2027-02-28");
    // An earlier requested date never shortens the notice.
    expect(
      yearlyAfterFirstTermEndAt({
        startedAt,
        periodEnd,
        now,
        requestedDate: "2026-10-01",
      }).toISOString(),
    ).toBe("2026-11-15T08:00:00.000Z");
  });

  it("isYearlyAfterFirstTerm ignores monthly and trialing", () => {
    const started = new Date("2025-01-01T00:00:00Z");
    expect(
      isYearlyAfterFirstTerm(
        { interval: "month", startedAt: started, status: "active" },
        NOW,
      ),
    ).toBe(false);
    expect(
      isYearlyAfterFirstTerm(
        { interval: "year", startedAt: started, status: "trialing" },
        NOW,
      ),
    ).toBe(false);
    expect(
      isYearlyAfterFirstTerm(
        { interval: "year", startedAt: started, status: "active" },
        NOW,
      ),
    ).toBe(true);
  });
});

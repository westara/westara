import { describe, expect, it } from "vitest";

import {
  addBerlinCalendarMonths,
  berlinEndOfDay,
  buildCancellationMessage,
  type CancellationHouseholdMatch,
  cancellationSubmitSchema,
  cancellationTrialEndsOn,
  invoiceCoversSubscriptionPeriod,
  planStripeCancel,
  prepareCancellationSubmit,
  proRataRefundCents,
} from "@/lib/billing/contract-cancellation-shared";

const NOW = new Date("2026-10-11T21:40:00.000Z");

const baseSubmit = {
  kind: "ordinary" as const,
  name: "Ada Captain",
  accountEmail: "Ada@Example.com",
  plan: "solo" as const,
  timing: "next_possible" as const,
  confirmationEmail: "Ada@Example.com",
  locale: "de" as const,
};

function match(
  patch: Partial<CancellationHouseholdMatch> = {},
): CancellationHouseholdMatch {
  return {
    householdId: "hh_1",
    userId: "user_1",
    accountEmail: "ada@example.com",
    paymentMethod: "stripe",
    stripeSubscriptionId: "sub_1",
    subscriptionStatus: "active",
    periodEnd: new Date("2026-11-11T21:59:59.000Z"),
    cancelAtPeriodEnd: false,
    ...patch,
  };
}

describe("prepareCancellationSubmit", () => {
  it("keeps only the legal fields and lowercases email", () => {
    const prepared = prepareCancellationSubmit(
      cancellationSubmitSchema.parse({
        ...baseSubmit,
        reason: "ignored on ordinary",
      }),
      NOW,
    );
    expect(prepared.accountEmail).toBe("ada@example.com");
    expect(prepared.reason).toBeNull();
    expect(prepared.requestedEndOn).toBeNull();
  });

  it("rejects a past end date and an extra field", () => {
    expect(() =>
      prepareCancellationSubmit(
        cancellationSubmitSchema.parse({
          ...baseSubmit,
          timing: "date",
          requestedEndOn: "2026-10-01",
        }),
        NOW,
      ),
    ).toThrow("DATE_PAST");
    expect(
      cancellationSubmitSchema.safeParse({ ...baseSubmit, pause: true })
        .success,
    ).toBe(false);
  });

  it("keeps an optional extraordinary reason", () => {
    const prepared = prepareCancellationSubmit(
      cancellationSubmitSchema.parse({
        ...baseSubmit,
        kind: "extraordinary",
        reason: "  service unused  ",
      }),
      NOW,
    );
    expect(prepared.reason).toBe("service unused");
  });
});

describe("planStripeCancel", () => {
  it("schedules period end for an ordinary matched Stripe subscription", () => {
    expect(
      planStripeCancel({
        prepared: prepareCancellationSubmit(baseSubmit, NOW),
        matches: [match()],
        now: NOW,
      }),
    ).toEqual({ action: "period_end", subscriptionId: "sub_1" });
  });

  it("does not call Stripe for extraordinary, unmatched, or ambiguous households", () => {
    const extraordinary = prepareCancellationSubmit(
      { ...baseSubmit, kind: "extraordinary" },
      NOW,
    );
    expect(
      planStripeCancel({
        prepared: extraordinary,
        matches: [match()],
        now: NOW,
      }).action,
    ).toBe("none");
    const ordinary = prepareCancellationSubmit(baseSubmit, NOW);
    expect(
      planStripeCancel({ prepared: ordinary, matches: [], now: NOW }).action,
    ).toBe("none");
    expect(
      planStripeCancel({
        prepared: ordinary,
        matches: [match(), match({ householdId: "hh_2" })],
        now: NOW,
      }).action,
    ).toBe("none");
  });

  it("keeps period end when the paid period is unknown", () => {
    const prepared = prepareCancellationSubmit(
      { ...baseSubmit, timing: "date", requestedEndOn: "2026-12-01" },
      NOW,
    );
    expect(
      planStripeCancel({
        prepared,
        matches: [match({ periodEnd: null })],
        now: NOW,
      }),
    ).toEqual({ action: "period_end", subscriptionId: "sub_1" });
  });

  it("does not end an ordinary card term before the paid period", () => {
    const prepared = prepareCancellationSubmit(
      { ...baseSubmit, timing: "date", requestedEndOn: "2026-10-20" },
      NOW,
    );
    expect(
      planStripeCancel({
        prepared,
        matches: [match()],
        now: NOW,
      }),
    ).toEqual({ action: "period_end", subscriptionId: "sub_1" });
  });

  it("uses cancel_at when the chosen day is after the paid period", () => {
    const prepared = prepareCancellationSubmit(
      { ...baseSubmit, timing: "date", requestedEndOn: "2026-12-01" },
      NOW,
    );
    const plan = planStripeCancel({
      prepared,
      matches: [match()],
      now: NOW,
    });
    expect(plan.action).toBe("at");
    if (plan.action === "at") {
      expect(plan.cancelAtUnix).toBe(
        Math.floor(berlinEndOfDay("2026-12-01").getTime() / 1000),
      );
    }
  });
});

describe("buildCancellationMessage", () => {
  it("uses Legal's German and English sentences", () => {
    const de = buildCancellationMessage({
      locale: "de",
      receivedAt: NOW,
      plan: "solo",
      kind: "ordinary",
      endAt: new Date("2026-11-11T21:59:59.000Z"),
    });
    expect(de.subject).toBe("Deine Kündigung ist eingegangen");
    expect(de.text).toBe(
      "Wir haben deine Kündigung am 11. Oktober 2026 um 23:40 Uhr erhalten. Vertrag: Solo. Art: ordentlich. Dein Vertrag endet am 11. November 2026; bis dahin bleibt alles nutzbar. Danach geht es mit Kostenlos weiter.",
    );

    const en = buildCancellationMessage({
      locale: "en",
      receivedAt: NOW,
      plan: "family",
      kind: "extraordinary",
      endAt: null,
    });
    expect(en.subject).toBe("We've received your cancellation");
    expect(en.text).toBe(
      "We received your cancellation on 11 October 2026 at 23:40. Contract: Family. Type: extraordinary. We will tell you the contract end date without delay.",
    );
  });

  it("adds a refund sentence only when Stripe created one", () => {
    const de = buildCancellationMessage({
      locale: "de",
      receivedAt: NOW,
      plan: "solo",
      kind: "ordinary",
      endAt: new Date("2026-11-11T22:40:00.000Z"),
      refund: { cents: 4950, currency: "eur" },
    });
    expect(de.text).toContain("Wir erstatten");
    expect(de.text).toContain("49,50");
    expect(de.text.startsWith("Wir haben deine Kündigung am")).toBe(true);

    const plain = buildCancellationMessage({
      locale: "en",
      receivedAt: NOW,
      plan: "solo",
      kind: "ordinary",
      endAt: new Date("2026-11-11T21:59:59.000Z"),
    });
    expect(plain.text).not.toContain("refunding");
  });
});

describe("yearly indefinite renewal", () => {
  const prepared = () => prepareCancellationSubmit(baseSubmit, NOW);
  const yearly = (
    patch: Partial<CancellationHouseholdMatch> = {},
  ): CancellationHouseholdMatch =>
    match({
      billingInterval: "year",
      startedAt: new Date("2024-10-11T21:40:00.000Z"),
      periodStart: new Date("2026-06-11T22:00:00.000Z"),
      periodEnd: new Date("2027-06-11T22:00:00.000Z"),
      ...patch,
    });

  it("keeps the first agreed year on period end with no refund", () => {
    const plan = planStripeCancel({
      prepared: prepared(),
      matches: [
        yearly({
          startedAt: new Date("2026-01-15T00:00:00.000Z"),
          periodStart: new Date("2026-01-15T00:00:00.000Z"),
        }),
      ],
      now: NOW,
    });
    expect(plan).toEqual({ action: "period_end", subscriptionId: "sub_1" });
  });

  it("treats an unknown start as the first term", () => {
    const plan = planStripeCancel({
      prepared: prepared(),
      matches: [yearly({ startedAt: null })],
      now: NOW,
    });
    expect(plan).toEqual({ action: "period_end", subscriptionId: "sub_1" });
  });

  it("ends a renewed year on one month's notice and refunds the remainder", () => {
    const plan = planStripeCancel({
      prepared: prepared(),
      matches: [yearly()],
      now: NOW,
    });
    expect(plan.action).toBe("at");
    if (plan.action !== "at") return;
    expect(plan.refundPrepaid).toBe(true);
    const notice = addBerlinCalendarMonths(NOW, 1);
    expect(plan.cancelAtUnix).toBe(Math.floor(notice.getTime() / 1000));
    expect(notice.toISOString()).toBe("2026-11-11T22:40:00.000Z");
  });

  it("does not start another prepaid year when notice falls after period end", () => {
    const plan = planStripeCancel({
      prepared: prepared(),
      matches: [yearly({ periodEnd: new Date("2026-11-01T23:00:00.000Z") })],
      now: NOW,
    });
    expect(plan).toEqual({ action: "period_end", subscriptionId: "sub_1" });
  });

  it("raises an earlier date to the one-month notice and keeps a later date inside the period", () => {
    const early = planStripeCancel({
      prepared: prepareCancellationSubmit(
        { ...baseSubmit, timing: "date", requestedEndOn: "2026-10-20" },
        NOW,
      ),
      matches: [yearly()],
      now: NOW,
    });
    const notice = addBerlinCalendarMonths(NOW, 1);
    expect(early.action).toBe("at");
    if (early.action === "at") {
      expect(early.cancelAtUnix).toBe(Math.floor(notice.getTime() / 1000));
      expect(early.refundPrepaid).toBe(true);
    }

    const later = planStripeCancel({
      prepared: prepareCancellationSubmit(
        { ...baseSubmit, timing: "date", requestedEndOn: "2026-12-15" },
        NOW,
      ),
      matches: [yearly()],
      now: NOW,
    });
    expect(later.action).toBe("at");
    if (later.action === "at") {
      expect(later.cancelAtUnix).toBe(
        Math.floor(berlinEndOfDay("2026-12-15").getTime() / 1000),
      );
    }
  });

  it("keeps an earlier scheduled end and still marks the prepaid refund", () => {
    const already = new Date("2026-11-01T22:40:00.000Z");
    const plan = planStripeCancel({
      prepared: prepared(),
      matches: [yearly({ cancelAt: already })],
      now: NOW,
    });
    expect(plan).toEqual({
      action: "at",
      subscriptionId: "sub_1",
      cancelAtUnix: Math.floor(already.getTime() / 1000),
      refundPrepaid: true,
    });
  });

  it("does not refund a monthly plan or an extraordinary yearly cancellation", () => {
    expect(
      planStripeCancel({
        prepared: prepared(),
        matches: [yearly({ billingInterval: "month" })],
        now: NOW,
      }),
    ).toEqual({ action: "period_end", subscriptionId: "sub_1" });
    expect(
      planStripeCancel({
        prepared: prepareCancellationSubmit(
          { ...baseSubmit, kind: "extraordinary" },
          NOW,
        ),
        matches: [yearly()],
        now: NOW,
      }).action,
    ).toBe("none");
  });
});

describe("invoiceCoversSubscriptionPeriod", () => {
  it("matches only the subscription period being cut", () => {
    expect(
      invoiceCoversSubscriptionPeriod({
        periodStart: 100,
        periodEnd: 200,
        subscriptionPeriodStart: 100,
        subscriptionPeriodEnd: 200,
      }),
    ).toBe(true);
    expect(
      invoiceCoversSubscriptionPeriod({
        periodStart: 0,
        periodEnd: 100,
        subscriptionPeriodStart: 100,
        subscriptionPeriodEnd: 200,
      }),
    ).toBe(false);
  });
});

describe("proRataRefundCents", () => {
  it("refunds the unused share of the prepaid period", () => {
    expect(
      proRataRefundCents({
        amountPaidCents: 1000,
        periodStartUnix: 0,
        periodEndUnix: 100,
        cancelAtUnix: 40,
      }),
    ).toBe(600);
    expect(
      proRataRefundCents({
        amountPaidCents: 9900,
        periodStartUnix: 0,
        periodEndUnix: 365,
        cancelAtUnix: 365,
      }),
    ).toBe(0);
    expect(
      proRataRefundCents({
        amountPaidCents: 9900,
        periodStartUnix: 0,
        periodEndUnix: 100,
        cancelAtUnix: 0,
      }),
    ).toBe(9900);
  });
});

describe("cancellationTrialEndsOn", () => {
  it("uses the signup-trial end, then a future Stripe trial", () => {
    expect(
      cancellationTrialEndsOn({
        billingMode: "trial",
        subscriptionStatus: "trialing",
        periodEnd: new Date("2026-12-01T22:00:00.000Z"),
        compedUntil: new Date("2026-11-20T22:00:00.000Z"),
        now: NOW,
      }),
    ).toBe("2026-11-20");
    expect(
      cancellationTrialEndsOn({
        billingMode: "subscription",
        subscriptionStatus: "trialing",
        periodEnd: new Date("2026-12-01T22:00:00.000Z"),
        compedUntil: null,
        now: NOW,
      }),
    ).toBe("2026-12-01");
  });

  it("hides a past or missing trial end", () => {
    expect(
      cancellationTrialEndsOn({
        billingMode: "trial",
        subscriptionStatus: null,
        periodEnd: null,
        compedUntil: new Date("2026-10-01T10:00:00.000Z"),
        now: NOW,
      }),
    ).toBeNull();
    expect(
      cancellationTrialEndsOn({
        billingMode: "subscription",
        subscriptionStatus: "active",
        periodEnd: new Date("2026-12-01T22:00:00.000Z"),
        compedUntil: null,
        now: NOW,
      }),
    ).toBeNull();
  });
});

describe("berlinEndOfDay", () => {
  it("lands on 23:59:59 Berlin in summer and winter", () => {
    expect(berlinEndOfDay("2026-10-11").toISOString()).toBe(
      "2026-10-11T21:59:59.000Z",
    );
    expect(berlinEndOfDay("2026-12-01").toISOString()).toBe(
      "2026-12-01T22:59:59.000Z",
    );
  });
});

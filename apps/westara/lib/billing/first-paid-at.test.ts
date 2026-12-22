import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  firstPaidCycleStartSeconds,
  isProvableFirstPaidSaasInvoice,
  saasInvoiceFirstPaidAt,
  shouldStampFirstPaidAt,
} from "@/lib/billing/first-paid-at";

const PAID_SECONDS = 1_768_046_400;
const CREATED_SECONDS = 1_767_225_600;

describe("saasInvoiceFirstPaidAt", () => {
  it("uses status_transitions.paid_at for a positive invoice", () => {
    expect(
      saasInvoiceFirstPaidAt({
        amountPaidCents: 1200,
        paidAtSeconds: PAID_SECONDS,
        createdSeconds: CREATED_SECONDS,
      }),
    ).toEqual(new Date(PAID_SECONDS * 1000));
  });

  it("falls back to created when paid_at is missing", () => {
    expect(
      saasInvoiceFirstPaidAt({
        amountPaidCents: 1200,
        paidAtSeconds: null,
        createdSeconds: CREATED_SECONDS,
      }),
    ).toEqual(new Date(CREATED_SECONDS * 1000));
  });

  it("ignores a zero-amount invoice", () => {
    expect(
      saasInvoiceFirstPaidAt({
        amountPaidCents: 0,
        paidAtSeconds: PAID_SECONDS,
        createdSeconds: CREATED_SECONDS,
      }),
    ).toBeNull();
  });
});

describe("isProvableFirstPaidSaasInvoice", () => {
  const trialEnd = 1_770_595_200;
  const nextCycle = trialEnd + 30 * 86_400;

  it("accepts a positive subscription_create and rejects zero", () => {
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_create",
        amountPaidCents: 1200,
        cycleStartSeconds: [],
        trialEndSeconds: null,
      }),
    ).toBe(true);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_create",
        amountPaidCents: 0,
        cycleStartSeconds: [],
        trialEndSeconds: null,
      }),
    ).toBe(false);
  });

  it("accepts the first cycle after a trial and rejects a later renewal", () => {
    const firstCycle = firstPaidCycleStartSeconds({
      invoicePeriodStartSeconds: trialEnd - 34 * 86_400,
      lines: [
        {
          subscriptionLine: true,
          periodStartSeconds: trialEnd,
        },
      ],
    });
    expect(firstCycle).toEqual([trialEnd]);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_cycle",
        amountPaidCents: 1200,
        cycleStartSeconds: firstCycle,
        trialEndSeconds: trialEnd,
      }),
    ).toBe(true);

    const renewal = firstPaidCycleStartSeconds({
      invoicePeriodStartSeconds: trialEnd,
      lines: [
        {
          subscriptionLine: true,
          periodStartSeconds: nextCycle,
        },
        {
          subscriptionLine: false,
          periodStartSeconds: trialEnd,
        },
      ],
    });
    expect(renewal).toEqual([nextCycle]);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_cycle",
        amountPaidCents: 1200,
        cycleStartSeconds: renewal,
        trialEndSeconds: trialEnd,
      }),
    ).toBe(false);
  });

  it("uses invoice.period_start only when the event has no lines", () => {
    expect(
      firstPaidCycleStartSeconds({
        invoicePeriodStartSeconds: trialEnd,
        lines: [],
      }),
    ).toEqual([trialEnd]);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_cycle",
        amountPaidCents: 1200,
        cycleStartSeconds: [trialEnd],
        trialEndSeconds: trialEnd,
      }),
    ).toBe(true);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_cycle",
        amountPaidCents: 1200,
        cycleStartSeconds: [],
        trialEndSeconds: null,
      }),
    ).toBe(false);
  });

  it("rejects manual invoices and a zero post-trial cycle", () => {
    for (const billingReason of ["manual", "upcoming", null]) {
      expect(
        isProvableFirstPaidSaasInvoice({
          billingReason,
          amountPaidCents: 1200,
          cycleStartSeconds: [trialEnd],
          trialEndSeconds: trialEnd,
        }),
      ).toBe(false);
    }
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_cycle",
        amountPaidCents: 0,
        cycleStartSeconds: [trialEnd],
        trialEndSeconds: trialEnd,
      }),
    ).toBe(false);
  });

  it("accepts a trial-ending subscription_update and skips prorations", () => {
    const upgrade = firstPaidCycleStartSeconds({
      invoicePeriodStartSeconds: trialEnd - 34 * 86_400,
      lines: [
        {
          subscriptionLine: true,
          periodStartSeconds: trialEnd,
          proration: false,
        },
      ],
    });
    expect(upgrade).toEqual([trialEnd]);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_update",
        amountPaidCents: 2900,
        cycleStartSeconds: upgrade,
        trialEndSeconds: trialEnd,
      }),
    ).toBe(true);

    const upgradeBesideProration = firstPaidCycleStartSeconds({
      invoicePeriodStartSeconds: trialEnd - 34 * 86_400,
      lines: [
        {
          subscriptionLine: true,
          periodStartSeconds: trialEnd,
          proration: true,
        },
        {
          subscriptionLine: true,
          periodStartSeconds: trialEnd,
          proration: false,
        },
      ],
    });
    expect(upgradeBesideProration).toEqual([trialEnd]);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_update",
        amountPaidCents: 2900,
        cycleStartSeconds: upgradeBesideProration,
        trialEndSeconds: trialEnd,
      }),
    ).toBe(true);

    const pureProration = firstPaidCycleStartSeconds({
      invoicePeriodStartSeconds: trialEnd,
      lines: [
        {
          subscriptionLine: true,
          periodStartSeconds: trialEnd,
          proration: true,
        },
      ],
    });
    expect(pureProration).toEqual([]);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_update",
        amountPaidCents: 500,
        cycleStartSeconds: pureProration,
        trialEndSeconds: trialEnd,
      }),
    ).toBe(false);

    const renewalWithProration = firstPaidCycleStartSeconds({
      invoicePeriodStartSeconds: trialEnd,
      lines: [
        {
          subscriptionLine: true,
          periodStartSeconds: trialEnd,
          proration: true,
        },
        {
          subscriptionLine: true,
          periodStartSeconds: nextCycle,
          proration: false,
        },
      ],
    });
    expect(renewalWithProration).toEqual([nextCycle]);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_update",
        amountPaidCents: 500,
        cycleStartSeconds: renewalWithProration,
        trialEndSeconds: trialEnd,
      }),
    ).toBe(false);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_cycle",
        amountPaidCents: 1200,
        cycleStartSeconds: renewalWithProration,
        trialEndSeconds: trialEnd,
      }),
    ).toBe(false);

    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_update",
        amountPaidCents: 0,
        cycleStartSeconds: [trialEnd],
        trialEndSeconds: trialEnd,
      }),
    ).toBe(false);
    expect(
      isProvableFirstPaidSaasInvoice({
        billingReason: "subscription_update",
        amountPaidCents: 2900,
        cycleStartSeconds: [trialEnd],
        trialEndSeconds: null,
      }),
    ).toBe(false);
  });
});

describe("shouldStampFirstPaidAt", () => {
  const first = new Date("2026-01-10T12:00:00.000Z");
  const later = new Date("2026-06-01T00:00:00.000Z");

  it("stamps Solo and Family once", () => {
    expect(
      shouldStampFirstPaidAt({
        existingFirstPaidAt: null,
        planId: "saas_pro",
        paidAt: first,
      }),
    ).toBe(true);
    expect(
      shouldStampFirstPaidAt({
        existingFirstPaidAt: null,
        planId: "saas_family",
        paidAt: first,
      }),
    ).toBe(true);
  });

  it("never overwrites a stored paid week", () => {
    expect(
      shouldStampFirstPaidAt({
        existingFirstPaidAt: first,
        planId: "saas_pro",
        paidAt: later,
      }),
    ).toBe(false);
    expect(
      shouldStampFirstPaidAt({
        existingFirstPaidAt: first.toISOString(),
        planId: "saas_family",
        paidAt: later,
      }),
    ).toBe(false);
  });

  it("skips free, sovereign, and a missing clock", () => {
    expect(
      shouldStampFirstPaidAt({
        existingFirstPaidAt: null,
        planId: "saas_free",
        paidAt: first,
      }),
    ).toBe(false);
    expect(
      shouldStampFirstPaidAt({
        existingFirstPaidAt: null,
        planId: "sovereign_full",
        paidAt: first,
      }),
    ).toBe(false);
    expect(
      shouldStampFirstPaidAt({
        existingFirstPaidAt: null,
        planId: "saas_pro",
        paidAt: null,
      }),
    ).toBe(false);
  });
});

describe("first_paid_at migration", () => {
  it("adds a nullable column and does not backfill", () => {
    const sql = readFileSync(
      path.join(
        import.meta.dirname,
        "../../db/migrations/0147_household_billing_first_paid_at.sql",
      ),
      "utf8",
    );
    expect(sql.match(/ADD COLUMN IF NOT EXISTS "first_paid_at"/g)).toHaveLength(
      2,
    );
    expect(sql).toContain('ALTER TABLE "household_billing_archive"');
    expect(sql.toLowerCase()).not.toMatch(/\bupdate\b/);
    expect(sql).not.toContain("NOT NULL");

    const sync = readFileSync(
      path.join(import.meta.dirname, "subscription-sync.ts"),
      "utf8",
    );
    expect(sync).toContain("isNull(householdBilling.firstPaidAt)");
    expect(sync).toContain("isProvableFirstPaidSaasInvoice");

    const journal = JSON.parse(
      readFileSync(
        path.join(
          import.meta.dirname,
          "../../db/migrations/meta/_journal.json",
        ),
        "utf8",
      ),
    ) as { entries: { idx: number; when: number; tag: string }[] };
    const entry = journal.entries.find(
      (row) => row.tag === "0147_household_billing_first_paid_at",
    );
    const previous = journal.entries.find((row) => row.idx === 146);
    expect(entry?.idx).toBe(147);
    expect(entry && previous && entry.when > previous.when).toBe(true);
    // Journal stays contiguous; no hardcoded latest idx (breaks on every new migration).
    expect(Math.max(...journal.entries.map((row) => row.idx))).toBe(
      journal.entries.length - 1,
    );
  });
});

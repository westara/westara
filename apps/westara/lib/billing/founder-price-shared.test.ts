import { describe, expect, it } from "vitest";

import {
  btcpayRenewalAmountCents,
  decideStripeFounderChange,
  FOUNDER_METADATA,
  FOUNDER_PRICE_CLOSES_AT,
  founderCheckoutMetadata,
  founderIdFromCatalogPrice,
  readStripeFounderState,
  resolveBtcpayFounderRun,
  type SettledBtcpayInvoice,
} from "@/lib/billing/founder-price-shared";

const BEFORE_CUTOFF_SEC = Date.parse("2026-11-01T10:00:00Z") / 1000;
const AFTER_CUTOFF_SEC = Date.parse("2027-01-01T00:00:00+01:00") / 1000;

const STAMP = {
  [FOUNDER_METADATA.planId]: "saas_pro",
  [FOUNDER_METADATA.monthPriceId]: "price_pro_month_founder",
  [FOUNDER_METADATA.yearPriceId]: "price_pro_year_founder",
  [FOUNDER_METADATA.bookedAt]: "2026-11-01",
};

describe("founder cutoff", () => {
  it("closes at 31.12.2026 23:59:59 Berlin", () => {
    expect(FOUNDER_PRICE_CLOSES_AT).toBe(
      Date.parse("2026-12-31T23:59:59+01:00"),
    );
  });

  it("stamps a checkout inside the window and not after it", () => {
    const inside = founderCheckoutMetadata({
      planId: "saas_pro",
      monthPriceId: "price_m",
      yearPriceId: "price_y",
      now: new Date("2026-12-31T22:59:59Z"),
    });
    expect(inside).toEqual({
      founder_plan_id: "saas_pro",
      founder_price_month: "price_m",
      founder_price_year: "price_y",
      founder_booked_at: "2026-12-31",
    });
    expect(
      founderCheckoutMetadata({
        planId: "saas_pro",
        monthPriceId: "price_m",
        yearPriceId: "price_y",
        now: new Date("2026-12-31T23:00:00Z"),
      }),
    ).toEqual({});
  });
});

describe("readStripeFounderState", () => {
  it("reads a stamped founder", () => {
    expect(
      readStripeFounderState({
        metadata: STAMP,
        startDateSec: BEFORE_CUTOFF_SEC,
        currentPlanId: "saas_pro",
        currentInterval: "month",
        currentPriceId: "price_pro_month_founder",
      }),
    ).toEqual({
      founder: true,
      planId: "saas_pro",
      stamped: true,
      monthPriceId: "price_pro_month_founder",
      yearPriceId: "price_pro_year_founder",
    });
  });

  it("treats an unstamped subscription booked by the cutoff as a founder on its current price", () => {
    expect(
      readStripeFounderState({
        metadata: { deployment: "saas" },
        startDateSec: BEFORE_CUTOFF_SEC,
        currentPlanId: "saas_pro",
        currentInterval: "year",
        currentPriceId: "price_pro_year",
      }),
    ).toEqual({
      founder: true,
      planId: "saas_pro",
      stamped: false,
      monthPriceId: null,
      yearPriceId: "price_pro_year",
    });
  });

  it("is not a founder when booked after the cutoff, even with a stamp", () => {
    expect(
      readStripeFounderState({
        metadata: STAMP,
        startDateSec: AFTER_CUTOFF_SEC,
        currentPlanId: "saas_pro",
        currentInterval: "month",
        currentPriceId: "price_pro_month",
      }),
    ).toEqual({ founder: false, reason: "booked_after_cutoff" });
  });

  it("is not a founder after a plan change ended the founder price", () => {
    expect(
      readStripeFounderState({
        metadata: { [FOUNDER_METADATA.ended]: "plan_change" },
        startDateSec: BEFORE_CUTOFF_SEC,
        currentPlanId: "saas_family",
        currentInterval: "month",
        currentPriceId: "price_fam",
      }),
    ).toEqual({ founder: false, reason: "ended" });
  });

  it("is not a founder when the stamp names another plan", () => {
    expect(
      readStripeFounderState({
        metadata: STAMP,
        startDateSec: BEFORE_CUTOFF_SEC,
        currentPlanId: "saas_family",
        currentInterval: "month",
        currentPriceId: "price_fam",
      }),
    ).toEqual({ founder: false, reason: "other_plan" });
  });
});

describe("decideStripeFounderChange", () => {
  const founder = readStripeFounderState({
    metadata: STAMP,
    startDateSec: BEFORE_CUTOFF_SEC,
    currentPlanId: "saas_pro",
    currentInterval: "month",
    currentPriceId: "price_pro_month_founder",
  });

  it("founder month to year keeps the founder yearly id", () => {
    expect(
      decideStripeFounderChange({
        state: founder,
        currentPlanId: "saas_pro",
        targetPlanId: "saas_pro",
        currentInterval: "month",
        requestedInterval: "year",
        currentPriceId: "price_pro_month_founder",
      }),
    ).toMatchObject({ kind: "founder", priceId: "price_pro_year_founder" });
  });

  it("founder year to month keeps the founder monthly id", () => {
    expect(
      decideStripeFounderChange({
        state: founder,
        currentPlanId: "saas_pro",
        targetPlanId: "saas_pro",
        currentInterval: "year",
        requestedInterval: "month",
        currentPriceId: "price_pro_year_founder",
      }),
    ).toMatchObject({ kind: "founder", priceId: "price_pro_month_founder" });
  });

  it("founder same plan, same interval keeps the current item price", () => {
    expect(
      decideStripeFounderChange({
        state: founder,
        currentPlanId: "saas_pro",
        targetPlanId: "saas_pro",
        currentInterval: "month",
        requestedInterval: undefined,
        currentPriceId: "price_pro_month_founder",
      }),
    ).toMatchObject({ kind: "founder", priceId: "price_pro_month_founder" });
  });

  it("founder plan change goes to the list price and ends the founder price", () => {
    expect(
      decideStripeFounderChange({
        state: founder,
        currentPlanId: "saas_pro",
        targetPlanId: "saas_family",
        currentInterval: "month",
        requestedInterval: "year",
        currentPriceId: "price_pro_month_founder",
      }),
    ).toEqual({
      kind: "list",
      metadata: {
        founder_plan_id: "",
        founder_price_month: "",
        founder_price_year: "",
        founder_booked_at: "",
        founder_price_ended: "plan_change",
      },
    });
  });

  it("non-founder interval switch uses the list price", () => {
    expect(
      decideStripeFounderChange({
        state: { founder: false, reason: "booked_after_cutoff" },
        currentPlanId: "saas_pro",
        targetPlanId: "saas_pro",
        currentInterval: "month",
        requestedInterval: "year",
        currentPriceId: "price_pro_month",
      }),
    ).toEqual({ kind: "list", metadata: {} });
  });

  it("asks to derive when an unstamped founder switches interval", () => {
    const unstamped = readStripeFounderState({
      metadata: {},
      startDateSec: BEFORE_CUTOFF_SEC,
      currentPlanId: "saas_pro",
      currentInterval: "month",
      currentPriceId: "price_pro_month",
    });
    expect(
      decideStripeFounderChange({
        state: unstamped,
        currentPlanId: "saas_pro",
        targetPlanId: "saas_pro",
        currentInterval: "month",
        requestedInterval: "year",
        currentPriceId: "price_pro_month",
      }),
    ).toEqual({ kind: "derive", targetInterval: "year" });
  });
});

describe("founderIdFromCatalogPrice", () => {
  it("accepts a catalog price that existed by the cutoff", () => {
    expect(
      founderIdFromCatalogPrice({
        catalogPriceId: "price_y",
        catalogPriceCreatedSec: BEFORE_CUTOFF_SEC,
      }),
    ).toBe("price_y");
  });

  it("refuses a catalog price created after the cutoff, or an unknown one", () => {
    expect(
      founderIdFromCatalogPrice({
        catalogPriceId: "price_y_2027",
        catalogPriceCreatedSec: AFTER_CUTOFF_SEC,
      }),
    ).toBeNull();
    expect(
      founderIdFromCatalogPrice({
        catalogPriceId: "price_y",
        catalogPriceCreatedSec: null,
      }),
    ).toBeNull();
  });
});

describe("resolveBtcpayFounderRun", () => {
  const day = 24 * 60 * 60 * 1000;
  function inv(
    settledIso: string,
    overrides: Partial<SettledBtcpayInvoice> = {},
  ): SettledBtcpayInvoice {
    const settledAt = new Date(settledIso);
    return {
      planId: "saas_pro",
      kind: "renewal",
      amountCents: 1299,
      settledAt,
      periodEnd: new Date(settledAt.getTime() + 30 * day),
      ...overrides,
    };
  }

  it("a founder run keeps the booked amount after the list amount went up", () => {
    const run = resolveBtcpayFounderRun({
      planId: "saas_pro",
      now: new Date("2027-02-20T00:00:00Z"),
      graceDays: 3,
      invoices: [
        inv("2026-12-20T00:00:00Z", { kind: "checkout" }),
        inv("2027-01-19T00:00:00Z", { amountCents: 1299 }),
      ],
    });
    expect(run).toEqual({
      founder: true,
      bookedAmountCents: 1299,
      bookedAt: new Date("2026-12-20T00:00:00Z"),
    });
    expect(btcpayRenewalAmountCents({ listAmountCents: 1599, run })).toBe(1299);
  });

  it("a paid past-due renewal inside the grace windows is not a break", () => {
    // Period ends 19 Jan; past due 22 Jan; expiry 25 Jan. Paid 24 Jan.
    const run = resolveBtcpayFounderRun({
      planId: "saas_pro",
      now: new Date("2027-02-01T00:00:00Z"),
      graceDays: 3,
      invoices: [
        inv("2026-12-20T00:00:00Z", { kind: "checkout" }),
        inv("2027-01-24T00:00:00Z"),
      ],
    });
    expect(run.founder).toBe(true);
  });

  it("a break ends the founder run: the new booking after the cutoff pays list", () => {
    const run = resolveBtcpayFounderRun({
      planId: "saas_pro",
      now: new Date("2027-03-01T00:00:00Z"),
      graceDays: 3,
      invoices: [
        inv("2026-12-01T00:00:00Z", { kind: "checkout" }),
        // Expired 6 Jan 2027; booked again later.
        inv("2027-02-15T00:00:00Z", { kind: "checkout", amountCents: 1599 }),
      ],
    });
    expect(run).toEqual({ founder: false, reason: "booked_after_cutoff" });
    expect(btcpayRenewalAmountCents({ listAmountCents: 1599, run })).toBe(1599);
  });

  it("a plan change ends the founder run", () => {
    const run = resolveBtcpayFounderRun({
      planId: "saas_family",
      now: new Date("2026-12-20T00:00:00Z"),
      graceDays: 3,
      invoices: [
        inv("2026-11-01T00:00:00Z", { kind: "checkout" }),
        inv("2026-12-01T00:00:00Z", {
          planId: "saas_family",
          kind: "checkout",
          amountCents: 1799,
        }),
      ],
    });
    expect(run).toEqual({ founder: false, reason: "plan_change" });
    expect(btcpayRenewalAmountCents({ listAmountCents: 1999, run })).toBe(1999);
  });

  it("a lapsed household and a household without invoices pay list", () => {
    expect(
      resolveBtcpayFounderRun({
        planId: "saas_pro",
        now: new Date("2027-03-01T00:00:00Z"),
        graceDays: 3,
        invoices: [inv("2026-12-01T00:00:00Z", { kind: "checkout" })],
      }),
    ).toEqual({ founder: false, reason: "lapsed" });
    expect(
      resolveBtcpayFounderRun({
        planId: "saas_pro",
        now: new Date("2027-03-01T00:00:00Z"),
        invoices: [],
      }),
    ).toEqual({ founder: false, reason: "no_invoices" });
  });

  it("passes a later list price cut on to a founder", () => {
    expect(
      btcpayRenewalAmountCents({
        listAmountCents: 999,
        run: {
          founder: true,
          bookedAmountCents: 1299,
          bookedAt: new Date("2026-12-01T00:00:00Z"),
        },
      }),
    ).toBe(999);
  });
});

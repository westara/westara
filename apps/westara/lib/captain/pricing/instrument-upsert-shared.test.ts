import { describe, expect, it } from "vitest";

import { planUserInstrumentUpsertFields } from "@/lib/captain/pricing/instrument-upsert-shared";

const EXISTING = {
  pricingTicker: "XETR:SAP",
  name: "SAP SE",
  isin: "DE0007164600",
  wkn: "716460",
  coingeckoId: null as string | null,
};

describe("planUserInstrumentUpsertFields", () => {
  it("omits name/coingecko/isin/wkn when input leaves them undefined", () => {
    const plan = planUserInstrumentUpsertFields({
      pricingTicker: "SAP.DE",
      existing: EXISTING,
    });
    expect(plan.name).toBeUndefined();
    expect(plan.coingeckoId).toBeUndefined();
    expect(plan.isin).toBeUndefined();
    expect(plan.wkn).toBeUndefined();
  });

  it("clears quoteVerifiedAt when Price listing changes without re-verify", () => {
    const plan = planUserInstrumentUpsertFields({
      pricingTicker: "XETR:SIE",
      markQuoteVerified: false,
      existing: EXISTING,
    });
    expect(plan.quoteVerifiedAt).toBeNull();
  });

  it("does not clear quoteVerifiedAt for equivalent EU listing forms", () => {
    // Existing XETR:SAP; save SAP.DE (same Xetra feed) — keep verified.
    const plan = planUserInstrumentUpsertFields({
      pricingTicker: "SAP.DE",
      markQuoteVerified: false,
      existing: EXISTING,
    });
    expect(plan.quoteVerifiedAt).toBe("omit");
  });

  it("sets quoteVerifiedAt to now when markQuoteVerified", () => {
    const plan = planUserInstrumentUpsertFields({
      pricingTicker: "SAP.DE",
      markQuoteVerified: true,
      existing: EXISTING,
    });
    expect(plan.quoteVerifiedAt).toBe("now");
  });

  it("preserves quoteVerifiedAt when listing unchanged and not re-verified", () => {
    const plan = planUserInstrumentUpsertFields({
      pricingTicker: "XETR:SAP",
      markQuoteVerified: false,
      isin: "DE0007164600",
      wkn: "716460",
      existing: EXISTING,
    });
    expect(plan.quoteVerifiedAt).toBe("omit");
    expect(plan.isin).toBe("DE0007164600");
    expect(plan.wkn).toBe("716460");
  });

  it("allows intentional clear of ISIN/WKN via null", () => {
    const plan = planUserInstrumentUpsertFields({
      pricingTicker: "XETR:SAP",
      isin: null,
      wkn: null,
      existing: EXISTING,
    });
    expect(plan.isin).toBeNull();
    expect(plan.wkn).toBeNull();
  });

  it("allows intentional clear of coingecko via null without wiping when omitted", () => {
    const withId = {
      ...EXISTING,
      coingeckoId: "bitcoin",
    };
    const clear = planUserInstrumentUpsertFields({
      pricingTicker: "BTC",
      coingeckoId: null,
      existing: withId,
    });
    expect(clear.coingeckoId).toBeNull();

    const omit = planUserInstrumentUpsertFields({
      pricingTicker: "BTC",
      existing: withId,
    });
    expect(omit.coingeckoId).toBeUndefined();
  });

  it("on insert (no existing) quoteVerifiedAt is null unless verified", () => {
    expect(
      planUserInstrumentUpsertFields({
        pricingTicker: "AAPL",
        markQuoteVerified: false,
      }).quoteVerifiedAt,
    ).toBeNull();
    expect(
      planUserInstrumentUpsertFields({
        pricingTicker: "AAPL",
        markQuoteVerified: true,
      }).quoteVerifiedAt,
    ).toBe("now");
  });
});

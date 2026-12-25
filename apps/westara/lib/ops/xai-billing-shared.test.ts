import { describe, expect, it } from "vitest";

import {
  aggregateUsageTimeSeries,
  deriveXaiBillingHealth,
  formatBillingCycle,
  formatUsdFromCents,
  formatUsdFromDollars,
  maskXaiTeamId,
  normalizePrepaidCreditsCents,
  type OpsXaiBillingReport,
  parseUsdCentsVal,
  postpaidSpendRatio,
  prepaidRemainingFromLedger,
  toOpsXaiBillingSummary,
  XAI_BILLING_CRITICAL_BALANCE_CENTS,
  XAI_BILLING_LOW_BALANCE_CENTS,
  xaiBillingToOpsHealthStatus,
} from "@/lib/ops/xai-billing-shared";

describe("maskXaiTeamId", () => {
  it("masks long team ids", () => {
    expect(maskXaiTeamId("11111111-2222-4333-8444-555555555555")).toBe(
      "11111111…5555",
    );
  });

  it("returns null for empty", () => {
    expect(maskXaiTeamId(null)).toBeNull();
    expect(maskXaiTeamId("  ")).toBeNull();
  });
});

describe("parseUsdCentsVal", () => {
  it("parses signed cent strings", () => {
    expect(parseUsdCentsVal("-4500")).toBe(-4500);
    expect(parseUsdCentsVal("20000")).toBe(20000);
    expect(parseUsdCentsVal(100)).toBe(100);
  });

  it("returns null for invalid", () => {
    expect(parseUsdCentsVal(null)).toBeNull();
    expect(parseUsdCentsVal("abc")).toBeNull();
  });
});

describe("prepaidRemainingFromLedger", () => {
  it("treats negative ledger as remaining credits", () => {
    expect(prepaidRemainingFromLedger(-1000)).toBe(1000);
    expect(prepaidRemainingFromLedger(0)).toBe(0);
    expect(prepaidRemainingFromLedger(500)).toBe(0);
  });
});

describe("normalizePrepaidCreditsCents", () => {
  it("returns absolute remaining", () => {
    expect(normalizePrepaidCreditsCents(-4500)).toBe(4500);
    expect(normalizePrepaidCreditsCents(4500)).toBe(4500);
  });
});

describe("formatUsdFromCents", () => {
  it("formats USD", () => {
    expect(formatUsdFromCents(1234)).toBe("$12.34");
    expect(formatUsdFromCents(-500, { showSign: true })).toBe("−$5.00");
    expect(formatUsdFromCents(500, { showSign: true })).toBe("+$5.00");
  });
});

describe("formatBillingCycle", () => {
  it("formats year-month", () => {
    expect(formatBillingCycle(2025, 11)).toBe("November 2025");
    expect(formatBillingCycle(null, 11)).toBe("—");
  });
});

describe("postpaidSpendRatio", () => {
  it("computes ratio when limit is positive", () => {
    expect(postpaidSpendRatio(5000, 20000)).toBe(0.25);
    expect(postpaidSpendRatio(100, 0)).toBeNull();
    expect(postpaidSpendRatio(null, 20000)).toBeNull();
  });
});

describe("deriveXaiBillingHealth", () => {
  it("reports not_configured when env missing", () => {
    const r = deriveXaiBillingHealth({
      managementKeyConfigured: false,
      teamIdConfigured: true,
      hadFatalError: false,
      partialErrors: [],
      prepaidRemainingCents: null,
      postpaidSpendRatio: null,
    });
    expect(r.status).toBe("not_configured");
    expect(r.statusMessage).toContain("XAI_MANAGEMENT_KEY");
  });

  it("reports critical on empty prepaid", () => {
    const r = deriveXaiBillingHealth({
      managementKeyConfigured: true,
      teamIdConfigured: true,
      hadFatalError: false,
      partialErrors: [],
      prepaidRemainingCents: 0,
      postpaidSpendRatio: null,
    });
    expect(r.status).toBe("critical");
  });

  it("reports low_balance under threshold", () => {
    const r = deriveXaiBillingHealth({
      managementKeyConfigured: true,
      teamIdConfigured: true,
      hadFatalError: false,
      partialErrors: [],
      prepaidRemainingCents: XAI_BILLING_LOW_BALANCE_CENTS - 1,
      postpaidSpendRatio: null,
    });
    expect(r.status).toBe("low_balance");
  });

  it("reports healthy with comfortable balance", () => {
    const r = deriveXaiBillingHealth({
      managementKeyConfigured: true,
      teamIdConfigured: true,
      hadFatalError: false,
      partialErrors: [],
      prepaidRemainingCents: XAI_BILLING_CRITICAL_BALANCE_CENTS + 10_000,
      postpaidSpendRatio: 0.1,
    });
    expect(r.status).toBe("healthy");
  });

  it("reports error on fatal failure", () => {
    const r = deriveXaiBillingHealth({
      managementKeyConfigured: true,
      teamIdConfigured: true,
      hadFatalError: true,
      partialErrors: [],
      prepaidRemainingCents: null,
      postpaidSpendRatio: null,
    });
    expect(r.status).toBe("error");
  });
});

describe("aggregateUsageTimeSeries", () => {
  it("sums daily spend across models and ranks byModel", () => {
    const analytics = aggregateUsageTimeSeries({
      timeSeries: [
        {
          groupLabels: ["Chat grok-4"],
          dataPoints: [
            { timestamp: "2025-10-01T00:00:00Z", values: [0.5] },
            { timestamp: "2025-10-02T00:00:00Z", values: [0.25] },
          ],
        },
        {
          groupLabels: ["Chat grok-fast"],
          dataPoints: [
            { timestamp: "2025-10-01T00:00:00Z", values: [0.1] },
            { timestamp: "2025-10-02T00:00:00Z", values: [0] },
          ],
        },
      ],
    });

    expect(analytics.totalUsd).toBeCloseTo(0.85, 5);
    expect(analytics.daily).toEqual([
      { day: "2025-10-01", usd: 0.6 },
      { day: "2025-10-02", usd: 0.25 },
    ]);
    expect(analytics.byModel[0]?.label).toBe("Chat grok-4");
    expect(analytics.byModel[0]?.usd).toBeCloseTo(0.75, 5);
  });
});

describe("formatUsdFromDollars", () => {
  it("uses extra precision for sub-dollar amounts", () => {
    expect(formatUsdFromDollars(0.0034)).toMatch(/\$0\.0034/);
  });
});

describe("toOpsXaiBillingSummary / health map", () => {
  const base: OpsXaiBillingReport = {
    generatedAt: "2025-01-01T00:00:00.000Z",
    config: {
      managementKeyConfigured: true,
      teamIdConfigured: true,
      teamIdMasked: "abcd1234…z9",
    },
    status: "healthy",
    statusMessage: "ok",
    prepaidRemainingCents: 1200,
    prepaid: null,
    spendingLimits: {
      softLimitCents: 20000,
      hardLimitCents: null,
      effectiveLimitCents: 20000,
    },
    cyclePreview: {
      year: 2025,
      month: 1,
      amountBeforeVatCents: 100,
      amountAfterVatCents: 110,
      prepaidCreditsRemainingCents: 1200,
      prepaidCreditsUsedCents: 0,
      autoCreditsIssuedCents: 0,
      defaultCreditsIssuedCents: 0,
      effectiveSpendingLimitCents: 20000,
      postpaidSpendRatio: 0.0055,
    },
    invoices: [],
    usage: {
      windowDays: 7,
      totalUsd: 1.23,
      daily: [],
      byModel: [],
    },
    consoleLinks: [],
    errors: [],
  };

  it("builds a compact summary", () => {
    const s = toOpsXaiBillingSummary(base);
    expect(s.prepaidRemainingCents).toBe(1200);
    expect(s.spend7dUsd).toBe(1.23);
    expect(s.managementConfigured).toBe(true);
  });

  it("maps billing health to ops badges", () => {
    expect(xaiBillingToOpsHealthStatus("healthy")).toBe("ok");
    expect(xaiBillingToOpsHealthStatus("critical")).toBe("error");
    expect(xaiBillingToOpsHealthStatus("not_configured")).toBe("warn");
  });
});

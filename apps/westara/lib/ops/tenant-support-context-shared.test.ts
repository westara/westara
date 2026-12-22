import { describe, expect, it } from "vitest";

import {
  buildOpenBankingSupportSignal,
  estimateOnboardingStep,
  formatOpsTenantConnectLoginsBlock,
  formatOpsTenantOpenBankingDetail,
  labelOpsTenantOpenBankingStatus,
  type OpsTenantOpenBankingSummary,
  opsTenantOpenBankingNeedsAttention,
} from "@/lib/ops/tenant-support-context-shared";

const base: OpsTenantOpenBankingSummary = {
  connectionCount: 2,
  linkedCount: 1,
  expiredCount: 1,
  errorCount: 0,
  pendingCount: 0,
  revokedCount: 0,
  reauthSoonCount: 0,
  lastSyncedAt: "2026-07-15T06:00:00.000Z",
  incompleteCount: 0,
  addScopeMissCount: 0,
  staleBookingCount: 0,
  loginCount: 2,
  kindCounts: [
    { kind: "cash", label: "Cash", count: 1 },
    { kind: "depot", label: "Depot", count: 1 },
  ],
  logins: [
    { brand: "Revolut Bank", kinds: ["Cash"], status: "linked" },
    { brand: "VR Bank", kinds: ["Depot"], status: "expired" },
  ],
  primaryReason: "expired",
  errorBucket: null,
  playbook: null,
};

describe("buildOpenBankingSupportSignal", () => {
  it("returns null when no connections", () => {
    expect(
      buildOpenBankingSupportSignal({ ...base, connectionCount: 0 }),
    ).toBeNull();
  });

  it("builds activity signal when healthy", () => {
    const signal = buildOpenBankingSupportSignal({
      ...base,
      expiredCount: 0,
      linkedCount: 2,
    });
    expect(signal?.kind).toBe("activity");
    expect(signal?.message).toContain("2 AIS connections");
    expect(signal?.message).toContain("2 linked");
  });

  it("elevates to error_hint when expired or error", () => {
    const signal = buildOpenBankingSupportSignal(base);
    expect(signal?.kind).toBe("error_hint");
    expect(signal?.message).toMatch(/consent expired/i);
    expect(signal?.at).toBe(base.lastSyncedAt);
  });

  it("elevates when reauth is soon", () => {
    const signal = buildOpenBankingSupportSignal({
      ...base,
      expiredCount: 0,
      linkedCount: 2,
      reauthSoonCount: 1,
    });
    expect(signal?.kind).toBe("error_hint");
    expect(signal?.message).toMatch(/expires within 14 days/i);
  });
});

describe("formatOpsTenantOpenBankingDetail", () => {
  it("explains empty and counts reauth soon", () => {
    expect(
      formatOpsTenantOpenBankingDetail({ ...base, connectionCount: 0 }),
    ).toMatch(/file import/i);
    expect(formatOpsTenantOpenBankingDetail(base)).toBe(
      "2 logins · Cash 1 · Depot 1 · 1 linked · 1 expired · 0 error · 0 pending",
    );
    expect(
      formatOpsTenantOpenBankingDetail({ ...base, reauthSoonCount: 1 }),
    ).toContain("1 reauth soon");
    expect(opsTenantOpenBankingNeedsAttention(base)).toBe(true);
    expect(
      opsTenantOpenBankingNeedsAttention({
        ...base,
        expiredCount: 0,
        primaryReason: null,
        reauthSoonCount: 0,
      }),
    ).toBe(false);
    expect(
      opsTenantOpenBankingNeedsAttention({
        ...base,
        expiredCount: 0,
        primaryReason: "add_scope_miss",
        addScopeMissCount: 1,
        reauthSoonCount: 0,
      }),
    ).toBe(true);
    expect(
      formatOpsTenantOpenBankingDetail({
        ...base,
        expiredCount: 0,
        addScopeMissCount: 1,
        errorBucket: "add_scope",
      }),
    ).toMatch(/1 extra type form/);
    expect(formatOpsTenantConnectLoginsBlock(base)).toEqual([
      "Revolut Bank · Cash · linked",
      "VR Bank · Depot · expired",
    ]);
    expect(labelOpsTenantOpenBankingStatus(base).label).toBe("Expired");
    expect(
      labelOpsTenantOpenBankingStatus({
        ...base,
        expiredCount: 0,
        errorCount: 1,
        primaryReason: "error",
      }).label,
    ).toBe("Error");
    expect(
      labelOpsTenantOpenBankingStatus({
        ...base,
        expiredCount: 0,
        incompleteCount: 1,
        primaryReason: "consent_incomplete",
      }).label,
    ).toBe("Incomplete form");
    expect(
      labelOpsTenantOpenBankingStatus({
        ...base,
        expiredCount: 0,
        primaryReason: null,
        staleBookingCount: 10,
      }).label,
    ).toBe("Stale bookings");
  });
});

describe("estimateOnboardingStep", () => {
  it("returns complete when done", () => {
    expect(
      estimateOnboardingStep({
        completed: true,
        displayName: "A",
        captainFocus: "unified",
        onboardingIntent: null,
      }),
    ).toBe("complete");
  });
});

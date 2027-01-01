import { describe, expect, it } from "vitest";

import {
  type ActivationTenantFlags,
  activationStepRate,
  buildActivationStatsSnapshot,
  clampActivationStatsCohortDays,
  isActivationFullyDone,
} from "@/lib/ops/activation-stats-shared";

function flags(
  partial: Partial<ActivationTenantFlags> &
    Pick<ActivationTenantFlags, "planId">,
): ActivationTenantFlags {
  return {
    hasAccounts: false,
    hasBank: false,
    hasBroker: false,
    hasInvite: false,
    hasBtcWatch: false,
    onboardingCompleted: false,
    ...partial,
  };
}

describe("activation-stats-shared", () => {
  it("clamps cohort days", () => {
    expect(clampActivationStatsCohortDays(30)).toBe(30);
    expect(clampActivationStatsCohortDays(1)).toBe(7);
    expect(clampActivationStatsCohortDays(9999)).toBe(365);
    expect(clampActivationStatsCohortDays("x")).toBe(30);
  });

  it("rates and full-done helper", () => {
    expect(activationStepRate(3, 10)).toBe(0.3);
    expect(activationStepRate(0, 0)).toBe(0);
    expect(
      isActivationFullyDone(
        flags({
          planId: "saas_family",
          focus: "unified",
          hasAccounts: true,
          hasBank: true,
          hasBudget: true,
          hasBroker: true,
          hasInvite: true,
          hasBtcWatch: true,
        }),
      ),
    ).toBe(true);
    expect(
      isActivationFullyDone(
        flags({
          planId: "saas_free",
          hasAccounts: true,
          hasBank: true,
          hasBroker: true,
          hasInvite: false,
          hasBtcWatch: true,
        }),
      ),
    ).toBe(false);
    // Portfolio focus requires accounts + broker only (never blocked by bank bookings).
    expect(
      isActivationFullyDone(
        flags({
          planId: "saas_pro",
          focus: "portfolio",
          hasAccounts: true,
          hasBroker: true,
          hasBank: false,
        }),
      ),
    ).toBe(true);
  });

  it("aggregates funnel without PII", () => {
    const snap = buildActivationStatsSnapshot({
      cohortDays: 30,
      asOf: new Date("2026-08-06T12:00:00.000Z"),
      rows: [
        flags({
          planId: "saas_free",
          onboardingCompleted: true,
          hasAccounts: true,
          hasBank: true,
        }),
        flags({
          planId: "saas_free",
          onboardingCompleted: true,
          hasBank: true,
        }),
        flags({
          planId: "saas_family",
          focus: "unified",
          onboardingCompleted: true,
          hasAccounts: true,
          hasBank: true,
          hasBudget: true,
          hasBroker: true,
          hasInvite: true,
          hasBtcWatch: true,
          ctaSteps: ["fetch-activity"],
        }),
      ],
    });

    expect(snap.cohortTotal).toBe(3);
    expect(snap.onboardingCompleted).toBe(3);
    expect(snap.fullyActivated).toBe(1);
    expect(
      snap.steps.find((s) => s.stepId === "fetch-activity")?.completed,
    ).toBe(3);
    expect(snap.ctaClicks).toEqual([{ stepId: "fetch-activity", tenants: 1 }]);
    expect(
      snap.steps.find((s) => s.stepId === "setup-accounts")?.completed,
    ).toBe(2);
    expect(snap.freeMissingInvite).toBe(2);
    expect(snap.byPlan.map((p) => p.planId).sort()).toEqual([
      "saas_family",
      "saas_free",
    ]);
    // No emails or amounts in snapshot shape
    expect(JSON.stringify(snap)).not.toMatch(/@/);
    expect(JSON.stringify(snap)).not.toMatch(/amount|balance|eur/i);
  });
});

import { describe, expect, it } from "vitest";

import {
  FEATURE_KEYS,
  hasFeatureAccess,
  SOVEREIGN_EXCLUDED_FEATURE_KEYS,
} from "./catalog-shared";
import { mergeEntitlements } from "./merge-shared";
import {
  defaultPlanForDeploymentMode,
  getPlanDefinition,
} from "./plans-shared";

describe("defaultPlanForDeploymentMode", () => {
  it("maps saas → free and sovereign → full", () => {
    expect(defaultPlanForDeploymentMode("saas")).toBe("saas_free");
    expect(defaultPlanForDeploymentMode("sovereign")).toBe("sovereign_full");
  });
});

describe("getPlanDefinition", () => {
  it("returns catalog entries for known plans", () => {
    const free = getPlanDefinition("saas_free");
    expect(free.id).toBe("saas_free");
    expect(free.billingMode).toBe("subscription");
  });
});

describe("mergeEntitlements", () => {
  it("starts from the plan catalog snapshot", () => {
    const snap = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
    });
    expect(snap.planId).toBe("saas_free");
    expect(snap.source).toBe("plan");
    expect(snap.billingMode).toBe("subscription");
    expect(typeof snap.features.ai_chat).toBe("boolean");
  });

  it("applies boolean feature overrides", () => {
    const snap = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      overrides: { ai_chat: true },
    });
    expect(snap.features.ai_chat).toBe(true);
  });

  it("grants self-host catalog features in sovereign mode except sovereign-excluded keys", () => {
    const excluded = new Set<string>(SOVEREIGN_EXCLUDED_FEATURE_KEYS);
    const snap = mergeEntitlements({
      mode: "sovereign",
      planId: "sovereign_full",
    });
    for (const key of FEATURE_KEYS) {
      expect(snap.features[key], key).toBe(!excluded.has(key));
    }
  });

  it("gates illiquid_assets to paid plans (Solo, Family, trial) and hides it on Free and self-host", () => {
    const freeSnap = mergeEntitlements({ mode: "saas", planId: "saas_free" });
    expect(hasFeatureAccess(freeSnap, "illiquid_assets")).toBe(false);

    const soloSnap = mergeEntitlements({ mode: "saas", planId: "saas_pro" });
    expect(hasFeatureAccess(soloSnap, "illiquid_assets")).toBe(true);

    const familySnap = mergeEntitlements({
      mode: "saas",
      planId: "saas_family",
    });
    expect(hasFeatureAccess(familySnap, "illiquid_assets")).toBe(true);

    const trialSnap = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      billingMode: "trial",
    });
    expect(hasFeatureAccess(trialSnap, "illiquid_assets")).toBe(true);

    for (const planId of ["sovereign_full", "sovereign_supporter"] as const) {
      const sovSnap = mergeEntitlements({
        mode: "sovereign",
        planId,
        overrides: { illiquid_assets: true },
      });
      expect(hasFeatureAccess(sovSnap, "illiquid_assets"), planId).toBe(false);
    }
  });

  it("maps product trial onto Solo including bank connect", () => {
    const snap = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      billingMode: "trial",
      overrides: { bank_open_banking: false },
    });
    expect(snap.planId).toBe("saas_pro");
    expect(snap.billingMode).toBe("trial");
    expect(snap.features.bank_open_banking).toBe(true);
    expect(snap.features.ai_chat).toBe(true);
    expect(snap.features.two_factor).toBe(true);
    expect(snap.quotas.max_ai_messages_month).toBe(200);
  });
});

describe("captain 2FA entitlement (open on every plan since 2026-10-01)", () => {
  it("grants two_factor on Free, Solo, Family, comped and the signup trial", () => {
    const cases = [
      { planId: "saas_free" as const, billingMode: undefined },
      { planId: "saas_free" as const, billingMode: "none" as const },
      { planId: "saas_pro" as const, billingMode: undefined },
      { planId: "saas_pro" as const, billingMode: "comped" as const },
      { planId: "saas_pro" as const, billingMode: "trial" as const },
      { planId: "saas_family" as const, billingMode: undefined },
    ];
    for (const c of cases) {
      const snap = mergeEntitlements({ mode: "saas", ...c });
      expect(snap.features.two_factor, `${c.planId}/${c.billingMode}`).toBe(
        true,
      );
    }
  });

  it("honours a two_factor=false household override on every plan, trial included", () => {
    const cases = [
      { planId: "saas_free" as const, billingMode: undefined },
      { planId: "saas_pro" as const, billingMode: undefined },
      { planId: "saas_pro" as const, billingMode: "trial" as const },
      { planId: "saas_free" as const, billingMode: "trial" as const },
      { planId: "saas_family" as const, billingMode: undefined },
    ];
    for (const c of cases) {
      const snap = mergeEntitlements({
        mode: "saas",
        ...c,
        overrides: { two_factor: false },
      });
      const label = `${c.planId}/${c.billingMode}`;
      expect(snap.features.two_factor, label).toBe(false);
      expect(hasFeatureAccess(snap, "two_factor"), label).toBe(false);
    }
  });

  it("still lets the trial beat overrides on paywalled Solo features", () => {
    const snap = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      billingMode: "trial",
      overrides: { ai_chat: false, two_factor: false },
    });
    expect(hasFeatureAccess(snap, "ai_chat")).toBe(true);
    expect(hasFeatureAccess(snap, "two_factor")).toBe(false);
  });

  it("keeps 2FA enrollable after a Family → Solo/Free downgrade", () => {
    for (const planId of ["saas_pro", "saas_free"] as const) {
      const snap = mergeEntitlements({ mode: "saas", planId });
      expect(snap.features.two_factor, planId).toBe(true);
    }
  });
});

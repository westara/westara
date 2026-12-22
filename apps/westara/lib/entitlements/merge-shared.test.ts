import { describe, expect, it } from "vitest";

import {
  buildDefaultEntitlements,
  mergeEntitlements,
} from "@/lib/entitlements/merge-shared";

describe("mergeEntitlements", () => {
  it("enables all features in sovereign mode even on free-shaped plan", () => {
    const snapshot = mergeEntitlements({
      mode: "sovereign",
      planId: "saas_free",
    });

    expect(snapshot.features.ai_insights).toBe(true);
    expect(snapshot.features.ai_chat).toBe(true);
    expect(snapshot.quotas.max_symbols).toBe(25);
  });

  it("applies saas free limits without unlocking paid features", () => {
    const snapshot = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
    });

    expect(snapshot.features.ai_insights).toBe(false);
    expect(snapshot.features.bank_open_banking).toBe(false);
    expect(snapshot.quotas.max_symbols).toBe(25);
  });

  it("unlocks open banking on Solo", () => {
    const snapshot = mergeEntitlements({
      mode: "saas",
      planId: "saas_pro",
    });
    expect(snapshot.features.bank_open_banking).toBe(true);
  });

  it("unlocks open banking on Solo signup trial", () => {
    const snapshot = mergeEntitlements({
      mode: "saas",
      planId: "saas_pro",
      billingMode: "trial",
    });
    expect(snapshot.planId).toBe("saas_pro");
    expect(snapshot.billingMode).toBe("trial");
    expect(snapshot.features.bank_open_banking).toBe(true);
    expect(snapshot.features.ai_chat).toBe(true);
  });

  it("treats a drifted Free row as Solo while the signup trial is live", () => {
    const snapshot = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      billingMode: "trial",
      overrides: { bank_open_banking: false },
    });
    expect(snapshot.planId).toBe("saas_pro");
    expect(snapshot.features.bank_open_banking).toBe(true);
    expect(snapshot.features.ai_chat).toBe(true);
    expect(snapshot.features.two_factor).toBe(true);
    expect(snapshot.quotas.max_ai_messages_month).toBe(200);
  });

  it("locks bank connect on Free after trial", () => {
    const snapshot = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      billingMode: "none",
    });
    expect(snapshot.features.bank_open_banking).toBe(false);
  });

  it("merges overrides on top of plan defaults", () => {
    const snapshot = mergeEntitlements({
      mode: "saas",
      planId: "saas_free",
      overrides: { max_symbols: 40, ai_chat: true },
    });

    expect(snapshot.quotas.max_symbols).toBe(40);
    expect(snapshot.features.ai_chat).toBe(true);
    expect(snapshot.source).toBe("merged");
  });
});

describe("buildDefaultEntitlements", () => {
  it("returns sovereign full plan by default", () => {
    const snapshot = buildDefaultEntitlements("sovereign");
    expect(snapshot.planId).toBe("sovereign_full");
  });
});

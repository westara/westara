import { describe, expect, it } from "vitest";

import { emptyAuthFunnelPulseSlice } from "@/lib/analytics/auth-funnel-outcomes-shared";
import {
  buildEarlyAccessAttentionItems,
  daysUntilCompedExpiry,
  emptyEarlyAccessPulse,
  isCompedExpiringSoon,
} from "@/lib/ops/ops-early-access-pulse-shared";
import { buildOpsAuthReadiness } from "@/lib/ops/platform-health-shared";
import { buildOpsSupportChecklist } from "@/lib/ops/tenant-support-context-shared";

describe("daysUntilCompedExpiry", () => {
  it("returns null without expiry", () => {
    expect(daysUntilCompedExpiry(null)).toBeNull();
  });

  it("counts days from now", () => {
    const now = new Date("2026-07-27T12:00:00.000Z");
    expect(daysUntilCompedExpiry("2026-08-01T00:00:00.000Z", now)).toBe(5);
    expect(isCompedExpiringSoon("2026-08-01T00:00:00.000Z", 14, now)).toBe(
      true,
    );
    expect(isCompedExpiringSoon("2026-09-01T00:00:00.000Z", 14, now)).toBe(
      false,
    );
  });
});

describe("buildEarlyAccessAttentionItems", () => {
  it("surfaces unverified, expiring comped, and household onboarding", () => {
    const items = buildEarlyAccessAttentionItems({
      ...emptyEarlyAccessPulse(),
      signupsLast7d: 3,
      emailUnverifiedStuck: 2,
      onboardingIncomplete: 4,
      feedbackNew: 1,
      compedActive: 5,
      compedExpiringWithin14d: 2,
    });
    expect(items.some((i) => i.id === "ea-unverified")).toBe(true);
    expect(items.some((i) => i.id === "ea-comped-expiring")).toBe(true);
    const onboarding = items.find((i) => i.id === "ea-onboarding");
    expect(onboarding?.detail).toMatch(
      /4 households with owner still in onboarding/,
    );
    expect(onboarding?.detail).toMatch(/3 signups in 7d/);
  });

  it("flags elevated login failures and low verify rate", () => {
    const items = buildEarlyAccessAttentionItems({
      ...emptyEarlyAccessPulse(),
      authFunnel: {
        ...emptyAuthFunnelPulseSlice(),
        loginSuccess7d: 10,
        loginFailed7d: 15,
        loginErrorRate7d: 15 / 25,
        signupCompleted7d: 10,
        emailVerified7d: 2,
        signupToVerifiedRate7d: 0.2,
      },
    });
    const login = items.find((i) => i.id === "ea-login-errors");
    expect(login?.href).toBe("/ops/auth#passwords");
    expect(login?.cta).toBe("What to do");
    expect(login?.detail).toMatch(/Wrong password only/);
    expect(login?.detail).toMatch(/Auth switches will not clear it/);
    expect(items.some((i) => i.id === "ea-verify-drop")).toBe(true);
  });

  it("treats 11 failed and 7 ok as wrong passwords, not a gate outage", () => {
    const items = buildEarlyAccessAttentionItems({
      ...emptyEarlyAccessPulse(),
      authFunnel: {
        ...emptyAuthFunnelPulseSlice(),
        loginSuccess7d: 7,
        loginFailed7d: 11,
        loginErrorRate7d: 11 / 18,
      },
    });
    const login = items.find((i) => i.id === "ea-login-errors");
    expect(login?.severity).toBe("warn");
    expect(login?.detail).toBe(
      "61\u00a0% of password attempts failed · 11 failed / 7 ok (7d). Wrong password only. Auth switches will not clear it.",
    );
  });

  it("stays quiet when the password sample is too small", () => {
    const items = buildEarlyAccessAttentionItems({
      ...emptyEarlyAccessPulse(),
      authFunnel: {
        ...emptyAuthFunnelPulseSlice(),
        loginSuccess7d: 1,
        loginFailed7d: 2,
        loginErrorRate7d: 2 / 3,
      },
    });
    expect(items.some((i) => i.id === "ea-login-errors")).toBe(false);
  });
});

describe("buildOpsAuthReadiness", () => {
  it("warns when registration open without Turnstile", () => {
    const r = buildOpsAuthReadiness({
      turnstileConfigured: false,
      turnstileEnforced: false,
      registrationOpen: true,
    });
    expect(r.status).toBe("warn");
  });

  it("ok when Turnstile on", () => {
    expect(
      buildOpsAuthReadiness({
        turnstileConfigured: true,
        turnstileEnforced: true,
        registrationOpen: true,
      }).status,
    ).toBe("ok");
  });

  it("appends social posture without changing health", () => {
    const off = buildOpsAuthReadiness({
      turnstileConfigured: true,
      turnstileEnforced: true,
      registrationOpen: false,
    });
    expect(off.status).toBe("ok");
    expect(off.socialEnabled).toBe(false);
    expect(off.detail).toMatch(/social off/);

    const on = buildOpsAuthReadiness({
      turnstileConfigured: true,
      turnstileEnforced: true,
      registrationOpen: false,
      googleEnabled: true,
      appleEnabled: false,
      socialConfigured: true,
      socialSaas: true,
      googleSecretsPresent: true,
    });
    expect(on.status).toBe("ok");
    expect(on.socialEnabled).toBe(true);
    expect(on.googleEnabled).toBe(true);
    expect(on.appleEnabled).toBe(false);
    expect(on.detail).toMatch(/google on/);

    const both = buildOpsAuthReadiness({
      turnstileConfigured: true,
      turnstileEnforced: true,
      registrationOpen: false,
      googleEnabled: true,
      appleEnabled: true,
      googleSecretsPresent: true,
      appleSecretsPresent: true,
    });
    expect(both.detail).toMatch(/google\+apple on/);
  });

  it("names passkeys only while they are off, without raising an alarm", () => {
    const base = {
      turnstileConfigured: true,
      turnstileEnforced: true,
      registrationOpen: false,
    };
    expect(buildOpsAuthReadiness(base)).toMatchObject({
      passkeysEnabled: true,
      detail: expect.not.stringContaining("passkeys"),
    });
    expect(
      buildOpsAuthReadiness({ ...base, passkeysEnabled: false }),
    ).toMatchObject({
      status: "ok",
      passkeysEnabled: false,
      detail: expect.stringContaining("passkeys off"),
    });
  });

  it("errors when Google is on without secrets", () => {
    const r = buildOpsAuthReadiness({
      turnstileConfigured: true,
      turnstileEnforced: true,
      registrationOpen: false,
      googleEnabled: true,
      googleSecretsPresent: false,
      socialSaas: true,
    });
    expect(r.status).toBe("error");
    expect(r.detail).toMatch(/secrets unset/);
  });

  it("warns when keys are present but Turnstile is killed", () => {
    const r = buildOpsAuthReadiness({
      turnstileConfigured: true,
      turnstileEnforced: false,
      registrationOpen: false,
    });
    expect(r.status).toBe("warn");
    expect(r.detail).toMatch(/killed/i);
  });

  it("labels env hard-off separately from an Ops kill", () => {
    const r = buildOpsAuthReadiness({
      turnstileConfigured: true,
      turnstileEnforced: false,
      turnstileEnvHardOff: true,
      registrationOpen: false,
    });
    expect(r.detail).toMatch(/env-off/i);
  });
});

describe("buildOpsSupportChecklist", () => {
  it("flags unverified email", () => {
    const list = buildOpsSupportChecklist({
      emailVerified: false,
      onboardingComplete: true,
      onboardingStep: "complete",
      planId: "saas_pro",
      billingMode: "comped",
      grokPath: null,
      openBanking: null,
      openFeedbackCount: 0,
      lastSeenAt: null,
    });
    const email = list.find((i) => i.id === "email");
    expect(email?.status).toBe("warn");
  });
});

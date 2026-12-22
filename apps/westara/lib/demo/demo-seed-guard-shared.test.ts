import { describe, expect, it } from "vitest";

import {
  assertDemoOnlyTargets,
  assertDemoStripeAllowed,
  assertStripeTestSecret,
  DEMO_E2E_HOST_MARKER,
  DEMO_FORBIDDEN_TABLES,
  DEMO_PROD_HOST_MARKER,
  DEMO_WRITER_TABLES,
  evaluateDemoSeedHost,
} from "./demo-seed-guard-shared";

const PROD =
  "postgres://captain_app:secret@ep-misty-silence-asv3urzz.c-4.eu-central-1.aws.neon.tech/neondb";
const PROD_POOL =
  "postgres://captain_app:secret@ep-misty-silence-asv3urzz-pooler.c-4.eu-central-1.aws.neon.tech/neondb";
const E2E = `postgres://neondb_owner:secret@${DEMO_E2E_HOST_MARKER}.c-4.eu-central-1.aws.neon.tech/neondb`;
const E2E_POOL = `postgres://neondb_owner:secret@${DEMO_E2E_HOST_MARKER}-pooler.c-4.eu-central-1.aws.neon.tech/neondb`;

describe("evaluateDemoSeedHost", () => {
  it("allows localhost and the e2e compute only", () => {
    expect(
      evaluateDemoSeedHost("postgres://u:p@localhost:5432/westara").ok,
    ).toBe(true);
    expect(
      evaluateDemoSeedHost("postgres://u:p@127.0.0.1:5432/westara").ok,
    ).toBe(true);
    expect(evaluateDemoSeedHost("postgres://u:p@[::1]:5432/westara").ok).toBe(
      true,
    );
    expect(evaluateDemoSeedHost(E2E)).toEqual({ ok: true, mode: "e2e" });
    expect(evaluateDemoSeedHost(E2E_POOL)).toEqual({ ok: true, mode: "e2e" });
  });

  it("refuses production, substring hosts, and non-URI targets", () => {
    expect(evaluateDemoSeedHost(PROD).ok).toBe(false);
    expect(evaluateDemoSeedHost(PROD_POOL).ok).toBe(false);
    expect(
      evaluateDemoSeedHost(
        `${PROD}?also=${DEMO_E2E_HOST_MARKER}&marker=${DEMO_PROD_HOST_MARKER}`,
      ).ok,
    ).toBe(false);
    expect(
      evaluateDemoSeedHost("postgres://u:p@postgres:5432/westara").ok,
    ).toBe(false);
    expect(
      evaluateDemoSeedHost("postgres://u:p@ep-other-host.neon.tech/neondb").ok,
    ).toBe(false);
    expect(evaluateDemoSeedHost("").ok).toBe(false);
    expect(
      evaluateDemoSeedHost(
        `postgres://u:p@${DEMO_E2E_HOST_MARKER}.attacker.example/neondb`,
      ).ok,
    ).toBe(false);
  });

  it("accepts only sk_test_ Stripe secrets", () => {
    expect(() => assertStripeTestSecret("sk_test_123")).not.toThrow();
    expect(() => assertStripeTestSecret("sk_live_123")).toThrow(/live secret/);
    expect(() => assertStripeTestSecret("rk_test_123")).toThrow(/sk_test_/);
    expect(() => assertStripeTestSecret("")).toThrow(/sk_test_/);
  });

  it("allows a demo-only target set and rejects mixed or real targets", () => {
    const demo = {
      isDemo: true,
      ownerEmail: "demo-empty@example.com",
      memberEmails: ["demo-family@example.com"],
    };
    expect(() =>
      assertDemoOnlyTargets({
        plannedEmails: ["demo-empty@example.com"],
        people: [{ email: "demo-empty@example.com" }],
        households: [demo],
      }),
    ).not.toThrow();
    expect(() =>
      assertDemoOnlyTargets({
        plannedEmails: ["person@example.net"],
        people: [],
        households: [],
      }),
    ).toThrow(/not a demo tenant/);
    expect(() =>
      assertDemoOnlyTargets({
        plannedEmails: ["demo-empty@example.com"],
        people: [{ email: "person@example.net" }],
        households: [],
      }),
    ).toThrow(/not a demo tenant/);
    expect(() =>
      assertDemoOnlyTargets({
        plannedEmails: ["demo-empty@example.com"],
        people: [{ email: "demo-empty@example.com" }],
        households: [{ ...demo, isDemo: false }],
      }),
    ).toThrow(/not marked demo/);
    expect(() =>
      assertDemoOnlyTargets({
        plannedEmails: ["demo-empty@example.com"],
        people: [{ email: "demo-empty@example.com" }],
        households: [{ ...demo, memberEmails: ["person@example.net"] }],
      }),
    ).toThrow(/shared with a real user/);
  });

  it("keeps demo tenants out of Stripe on production", () => {
    expect(() =>
      assertDemoStripeAllowed({
        mode: "production",
        stripeTest: true,
        secret: "sk_test_123",
      }),
    ).toThrow(/out of Stripe/);
    expect(() =>
      assertDemoStripeAllowed({
        mode: "e2e",
        stripeTest: true,
        secret: "sk_live_123",
      }),
    ).toThrow(/live secret/);
    expect(() =>
      assertDemoStripeAllowed({
        mode: "local",
        stripeTest: true,
        secret: "sk_test_123",
      }),
    ).not.toThrow();
  });

  it("keeps shared market tables out of the writer allowlist", () => {
    for (const table of DEMO_FORBIDDEN_TABLES) {
      expect(DEMO_WRITER_TABLES).not.toContain(table);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  buildPosthogCapturePayload,
  isPostthogUsHost,
  POSTHOG_DEFAULT_HOST,
  posthogDistinctId,
  posthogDistinctIdSalt,
  resolvePosthogApiHost,
  resolvePosthogHost,
  sanitizePosthogProperties,
} from "@/lib/analytics/posthog-shared";

const USER = "8f0b2d0e-1111-4c4c-9999-123456789abc";

describe("resolvePosthogHost", () => {
  it("defaults to the EU host", () => {
    expect(resolvePosthogHost({})).toBe(POSTHOG_DEFAULT_HOST);
    expect(POSTHOG_DEFAULT_HOST).toBe("https://eu.i.posthog.com");
  });
  it("falls back to EU on empty/whitespace", () => {
    expect(resolvePosthogHost({ POSTHOG_HOST: "  " })).toBe(
      "https://eu.i.posthog.com",
    );
  });
  it("honours POSTHOG_HOST and strips trailing slash", () => {
    expect(resolvePosthogHost({ POSTHOG_HOST: "https://x.example/" })).toBe(
      "https://x.example",
    );
  });
  it("API host defaults to EU", () => {
    expect(resolvePosthogApiHost({})).toBe("https://eu.posthog.com");
  });
});

describe("posthogDistinctId", () => {
  it("is stable, pseudonymous and never the raw id", () => {
    const a = posthogDistinctId("user", USER, {});
    expect(a).toBe(posthogDistinctId("user", USER, {}));
    expect(a).not.toContain(USER);
    expect(a).toMatch(/^u_[0-9a-f]{32}$/);
    expect(posthogDistinctId("household", USER, {})).toMatch(/^h_/);
  });
  it("changes with a salt", () => {
    expect(
      posthogDistinctId("user", USER, { POSTHOG_DISTINCT_ID_SALT: "s" }),
    ).not.toBe(posthogDistinctId("user", USER, {}));
  });
});

describe("sanitizePosthogProperties", () => {
  it("keeps allowlisted enum/number/boolean values", () => {
    expect(
      sanitizePosthogProperties({
        planId: "saas_pro",
        step: "welcome",
        durationMs: 1200,
        hasPartner: false,
        priorStatus: null,
      }),
    ).toEqual({
      planId: "saas_pro",
      step: "welcome",
      durationMs: 1200,
      hasPartner: false,
      priorStatus: null,
    });
  });
  it("drops non-allowlisted keys (ids, email, name, iban, text, ip)", () => {
    const out = sanitizePosthogProperties({
      userId: USER,
      householdId: USER,
      email: "a@b.de",
      name: "Max",
      iban: "DE89370400440532013000",
      bookingText: "REWE Markt",
      purpose: "Miete",
      ip: "1.2.3.4",
      $ip: "1.2.3.4",
    });
    expect(out).toEqual({});
  });
  it("drops free text / PII smuggled into allowlisted keys", () => {
    const out = sanitizePosthogProperties({
      source: "REWE Markt Berlin",
      step: "a@b.de",
      intent: "DE89370400440532013000",
      planId: { nested: true },
      durationMs: Number.NaN,
    });
    expect(out).toEqual({});
  });
});

describe("buildPosthogCapturePayload", () => {
  it("hashes userId, strips ids and disables IP/GeoIP", () => {
    const p = buildPosthogCapturePayload(
      "k",
      "onboarding.complete",
      { userId: USER, intent: "budget", email: "a@b.de" },
      {},
    );
    expect(p.distinct_id).toBe(posthogDistinctId("user", USER, {}));
    expect(JSON.stringify(p)).not.toContain(USER);
    expect(JSON.stringify(p)).not.toContain("a@b.de");
    expect(p.properties).toMatchObject({
      intent: "budget",
      $ip: null,
      $geoip_disable: true,
    });
  });
  it("falls back to hashed householdId, then 'server'", () => {
    const env = {};
    expect(
      buildPosthogCapturePayload("k", "e", { householdId: USER }, env)
        .distinct_id,
    ).toBe(posthogDistinctId("household", USER, env));
    expect(buildPosthogCapturePayload("k", "e", {}, env).distinct_id).toBe(
      "server",
    );
  });
});

describe("deletion helpers", () => {
  it("posthogBulkDeleteSucceeded checks status and deletion_errors", async () => {
    const { posthogBulkDeleteSucceeded } = await import(
      "@/lib/analytics/posthog-shared"
    );
    expect(posthogBulkDeleteSucceeded(202, { deletion_errors: [] })).toBe(true);
    expect(posthogBulkDeleteSucceeded(202, null)).toBe(true);
    expect(posthogBulkDeleteSucceeded(202, { deletion_errors: [{}] })).toBe(
      false,
    );
    expect(posthogBulkDeleteSucceeded(500, {})).toBe(false);
  });
  it("backoff doubles and caps at 7 days", async () => {
    const { posthogDeletionBackoffMs } = await import(
      "@/lib/analytics/posthog-shared"
    );
    expect(posthogDeletionBackoffMs(1)).toBe(2 * 3600_000);
    expect(posthogDeletionBackoffMs(30)).toBe(7 * 24 * 3600_000);
  });
  it("captures as identified events so person deletion can find them", () => {
    const p = buildPosthogCapturePayload("k", "e", { userId: USER }, {});
    expect(p.properties).not.toHaveProperty("$process_person_profile");
    expect(p.properties).not.toHaveProperty("$set");
  });
});

describe("posthogDistinctIdSalt", () => {
  it("refuses to run in production without a salt", () => {
    // A bare SHA-256 of a UUID is reversible, so production must not fall
    // back to it silently.
    expect(() => posthogDistinctIdSalt({ NODE_ENV: "production" })).toThrow(
      /POSTHOG_DISTINCT_ID_SALT/,
    );
    expect(() =>
      posthogDistinctId("user", USER, { NODE_ENV: "production" }),
    ).toThrow(/POSTHOG_DISTINCT_ID_SALT/);
  });

  it("allows an unsalted id outside production", () => {
    expect(posthogDistinctIdSalt({})).toBe("");
    expect(posthogDistinctId("user", USER, {})).toMatch(/^u_/);
  });

  it("uses the salt when it is set", () => {
    expect(posthogDistinctIdSalt({ POSTHOG_DISTINCT_ID_SALT: "s" })).toBe("s");
    const salted = posthogDistinctId("user", USER, {
      POSTHOG_DISTINCT_ID_SALT: "s",
    });
    const unsalted = posthogDistinctId("user", USER, {});
    expect(salted).not.toBe(unsalted);
  });
});

describe("isPostthogUsHost", () => {
  it("spots the US ingestion host", () => {
    expect(isPostthogUsHost("https://us.i.posthog.com")).toBe(true);
    expect(isPostthogUsHost("https://eu.i.posthog.com")).toBe(false);
    expect(isPostthogUsHost("https://eu.posthog.com")).toBe(false);
  });
});

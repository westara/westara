import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  attentionKind,
  type BotDigestRawInput,
  botDigestClientKey,
  findBotDigestPrivacyLeaks,
  mapBotDigest,
  oldestOpenBucket,
  suppressCount,
  suppressedRate,
  verifyBotDigestToken,
} from "@/lib/ops/bot-digest-shared";

const PII_KEY =
  /email|name|iban|userId|householdId|body|message|phone|address/i;

function walk(value: unknown, path: string, out: string[]): void {
  if (typeof value === "string" && value.includes("@"))
    out.push(`${path} has @`);
  if (Array.isArray(value))
    value.forEach((v, i) => {
      walk(v, `${path}[${i}]`, out);
    });
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (PII_KEY.test(k)) out.push(`${path}.${k} is PII-like key`);
      walk(v, `${path}.${k}`, out);
    }
  }
}

const now = new Date("2026-10-15T18:00:00.000Z");

function rawInput(): BotDigestRawInput {
  return {
    now,
    deploy: {
      sha: "abcdef1234567",
      env: "production",
      release: "0.9.0-beta.1",
    },
    platform: { status: "warn", db: "ok", migrationsOk: true, envOk: true },
    attention: [
      {
        id: "errors",
        severity: "warn",
        title: "Mail to anna@example.com",
        detail: "free text",
      } as never,
      { id: "errors", severity: "error" },
      { id: "Household 42 von Müller", severity: "warn" },
      { id: "job-3f2a9c1e-7b4d-4e2a-9f0c-1d2e3f4a5b6c", severity: "warn" },
    ],
    funnel: {
      cohortDays: 30,
      cohortTotal: 40,
      onboardingCompleted: 3,
      fullyActivated: 12,
    },
    activation7: { cohortTotal: 4, fullyActivated: 1 },
    activation30: { cohortTotal: 40, fullyActivated: 12 },
    support: {
      contactOpen: 0,
      feedbackOpen: 7,
      oldestOpenAt: new Date("2026-10-14T18:00:00.000Z"),
    },
    ai: { messages: 3, costEur: null },
    billing: { stripeKey: "sk_test_x", activeSubs: 9 },
  };
}

describe("suppression", () => {
  it("maps 1–4 to <5 and keeps 0 and ≥5", () => {
    expect([0, 1, 4, 5, 12].map(suppressCount)).toEqual([0, "<5", "<5", 5, 12]);
    expect(suppressCount(Number.NaN)).toBe(0);
  });
  it("hides rates for small cohorts and small sub-groups (M2)", () => {
    expect(suppressedRate(1, 4)).toBeNull();
    expect(suppressedRate(1, 5)).toBeNull();
    expect(suppressedRate(10, 19)).toBeNull();
    expect(suppressedRate(3, 25)).toBeNull();
    expect(suppressedRate(22, 25)).toBeNull();
    expect(suppressedRate(10, 25)).toBe(0.4);
    expect(suppressedRate(0, 25)).toBe(0);
    expect(suppressedRate(25, 25)).toBe(1);
    expect(suppressedRate(12, 40)).toBe(0.3);
    expect(suppressedRate(13, 40)).toBe(0.35);
  });
});

describe("mapBotDigest allow-list", () => {
  const digest = mapBotDigest(rawInput());

  it("produces the BotDigestV1 shape", () => {
    expect(digest).toMatchSnapshot();
  });

  it("drops free text and PII (guard walk)", () => {
    const problems: string[] = [];
    walk(JSON.parse(JSON.stringify(digest)), "$", problems);
    expect(problems).toEqual([]);
  });

  it("guard catches PII when injected", () => {
    const problems: string[] = [];
    walk({ a: { userEmail: "x" }, b: "a@b.c" }, "$", problems);
    expect(problems).toHaveLength(2);
  });

  it("only keeps top-level allow-listed keys", () => {
    expect(Object.keys(digest).sort()).toEqual([
      "activation",
      "ai",
      "attention",
      "billing",
      "deploy",
      "funnel",
      "generatedAt",
      "marketing",
      "platform",
      "support",
      "version",
    ]);
    expect(digest.attention.map((a) => a.kind)).toEqual([
      "errors",
      "other",
      "jobs",
    ]);
    expect(digest.attention[0]).toEqual({
      kind: "errors",
      severity: "error",
      count: "<5",
    });
  });

  it("applies suppression throughout", () => {
    expect(digest.funnel).toEqual({
      cohortDays: 30,
      onboardingRate: null,
      activationRate: 0.3,
      firstNetWorthRate: null,
      firstSessionRealBookRate: null,
    });
    expect(digest.funnel).not.toHaveProperty("steps");
    expect(digest.activation.d7).toBeNull();
    expect(digest.ai.requests7d).toBe("<5");
    expect(digest.support.oldestOpenHours).toBe("1-3d");
    expect(digest.billing).toEqual({ mode: "test", activeSubs: 9 });
  });

  it("publishes the 7-day net-worth share only when both sides are large enough", () => {
    const base = rawInput();
    const funnel = base.funnel;
    if (!funnel) throw new Error("fixture funnel");
    const shown = mapBotDigest({
      ...base,
      funnel: {
        ...funnel,
        firstNetWorth7d: { signUps: 40, reached: 10 },
      },
    });
    expect(shown.funnel.firstNetWorthRate).toBe(0.25);
    expect(JSON.stringify(shown.funnel)).not.toMatch(/signUps|reached/);

    const hidden = mapBotDigest({
      ...base,
      funnel: {
        ...funnel,
        firstNetWorth7d: { signUps: 40, reached: 2 },
      },
    });
    expect(hidden.funnel.firstNetWorthRate).toBeNull();
  });

  it("publishes the same-day first-number share only when both sides are large enough", () => {
    const base = rawInput();
    const funnel = base.funnel;
    if (!funnel) throw new Error("fixture funnel");
    const shown = mapBotDigest({
      ...base,
      funnel: {
        ...funnel,
        firstSession7d: { signUps: 40, reached: 10 },
      },
    });
    expect(shown.funnel.firstSessionRealBookRate).toBe(0.25);
    expect(JSON.stringify(shown.funnel)).not.toMatch(/signUps|reached|minutes/);

    const hidden = mapBotDigest({
      ...base,
      funnel: {
        ...funnel,
        firstSession7d: { signUps: 40, reached: 2 },
      },
    });
    expect(hidden.funnel.firstSessionRealBookRate).toBeNull();
  });

  it("maps attention ids to a fixed kind list (M1)", () => {
    expect(attentionKind("job-3f2a9c1e-7b4d-4e2a-9f0c-1d2e3f4a5b6c")).toBe(
      "jobs",
    );
    expect(attentionKind("tile-neon-compute")).toBe("tiles");
    expect(attentionKind("feedback-new")).toBe("feedback-new");
    expect(attentionKind("neon-compute")).toBe("other");
    expect(attentionKind("a@b.de")).toBe("other");
    expect(attentionKind(42)).toBe("other");
  });

  it("maps marketing truth, suppresses attribution, and filters help slugs without PII", () => {
    const base = rawInput();
    const mapped = mapBotDigest({
      ...base,
      marketing: {
        truth: {
          subscriptionsEnabled: true,
          trialDays: 34,
          liveBankSyncPublic: false,
          btcPayPublic: false,
          soloDisplayEn: "€12.99/mo · €99/yr",
          soloDisplayDe: "12,99 €/Mo. · E2E",
          familyDisplayEn: "anna@example.com",
          familyDisplayDe: "17,99 €/Mo. · 139 €/Jahr",
          activeCampaignSlugs: ["family_q3", "bad@example.com", "family_q3"],
        },
        attribution28d: {
          bySource: [
            { key: "x", signUps: 25, firstImports: 10 },
            { key: "youtube", signUps: 3, firstImports: 2 },
            { key: "leak@example.com", signUps: 40, firstImports: 20 },
          ],
          byCampaign: [
            { key: "morning", signUps: 25, firstImports: 3 },
            { key: "privacy", signUps: 20, firstImports: 10 },
          ],
        },
        topHelpPages28d: [
          { value: "/help/start-self-host", count: 12 },
          { value: "/help/low-traffic", count: 4 },
          { value: "/plans", count: 99 },
          { value: "/help/anna@example.com", count: 20 },
        ],
      },
    });

    expect(mapped.marketing).toEqual({
      truth: {
        subscriptionsEnabled: true,
        trialDays: 34,
        liveBankSyncPublic: false,
        btcPayPublic: false,
        soloDisplayEn: "€12.99/mo · €99/yr",
        soloDisplayDe: null,
        familyDisplayEn: null,
        familyDisplayDe: "17,99 €/Mo. · 139 €/Jahr",
        activeCampaignSlugs: ["family_q3"],
      },
      attribution28d: {
        bySource: [
          { slug: "x", signUps: 25, firstImportRate: 0.4 },
          { slug: "youtube", signUps: "<5", firstImportRate: null },
        ],
        byCampaign: [
          { slug: "morning", signUps: 25, firstImportRate: null },
          { slug: "privacy", signUps: 20, firstImportRate: 0.5 },
        ],
      },
      topHelpSlugs28d: ["/help/start-self-host"],
    });
    expect(findBotDigestPrivacyLeaks(mapped)).toEqual([]);
    const problems: string[] = [];
    walk(JSON.parse(JSON.stringify(mapped)), "$", problems);
    expect(problems).toEqual([]);
  });

  it("suppresses contract SLA digest counts in support without PII", () => {
    const base = rawInput();
    const mapped = mapBotDigest({
      ...base,
      support: {
        contactOpen: 0,
        feedbackOpen: 7,
        oldestOpenAt: new Date("2026-10-14T18:00:00.000Z"),
        contractsPendingReview: 2,
        contractsSlaOverdue: 0,
        contractsRefundDue: 6,
      },
    });
    expect(mapped.support.contractsPendingReview).toBe("<5");
    expect(mapped.support.contractsSlaOverdue).toBe(0);
    expect(mapped.support.contractsRefundDue).toBe(6);
    expect(findBotDigestPrivacyLeaks(mapped)).toEqual([]);
  });
});

describe("findBotDigestPrivacyLeaks (S2)", () => {
  it("is clean for a mapped digest", () => {
    expect(findBotDigestPrivacyLeaks(mapBotDigest(rawInput()))).toEqual([]);
  });
  it("reports paths only for PII keys and @ values", () => {
    const leaks = findBotDigestPrivacyLeaks({
      a: { userEmail: "x" },
      b: ["anna@example.com"],
    });
    expect(leaks).toEqual(["$.a.userEmail", "$.b[0]"]);
    expect(leaks.join()).not.toContain("anna");
  });
});

describe("oldestOpenBucket (M3)", () => {
  const now = new Date("2026-10-15T18:00:00.000Z");
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000);
  it("is null when 1–4 tickets are open or none is known", () => {
    expect(oldestOpenBucket(now, ago(100), 4)).toBeNull();
    expect(oldestOpenBucket(now, ago(100), 1)).toBeNull();
    expect(oldestOpenBucket(now, null, 9)).toBeNull();
  });
  it("buckets the age", () => {
    expect(oldestOpenBucket(now, ago(3), 5)).toBe("<24h");
    expect(oldestOpenBucket(now, ago(30), 5)).toBe("1-3d");
    expect(oldestOpenBucket(now, ago(80), 5)).toBe(">3d");
  });
});

describe("botDigestClientKey (M5)", () => {
  const secret = "unit-test-only-secret-0123456789abcdef";
  it("is keyed: differs per secret, stable per ip, never the raw ip", () => {
    const a = botDigestClientKey("203.0.113.7", secret);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(botDigestClientKey("203.0.113.7", secret)).toBe(a);
    expect(botDigestClientKey("203.0.113.7", `${secret}x`)).not.toBe(a);
    const unsalted = createHash("sha256")
      .update("bot_digest:203.0.113.7")
      .digest("hex");
    expect(unsalted.startsWith(String(a))).toBe(false);
  });
  it("fails closed without a strong secret", () => {
    expect(botDigestClientKey("203.0.113.7", undefined)).toBeNull();
    expect(botDigestClientKey("203.0.113.7", "short")).toBeNull();
  });
});

describe("verifyBotDigestToken", () => {
  const token = "unit-test-only-not-a-real-token";
  const hash = createHash("sha256").update(token).digest("hex");
  it("accepts the right token", () => {
    expect(verifyBotDigestToken(`Bearer ${token}`, hash)).toBe(true);
  });
  it("rejects wrong / missing / malformed", () => {
    expect(verifyBotDigestToken("Bearer nope", hash)).toBe(false);
    expect(verifyBotDigestToken(null, hash)).toBe(false);
    expect(verifyBotDigestToken(token, hash)).toBe(false);
    expect(verifyBotDigestToken(`Bearer ${token}`, "not-hex")).toBe(false);
  });
});

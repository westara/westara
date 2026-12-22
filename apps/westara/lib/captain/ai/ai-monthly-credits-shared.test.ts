import { describe, expect, it } from "vitest";

import {
  buildAiMonthlyUsageStatus,
  formatAiCreditsResetDate,
  sumAuditCredits,
} from "@/lib/captain/ai/ai-monthly-credits-shared";
import {
  aiMonthlyQuotaScope,
  canConsumeSnapshotQuota,
  type EntitlementSnapshot,
  getQuotaLimit,
} from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";
import da from "@/messages/da.json";
import de from "@/messages/de.json";
import el from "@/messages/el.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import it_ from "@/messages/it.json";
import nl from "@/messages/nl.json";
import pl from "@/messages/pl.json";
import pt from "@/messages/pt.json";
import ru from "@/messages/ru.json";

function snapshotFor(
  planId: EntitlementSnapshot["planId"],
  billingMode: EntitlementSnapshot["billingMode"] = "subscription",
): EntitlementSnapshot {
  const plan = getPlanDefinition(planId);
  return {
    planId,
    billingMode,
    features: { ...plan.features },
    quotas: { ...plan.quotas },
    supporterTier: "none",
    source: "plan",
  };
}

/** `ai_chat` audit rows worth `credits` (chat = 1 credit each). */
const rows = (credits: number, weight = 1) =>
  Array.from({ length: credits / weight }, () => ({
    metadata: { billedCredits: weight },
  }));

const aiAllowed = (snap: EntitlementSnapshot, used: number, cost: number) =>
  canConsumeSnapshotQuota(snap, "max_ai_messages_month", used, cost);

describe("sumAuditCredits", () => {
  it("sums billedCredits; legacy rows use the task weight, never estimatedCredits", () => {
    expect(
      sumAuditCredits([
        { metadata: { billedCredits: 5 } },
        { metadata: { billedCredits: 0 } },
        { metadata: null },
        { metadata: { estimatedCredits: 5 } },
        { metadata: { estimatedCredits: 0 } },
      ]),
    ).toBe(8);
  });

  it("legacy chat rows with estimatedCredits 5 (heavy model) count 1 each", () => {
    const legacyHeavyChats = Array.from({ length: 10 }, () => ({
      metadata: { task: "chat", model: "grok-4-heavy", estimatedCredits: 5 },
    }));
    expect(sumAuditCredits(legacyHeavyChats)).toBe(10);
  });

  it("legacy rows use the registry weight of their task", () => {
    expect(
      sumAuditCredits([
        { metadata: { task: "chat", estimatedCredits: 2 } },
        { metadata: { task: "budget_intelligence", estimatedCredits: 5 } },
        { metadata: { task: "bank_csv", estimatedCredits: 3 } },
        { metadata: { task: "stock_intelligence", estimatedCredits: 5 } },
        { metadata: { task: "not_a_task", estimatedCredits: 5 } },
      ]),
    ).toBe(1 + 2 + 3 + 5 + 1);
  });

  it("a Familie household with 280 legacy grok-4.3 chats is not blocked after deploy", () => {
    const family = snapshotFor("saas_family");
    // On main these were stored as estimatedCredits 2 → 560 (blocked at once).
    const legacy = Array.from({ length: 280 }, () => ({
      metadata: { task: "chat", model: "grok-4.3", estimatedCredits: 2 },
    }));
    const used = sumAuditCredits(legacy);
    expect(used).toBe(280);
    expect(aiAllowed(family, used, 1)).toBe(true);
  });
});

describe("Family shared monthly pool", () => {
  const family = snapshotFor("saas_family");

  it("is household-scoped and 300 credits", () => {
    expect(aiMonthlyQuotaScope(family)).toBe("household");
    expect(getQuotaLimit(family, "max_ai_messages_month")).toBe(300);
  });

  it("A uses 200, B can use 100, then both are blocked", () => {
    const ownerA = rows(200);
    const memberB: { metadata: unknown }[] = [];
    // B draws from the pool one chat at a time until it is empty.
    for (let i = 0; i < 100; i++) {
      const pooled = sumAuditCredits([...ownerA, ...memberB]);
      expect(aiAllowed(family, pooled, 1)).toBe(true);
      memberB.push({ metadata: { billedCredits: 1 } });
    }
    const pooled = sumAuditCredits([...ownerA, ...memberB]);
    expect(pooled).toBe(300);
    // Same pooled figure for either member → both blocked.
    expect(aiAllowed(family, pooled, 1)).toBe(false);
  });

  it("invited member draws from the same pool as the owner", () => {
    // Invited member resolves to the Family household snapshot (data scope).
    const invitedView = snapshotFor("saas_family");
    const pooled = sumAuditCredits([...rows(250), ...rows(49)]);
    expect(aiMonthlyQuotaScope(invitedView)).toBe("household");
    expect(aiAllowed(invitedView, pooled, 1)).toBe(true);
    expect(aiAllowed(invitedView, pooled + 1, 1)).toBe(false);
  });

  it("299 + 1 allowed, 300 + 1 blocked, weighted 298 + 5 blocked", () => {
    expect(aiAllowed(family, 299, 1)).toBe(true);
    expect(aiAllowed(family, 300, 1)).toBe(false);
    expect(aiAllowed(family, 298, 5)).toBe(false);
  });
});

describe("Solo stays per person (200)", () => {
  it("scope is the user; two Solo users are independent", () => {
    const solo = snapshotFor("saas_pro");
    expect(aiMonthlyQuotaScope(solo)).toBe("user");
    const userA = sumAuditCredits(rows(200));
    const userB = sumAuditCredits(rows(10));
    expect(aiAllowed(solo, userA, 1)).toBe(false);
    expect(aiAllowed(solo, userB, 1)).toBe(true);
    expect(aiAllowed(solo, 199, 1)).toBe(true);
  });

  it("Solo trial behaves like Solo, even on a Family household row", () => {
    const trial = snapshotFor("saas_family", "trial");
    expect(aiMonthlyQuotaScope(trial)).toBe("user");
    expect(aiAllowed(trial, 199, 1)).toBe(true);
    expect(aiAllowed(trial, 200, 1)).toBe(false);
  });

  it("Free quota is 0 (and the feature gate blocks first)", () => {
    const free = snapshotFor("saas_free");
    expect(free.features.ai_chat).toBe(false);
    expect(aiAllowed(free, 0, 1)).toBe(false);
  });

  it("Sovereign stays unlimited", () => {
    const sov = snapshotFor("sovereign_full");
    expect(aiAllowed(sov, 1_000_000, 5)).toBe(true);
  });
});

describe("buildAiMonthlyUsageStatus", () => {
  it("reports remaining and reset date", () => {
    const status = buildAiMonthlyUsageStatus({
      scope: "household",
      used: 120,
      limit: 300,
      resetsAt: new Date("2026-10-01T00:00:00.000Z"),
    });
    expect(status).toEqual({
      scope: "household",
      used: 120,
      limit: 300,
      remaining: 180,
      resetsAt: "2026-10-01T00:00:00.000Z",
    });
    expect(
      buildAiMonthlyUsageStatus({
        scope: "user",
        used: 250,
        limit: 200,
        resetsAt: new Date(),
      }).remaining,
    ).toBe(0);
    expect(
      buildAiMonthlyUsageStatus({
        scope: "user",
        used: 5,
        limit: -1,
        resetsAt: new Date(),
      }).remaining,
    ).toBeNull();
  });
});

describe("formatAiCreditsResetDate", () => {
  it("formats the UTC reset date per locale", () => {
    const reset = "2026-10-01T00:00:00.000Z";
    expect(formatAiCreditsResetDate(reset, "de-DE")).toBe("1. Oktober 2026");
    expect(formatAiCreditsResetDate(reset, "en-US")).toBe("October 1, 2026");
  });
});

describe("monthly limit messages (all locales)", () => {
  const locales = { da, de, el, en, es, fr, it: it_, nl, pl, pt, ru };

  it("has household and personal notes with {date} and support mail", () => {
    for (const [locale, messages] of Object.entries(locales)) {
      const ge = (
        messages as unknown as {
          grokErrors: Record<string, { message?: string }>;
        }
      ).grokErrors;
      for (const key of ["monthlyLimit", "monthlyLimitHousehold"]) {
        const msg = ge[key]?.message;
        expect(msg, `${locale}.${key}`).toContain("{date}");
        expect(msg, `${locale}.${key}`).toContain("support@westara.io");
      }
    }
  });

  it("uses the confirmed EN / DE strings", () => {
    expect(en.grokErrors.monthlyLimitHousehold.message).toBe(
      "Your household has used up this month's AI credits. They reset on {date}. Questions? support@westara.io",
    );
    expect(en.grokErrors.monthlyLimit.message).toBe(
      "You've used up this month's AI credits. They reset on {date}. Questions? support@westara.io",
    );
    expect(de.grokErrors.monthlyLimitHousehold.message).toBe(
      "Dein Haushalt hat die KI-Credits für diesen Monat aufgebraucht. Sie werden am {date} zurückgesetzt. Fragen? support@westara.io",
    );
    expect(de.grokErrors.monthlyLimit.message).toBe(
      "Du hast deine KI-Credits für diesen Monat aufgebraucht. Sie werden am {date} zurückgesetzt. Fragen? support@westara.io",
    );
  });
});

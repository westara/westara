/**
 * WS4 Ops telemetry and search integration tests against Postgres.
 * Skips when DATABASE_URL is unset. Synthetic tenants only, cleaned up in afterAll.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { loadProductFunnelWeeks } from "@/lib/analytics/funnel-query";
import { berlinCalendarDate } from "@/lib/analytics/funnel-shared";
import { touchCaptainSessionLastSeen } from "@/lib/auth/captain-session-status";
import { searchCompedHouseholds } from "@/lib/billing/comped-plan";
import { withServiceDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import { householdBillingArchive } from "@/lib/db/billing-archive-schema";
import { billingTaxDocuments } from "@/lib/db/billing-schema";
import { captainSessions } from "@/lib/db/captain-sessions-schema";
import { accounts, holdings, households } from "@/lib/db/domain-schema";
import { assertE2eDatabaseSafe } from "@/lib/db/e2e-database-guard-shared";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { getMarketingActivationStats } from "@/lib/ops/activation-stats";
import {
  OpsOnboardingReopenError,
  resetOpsTenantPreferenceWizard,
} from "@/lib/ops/tenant-onboarding-reopen";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("WS4 Ops telemetry and search DB integration", () => {
  const createdUserIds: string[] = [];
  const createdHouseholdIds: string[] = [];
  const createdTaxDocIds: string[] = [];

  async function seedTenant(options?: {
    email?: string;
    householdName?: string;
    createdAt?: Date;
    baseCurrency?: string;
    timezone?: string;
    onboardingCompletedAt?: Date | null;
    planId?: string;
    billingMode?: string;
    subscriptionStatus?: string | null;
    firstPaidAt?: Date | null;
  }) {
    assertE2eDatabaseSafe(process.env);
    const id = randomUUID();
    // Non-fixture synthetic domain so real-metric funnel / activation stats include it.
    const email = options?.email ?? `ws4-${id.slice(0, 8)}@westara-audit.test`;
    const createdAt = options?.createdAt ?? new Date();
    const householdName =
      options?.householdName ?? `WS4 Test ${id.slice(0, 6)}`;

    const result = await withServiceDb(async (db) => {
      const [u] = await db
        .insert(users)
        .values({
          email,
          name: "WS4 Test",
          emailVerified: createdAt,
        })
        .returning({ id: users.id });
      if (!u) throw new Error("user insert failed");

      await db.insert(profiles).values({
        id: u.id,
        displayName: "WS4 Test",
        baseCurrency: options?.baseCurrency ?? "CHF",
        timezone: options?.timezone ?? "Europe/Zurich",
        onboardingCompletedAt:
          options?.onboardingCompletedAt === undefined
            ? createdAt
            : options.onboardingCompletedAt,
        onboardingLastStep: "complete",
        createdAt,
      });

      await db.insert(userSettings).values({
        userId: u.id,
        locale: "en",
        captainFocus: "unified",
      });

      const [hh] = await db
        .insert(households)
        .values({
          name: householdName,
          ownerId: u.id,
          createdAt,
        })
        .returning({ id: households.id });
      if (!hh) throw new Error("household insert failed");

      await db.insert(householdBilling).values({
        householdId: hh.id,
        planId: options?.planId ?? "saas_pro",
        billingMode: options?.billingMode ?? "trial",
        subscriptionStatus:
          options?.subscriptionStatus === undefined
            ? "trial"
            : options.subscriptionStatus,
        signupTrialUsedAt: createdAt,
        firstPaidAt: options?.firstPaidAt ?? null,
      });

      return { userId: u.id, householdId: hh.id, email, householdName };
    });

    createdUserIds.push(result.userId);
    createdHouseholdIds.push(result.householdId);
    return result;
  }

  afterAll(async () => {
    if (
      createdHouseholdIds.length === 0 &&
      createdUserIds.length === 0 &&
      createdTaxDocIds.length === 0
    ) {
      return;
    }
    await withServiceDb(async (db) => {
      if (createdTaxDocIds.length > 0) {
        await db
          .delete(billingTaxDocuments)
          .where(inArray(billingTaxDocuments.id, createdTaxDocIds));
      }
      if (createdHouseholdIds.length > 0) {
        await db
          .delete(householdBillingArchive)
          .where(
            inArray(householdBillingArchive.householdId, createdHouseholdIds),
          );
        await db
          .delete(householdBilling)
          .where(inArray(householdBilling.householdId, createdHouseholdIds));
        await db
          .delete(households)
          .where(inArray(households.id, createdHouseholdIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
    });
  });

  it("records a Berlin active day at most once on Day 7 without a new sign-in", async () => {
    const day0 = new Date("2026-03-02T10:00:00.000Z");
    const day7Morning = new Date("2026-03-09T09:00:00.000Z");
    const day7Afternoon = new Date("2026-03-09T15:00:00.000Z");
    const evalNow = new Date("2026-03-18T12:00:00.000Z");
    const beforeFunnel = await loadProductFunnelWeeks(evalNow);
    const baseDay7 =
      beforeFunnel.weeks.find((w) => w.weekStart === "2026-03-02")
        ?.day7Returns ?? 0;

    const tenant = await seedTenant({ createdAt: day0 });

    const sessionId = randomUUID();
    const [session] = await withServiceDb((db) =>
      db
        .insert(captainSessions)
        .values({
          id: sessionId,
          userId: tenant.userId,
          deviceLabel: "WS4 Test Browser",
          createdAt: day0,
          lastSeenAt: day0,
        })
        .returning({ id: captainSessions.id }),
    );
    if (!session) throw new Error("session insert failed");

    // Touch on Day 7 morning (without calling callbacks.signIn).
    await touchCaptainSessionLastSeen(session.id, tenant.userId, day7Morning);
    // Touch again on Day 7 afternoon (same Berlin day).
    await touchCaptainSessionLastSeen(session.id, tenant.userId, day7Afternoon);

    const rows = await withServiceDb((db) =>
      db.execute(sql`
        SELECT day::text AS day
        FROM household_login_days
        WHERE household_id = ${tenant.householdId}::uuid
      `),
    );
    const list = (
      Array.isArray(rows)
        ? rows
        : ((rows as unknown as { rows?: { day: string }[] }).rows ?? [])
    ) as { day: string }[];

    expect(list).toEqual([{ day: berlinCalendarDate(day7Morning) }]);

    // Verify loadProductFunnelWeeks counts this household in day7Returns for its signup week.
    const funnel = await loadProductFunnelWeeks(evalNow);
    const signupWeek = funnel.weeks.find((w) => w.weekStart === "2026-03-02");
    expect(signupWeek?.day7Returns ?? 0).toBe(baseDay7 + 1);
  });

  it("excludes first-balance cash rows from hasBroker while counting real holdings", async () => {
    const now = new Date();
    const cashOnly = await seedTenant({ createdAt: now });
    const withDepot = await seedTenant({ createdAt: now });

    await withServiceDb(async (db) => {
      const [checking] = await db
        .insert(accounts)
        .values({
          userId: cashOnly.userId,
          householdId: cashOnly.householdId,
          name: "Checking account",
          slug: `checking-${randomUUID().slice(0, 6)}`,
          accountType: "bank_cash",
          nativeCurrency: "EUR",
        })
        .returning({ id: accounts.id });
      if (!checking) throw new Error("checking insert failed");

      await db.insert(holdings).values({
        userId: cashOnly.userId,
        accountId: checking.id,
        symbol: "EUR",
        name: "EUR Cash",
        assetClass: "cash",
        currency: "EUR",
        quantity: "4500.00000000",
      });

      const [depot] = await db
        .insert(accounts)
        .values({
          userId: withDepot.userId,
          householdId: withDepot.householdId,
          name: "Main Depot",
          slug: `depot-${randomUUID().slice(0, 6)}`,
          accountType: "bank_portfolio",
          nativeCurrency: "EUR",
        })
        .returning({ id: accounts.id });
      if (!depot) throw new Error("depot insert failed");

      await db.insert(holdings).values({
        userId: withDepot.userId,
        accountId: depot.id,
        symbol: "VWCE",
        name: "World Equity ETF",
        assetClass: "etf",
        currency: "EUR",
        quantity: "12.00000000",
      });
    });

    // Compare before vs after deleting withDepot's holding to isolate our 2 rows
    // even if other real rows exist on the shared E2E DB.
    const before = await getMarketingActivationStats({ cohortDays: 7, now });
    const brokerBefore =
      before.steps.find((s) => s.stepId === "broker-holdings")?.completed ?? 0;

    // Remove the checking cash row: broker count must NOT decrease (proving cashOnly was false).
    await withServiceDb((db) =>
      db.delete(holdings).where(eq(holdings.userId, cashOnly.userId)),
    );
    const afterCashDelete = await getMarketingActivationStats({
      cohortDays: 7,
      now,
    });
    const brokerAfterCashDelete =
      afterCashDelete.steps.find((s) => s.stepId === "broker-holdings")
        ?.completed ?? 0;
    expect(brokerAfterCashDelete).toBe(brokerBefore);

    // Remove the real ETF holding: broker count must drop by 1 (proving withDepot was true).
    await withServiceDb((db) =>
      db.delete(holdings).where(eq(holdings.userId, withDepot.userId)),
    );
    const afterDepotDelete = await getMarketingActivationStats({
      cohortDays: 7,
      now,
    });
    const brokerAfterDepotDelete =
      afterDepotDelete.steps.find((s) => s.stepId === "broker-holdings")
        ?.completed ?? 0;
    expect(brokerAfterDepotDelete).toBe(brokerBefore - 1);
  });

  it("counts Day-40 and churned payers in loadProductFunnelWeeks", async () => {
    const now = new Date("2026-04-20T12:00:00.000Z");
    const signupAt = new Date("2026-02-02T10:00:00.000Z");
    const day40PaidAt = new Date("2026-03-14T10:00:00.000Z");

    const baseline = await loadProductFunnelWeeks(now);
    const baseConv =
      baseline.weeks.find((w) => w.weekStart === "2026-02-02")?.conversions ??
      0;

    // Churned payer who paid on Day 40 and later canceled back to saas_free.
    const churned = await seedTenant({
      createdAt: signupAt,
      planId: "saas_free",
      billingMode: "none",
      subscriptionStatus: "canceled",
      firstPaidAt: day40PaidAt,
    });

    const after = await loadProductFunnelWeeks(now);
    const afterConv =
      after.weeks.find((w) => w.weekStart === "2026-02-02")?.conversions ?? 0;
    expect(afterConv).toBe(baseConv + 1);

    // Clean up this test row immediately so later tests don't see it.
    await withServiceDb(async (db) => {
      await db
        .delete(householdBilling)
        .where(eq(householdBilling.householdId, churned.householdId));
      await db.delete(households).where(eq(households.id, churned.householdId));
      await db.delete(users).where(eq(users.id, churned.userId));
    });
  });

  it("does not double-count active payers recovered via tax invoice in paidStartUnknown and counts deleted archived BTCPay payers", async () => {
    assertE2eDatabaseSafe(process.env);
    const now = new Date("2026-04-20T12:00:00.000Z");
    const signupAt = new Date("2026-02-09T10:00:00.000Z");
    const paidAt = new Date("2026-02-20T10:00:00.000Z");

    const before = await loadProductFunnelWeeks(now);
    const baseConv =
      before.weeks.find((w) => w.weekStart === "2026-02-09")?.conversions ?? 0;
    const baseUnknown = before.paidStartUnknown;

    // 1. Active card payer with first_paid_at IS NULL, recovered via tax invoice.
    const recovered = await seedTenant({
      createdAt: signupAt,
      planId: "saas_pro",
      billingMode: "subscription",
      subscriptionStatus: "active",
      firstPaidAt: null,
    });
    const seq1 = Math.floor(Date.now() / 10) + 900_000;
    const [taxDoc1] = await withServiceDb((db) =>
      db
        .insert(billingTaxDocuments)
        .values({
          householdId: recovered.householdId,
          kind: "invoice",
          seq: seq1,
          number: `WS4-INV-${seq1}`,
          rail: "stripe",
          sourceId: `in_ws4_${randomUUID().slice(0, 8)}`,
          netCents: 1000,
          vatCents: 190,
          grossCents: 1190,
          vatRateBps: 1900,
          issuedAt: paidAt,
        })
        .returning({ id: billingTaxDocuments.id }),
    );
    if (taxDoc1) createdTaxDocIds.push(taxDoc1.id);

    // 2. Deleted household archived with BTCPay invoice (tax doc household_id is NULL after delete).
    const deletedHouseholdId = randomUUID();
    const deletedOwnerId = randomUUID();
    const btcInvoiceId = `btcpay_ws4_${randomUUID().slice(0, 8)}`;
    createdHouseholdIds.push(deletedHouseholdId);
    const seq2 = seq1 + 1;
    await withServiceDb(async (db) => {
      await db.insert(householdBillingArchive).values({
        householdId: deletedHouseholdId,
        ownerId: deletedOwnerId,
        ownerEmail: `ws4-deleted-${deletedHouseholdId.slice(0, 8)}@westara-audit.test`,
        householdName: "WS4 Deleted BTCPay Household",
        householdCreatedAt: signupAt,
        archiveReason: "account_deleted",
        planId: "saas_pro",
        billingMode: "one_time",
        paymentMethod: "btcpay",
        btcpayInvoiceId: btcInvoiceId,
        supporterTier: "none",
        firstPaidAt: null,
      });
      const [taxDoc2] = await db
        .insert(billingTaxDocuments)
        .values({
          householdId: null,
          kind: "invoice",
          seq: seq2,
          number: `WS4-INV-${seq2}`,
          rail: "btcpay",
          sourceId: btcInvoiceId,
          netCents: 2000,
          vatCents: 380,
          grossCents: 2380,
          vatRateBps: 1900,
          issuedAt: paidAt,
        })
        .returning({ id: billingTaxDocuments.id });
      if (taxDoc2) createdTaxDocIds.push(taxDoc2.id);
    });

    const after = await loadProductFunnelWeeks(now);
    const afterConv =
      after.weeks.find((w) => w.weekStart === "2026-02-09")?.conversions ?? 0;
    expect(afterConv).toBe(baseConv + 2);
    expect(after.paidStartUnknown).toBe(baseUnknown);
  });

  it("searches comped households by email without UUID error and by UUID", async () => {
    const prevMode = process.env.STRIPE_ACCOUNT_MODE;
    process.env.STRIPE_ACCOUNT_MODE = "sandbox";
    try {
      const uniqueEmail = `comped-${randomUUID().slice(0, 8)}@westara-audit.test`;
      const tenant = await seedTenant({ email: uniqueEmail });

      const byEmail = await searchCompedHouseholds(uniqueEmail);
      expect(byEmail.some((r) => r.householdId === tenant.householdId)).toBe(
        true,
      );

      const byUuid = await searchCompedHouseholds(tenant.householdId);
      expect(byUuid.some((r) => r.householdId === tenant.householdId)).toBe(
        true,
      );
    } finally {
      if (prevMode === undefined) {
        delete process.env.STRIPE_ACCOUNT_MODE;
      } else {
        process.env.STRIPE_ACCOUNT_MODE = prevMode;
      }
    }
  });

  it("refuses Ops preference-wizard reset while parked without touching currency, timezone, or completion", async () => {
    const completedAt = new Date("2026-03-01T12:00:00.000Z");
    const tenant = await seedTenant({
      baseCurrency: "CHF",
      timezone: "Europe/Zurich",
      onboardingCompletedAt: completedAt,
    });

    await expect(
      resetOpsTenantPreferenceWizard(tenant.householdId),
    ).rejects.toThrow(OpsOnboardingReopenError);

    const [profile] = await withServiceDb((db) =>
      db
        .select({
          baseCurrency: profiles.baseCurrency,
          timezone: profiles.timezone,
          onboardingCompletedAt: profiles.onboardingCompletedAt,
        })
        .from(profiles)
        .where(eq(profiles.id, tenant.userId))
        .limit(1),
    );
    expect(profile?.baseCurrency).toBe("CHF");
    expect(profile?.timezone).toBe("Europe/Zurich");
    expect(profile?.onboardingCompletedAt?.toISOString()).toBe(
      completedAt.toISOString(),
    );
  });
});

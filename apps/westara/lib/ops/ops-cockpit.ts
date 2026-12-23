import "server-only";

import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { and, count, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { loadAuthFunnelPulseSlice } from "@/lib/analytics/auth-funnel-outcomes";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import {
  contactInquiries,
  householdBilling,
  households,
  userFeedback,
} from "@/lib/db/schema";
import { buildOpsBillingIntegrationReport } from "@/lib/ops/billing-integration";
import { loadOpsContractDigestCounts } from "@/lib/ops/contract-requests-ops";
import { isExcludedFromRealMetrics } from "@/lib/ops/fixture-tenant-shared";
import { getOpsImportStats } from "@/lib/ops/import-stats";
import { buildOpsInfraHealthReport } from "@/lib/ops/infra-health";
import { effectiveLiveConnectSnapshot } from "@/lib/ops/live-connect-ops";
import { loadMerchantLogoOpsReport } from "@/lib/ops/merchant-logo-ops";
import {
  buildAttentionItems,
  buildBillingPulse,
  buildStackTiles,
  deriveCockpitOverallStatus,
  type OpsCockpitFeedbackPulse,
  type OpsCockpitReport,
  type OpsCockpitTenantPulse,
  overallStatusLabel,
  overallStatusSummary,
  sectionsFromPermissions,
} from "@/lib/ops/ops-cockpit-shared";
import { loadOpsConnectActivationCounts } from "@/lib/ops/ops-connect-activation";
import type { OpsCockpitEarlyAccessPulse } from "@/lib/ops/ops-early-access-pulse-shared";
import { loadOpsSupportDigestCounts } from "@/lib/ops/ops-support";
import { buildOpsPlatformHealthReport } from "@/lib/ops/platform-health";
import { deriveSentryOpsStatus } from "@/lib/ops/sentry-ops-shared";
import type { OpsPermission } from "@/lib/ops/staff-permissions-shared";

/** Lightweight Sentry stack tile — env only (no Issues API on Cockpit). */
function resolveCockpitSentryTile(): {
  status: "ok" | "warn" | "error";
  detail: string;
} {
  const dsnConfigured = Boolean(
    process.env.SENTRY_DSN?.trim() ||
      process.env.NEXT_PUBLIC_SENTRY_DSN?.trim(),
  );
  const orgConfigured = Boolean(process.env.SENTRY_ORG?.trim());
  const authTokenConfigured = Boolean(process.env.SENTRY_AUTH_TOKEN?.trim());
  return deriveSentryOpsStatus({
    dsnConfigured,
    orgConfigured,
    authTokenConfigured,
    issuesFetchError: null,
  });
}

async function loadTenantPulse(): Promise<OpsCockpitTenantPulse> {
  return withServiceDb(async (db) => {
    const [householdRow] = await db.select({ value: count() }).from(households);

    const ownerRows = await db
      .select({
        householdId: households.id,
        email: users.email,
      })
      .from(households)
      .leftJoin(users, eq(households.ownerId, users.id));

    let fixtureHouseholdCount = 0;
    for (const row of ownerRows) {
      if (isExcludedFromRealMetrics(row.email)) fixtureHouseholdCount += 1;
    }

    const householdCount = Number(householdRow?.value ?? 0);
    const realHouseholdCount = Math.max(
      0,
      householdCount - fixtureHouseholdCount,
    );

    const planRows = await db
      .select({
        planId: householdBilling.planId,
        value: count(),
      })
      .from(householdBilling)
      .groupBy(householdBilling.planId);

    const modeRows = await db
      .select({
        mode: householdBilling.billingMode,
        value: count(),
      })
      .from(householdBilling)
      .groupBy(householdBilling.billingMode);

    // Households whose *owner* has not completed onboarding (aligned with tenant counts).
    const incompleteOwnerHouseholds = await db
      .select({
        email: users.email,
      })
      .from(households)
      .innerJoin(users, eq(households.ownerId, users.id))
      .innerJoin(profiles, eq(profiles.id, users.id))
      .where(isNull(profiles.onboardingCompletedAt));

    let onboardingIncomplete = 0;
    for (const row of incompleteOwnerHouseholds) {
      if (!isExcludedFromRealMetrics(row.email)) onboardingIncomplete += 1;
    }

    return {
      householdCount,
      fixtureHouseholdCount,
      realHouseholdCount,
      byPlan: planRows
        .map((row) => ({
          planId: row.planId,
          count: Number(row.value),
        }))
        .sort((a, b) => b.count - a.count),
      byBillingMode: modeRows
        .map((row) => ({
          mode: row.mode,
          count: Number(row.value),
        }))
        .sort((a, b) => b.count - a.count),
      onboardingIncomplete,
    };
  });
}

async function loadFeedbackPulse(): Promise<OpsCockpitFeedbackPulse> {
  return withServiceDb(async (db) => {
    const [rows, contactRows] = await Promise.all([
      db
        .select({
          status: userFeedback.status,
          value: count(),
        })
        .from(userFeedback)
        .groupBy(userFeedback.status),
      db
        .select({ value: count() })
        .from(contactInquiries)
        .where(eq(contactInquiries.status, "new")),
    ]);

    let newCount = 0;
    let triagedCount = 0;
    for (const row of rows) {
      const n = Number(row.value);
      if (row.status === "new") newCount = n;
      if (row.status === "triaged") triagedCount = n;
    }

    return {
      newCount,
      triagedCount,
      totalOpen: newCount + triagedCount,
      contactNew: Number(contactRows[0]?.value ?? 0),
    };
  });
}

/** Early-access funnel aggregates — counts only, no PII. */
async function loadEarlyAccessPulse(): Promise<OpsCockpitEarlyAccessPulse> {
  const [tenantPulse, authFunnel, connectActivation] = await Promise.all([
    withServiceDb(async (db) => {
      const now = new Date();
      const sevenDaysAgo = new Date(now);
      sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);
      const fortyEightHoursAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);
      const fourteenDaysAhead = new Date(now);
      fourteenDaysAhead.setUTCDate(fourteenDaysAhead.getUTCDate() + 14);

      const [
        signupRows,
        unverifiedRows,
        onboardingRows,
        feedbackNewRows,
        compedActiveRows,
        compedExpiringRows,
      ] = await Promise.all([
        // profiles.createdAt ≈ account signup (users table has no created_at)
        // Join email so we can exclude e2e/vitest fixtures (same as tenant pulse).
        db
          .select({ email: users.email })
          .from(profiles)
          .innerJoin(users, eq(profiles.id, users.id))
          .where(gte(profiles.createdAt, sevenDaysAgo)),
        db
          .select({ email: users.email })
          .from(users)
          .innerJoin(profiles, eq(profiles.id, users.id))
          .where(
            and(
              isNull(users.emailVerified),
              lte(profiles.createdAt, fortyEightHoursAgo),
            ),
          ),
        // Households whose owner has incomplete onboarding (excludes profile-only abandoners).
        db
          .select({ email: users.email })
          .from(households)
          .innerJoin(users, eq(households.ownerId, users.id))
          .innerJoin(profiles, eq(profiles.id, users.id))
          .where(isNull(profiles.onboardingCompletedAt)),
        db
          .select({ value: count() })
          .from(userFeedback)
          .where(eq(userFeedback.status, "new")),
        db
          .select({ value: count() })
          .from(householdBilling)
          .where(eq(householdBilling.billingMode, "comped")),
        db
          .select({ value: count() })
          .from(householdBilling)
          .where(
            and(
              eq(householdBilling.billingMode, "comped"),
              isNotNull(householdBilling.compedUntil),
              gte(householdBilling.compedUntil, now),
              lte(householdBilling.compedUntil, fourteenDaysAhead),
            ),
          ),
      ]);

      const countNonFixture = (rows: { email: string | null }[]) => {
        let n = 0;
        for (const row of rows) {
          if (!isExcludedFromRealMetrics(row.email)) n += 1;
        }
        return n;
      };

      return {
        signupsLast7d: countNonFixture(signupRows),
        emailUnverifiedStuck: countNonFixture(unverifiedRows),
        onboardingIncomplete: countNonFixture(onboardingRows),
        feedbackNew: Number(feedbackNewRows[0]?.value ?? 0),
        compedActive: Number(compedActiveRows[0]?.value ?? 0),
        compedExpiringWithin14d: Number(compedExpiringRows[0]?.value ?? 0),
      };
    }),
    loadAuthFunnelPulseSlice(7),
    loadOpsConnectActivationCounts(),
  ]);

  return {
    ...tenantPulse,
    authFunnel,
    connectActivation,
  };
}

/**
 * Role-shaped monitoring snapshot for the Ops Cockpit.
 * Metadata and infrastructure only — no portfolio or budget figures.
 */
export async function buildOpsCockpitReport(
  permissions: Iterable<OpsPermission>,
): Promise<OpsCockpitReport> {
  const sections = sectionsFromPermissions(permissions);
  const now = new Date();
  const generatedAt = now.toISOString();

  const platformPromise = sections.platform
    ? buildOpsPlatformHealthReport()
    : Promise.resolve(null);
  const importHealthPromise = sections.platform
    ? getOpsImportStats({ windowDays: 7 })
    : Promise.resolve(null);
  const paymentInfraPromise = sections.platform
    ? buildOpsInfraHealthReport().catch(() => null)
    : Promise.resolve(null);
  const merchantLogosPromise = sections.platform
    ? loadMerchantLogoOpsReport().catch(() => null)
    : Promise.resolve(null);
  const tenantsPromise = sections.tenants
    ? loadTenantPulse()
    : Promise.resolve(null);
  const supportPromise = sections.support
    ? loadOpsSupportDigestCounts(now).catch(() => null)
    : Promise.resolve(null);
  const feedbackPromise = sections.feedback
    ? loadFeedbackPulse()
    : Promise.resolve(null);
  const contractsPromise = sections.contracts
    ? loadOpsContractDigestCounts(now).catch(() => null)
    : Promise.resolve(null);
  // Fail-soft: rails snapshot must not take down Cockpit for billing staff.
  const billingPromise = sections.billing
    ? buildOpsBillingIntegrationReport().catch(() => null)
    : Promise.resolve(null);
  const earlyAccessPromise =
    sections.tenants || sections.billing || sections.feedback
      ? loadEarlyAccessPulse()
      : Promise.resolve(null);

  const [
    platform,
    importHealth,
    paymentInfra,
    merchantLogos,
    tenants,
    supportCounts,
    feedback,
    contracts,
    billingReport,
    earlyAccess,
  ] = await Promise.all([
    platformPromise,
    importHealthPromise,
    paymentInfraPromise,
    merchantLogosPromise,
    tenantsPromise,
    supportPromise,
    feedbackPromise,
    contractsPromise,
    billingPromise,
    earlyAccessPromise,
  ]);

  const support = supportCounts
    ? {
        ticketsDue: supportCounts.due,
        ticketsOpen: supportCounts.open,
        ticketsUrgent: supportCounts.urgent,
        ticketsPrivacy: supportCounts.privacy,
      }
    : null;

  const billing = billingReport
    ? buildBillingPulse({
        stripeConfigured: billingReport.stripeConfigured,
        subscriptionsEnabled: billingReport.subscriptionsEnabled,
        webhookSecretConfigured: billingReport.webhookSecretConfigured,
        lastWebhookProcessedAt: billingReport.lastWebhookProcessedAt,
        btcpayConfigured: billingReport.btcpay.configured,
        btcpayWebhookConfigured: billingReport.btcpay.webhookSecretConfigured,
        btcpayAmountsConfigured: billingReport.btcpay.amounts.every(
          (a) => a.configured,
        ),
        lastBtcpayWebhookProcessedAt:
          billingReport.btcpay.lastWebhookProcessedAt,
      })
    : null;

  const stack = platform
    ? buildStackTiles({
        report: platform,
        billing: sections.billing ? billing : null,
        sentry: resolveCockpitSentryTile(),
        merchantLogos: merchantLogos
          ? {
              status: merchantLogos.status,
              detail: merchantLogos.detail,
              openCount: merchantLogos.openCount,
            }
          : {
              status: "warn",
              detail: "Logo.dev posture not loaded",
            },
        importHealth,
        paymentInfra: paymentInfra
          ? {
              status: paymentInfra.status,
              detail: paymentInfra.detail,
            }
          : {
              status: "warn",
              detail: "Payment infra not loaded",
            },
      })
    : null;

  const jobs = platform?.jobs ?? null;

  const attention = buildAttentionItems({
    stack,
    jobs,
    feedback,
    support,
    contracts,
    earlyAccess,
  });

  // Legal + Auth are stack tiles — attention comes from buildAttentionItems only.

  const overallStatus = deriveCockpitOverallStatus({ stack, attention });

  return {
    generatedAt: platform?.generatedAt ?? generatedAt,
    version: platform?.version ?? null,
    release: platform?.release ?? WESTARA_PRODUCT_VERSION,
    overallStatus,
    overallLabel: overallStatusLabel(overallStatus),
    overallSummary: overallStatusSummary({
      status: overallStatus,
      attention,
      hasPlatform: sections.platform,
    }),
    sections,
    stack,
    jobs,
    attention,
    tenants,
    support,
    feedback,
    contracts,
    billing,
    earlyAccess,
    reconciliation: platform?.reconciliation
      ? {
          lastRunAt: platform.reconciliation.lastRunAt,
          usersScanned: platform.reconciliation.usersScanned,
          mismatchesFound: platform.reconciliation.mismatchesFound,
          healed: platform.reconciliation.healed,
        }
      : null,
    importHealth,
    connectors: platform ? effectiveLiveConnectSnapshot() : null,
  };
}

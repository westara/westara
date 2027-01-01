import "server-only";

import { resolvePublicPriceLabel } from "@captain/billing-shared/gtm-shared";
import { and, count, eq, gte, inArray, like, lt, min, sql } from "drizzle-orm";
import { loadProductFunnelWeeks } from "@/lib/analytics/funnel-query";
import { loadUmamiAttribution } from "@/lib/analytics/umami-funnel-query";
import {
  getSaasTrialDays,
  isBtcpayConfigured,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import {
  type GtmPublicTruth,
  loadGtmPublicTruth,
} from "@/lib/billing/gtm-service";
import { stripeIdMode } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import { finapiAccessHostIsSandbox } from "@/lib/captain/account-aggregation/finapi-env-shared";
import { liveConnectSecretsPresent } from "@/lib/captain/live-connect/live-connect-ready";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { householdBilling, userFeedback } from "@/lib/db/schema";
import { getMarketingActivationStats } from "@/lib/ops/activation-stats";
import {
  BOT_DIGEST_AUDIT_ACTION,
  BOT_DIGEST_AUDIT_RETENTION_MS,
  BOT_DIGEST_RATE_LIMIT,
  type BotDigestV1,
  mapBotDigest,
} from "@/lib/ops/bot-digest-shared";
import { loadOpsContractDigestCounts } from "@/lib/ops/contract-requests-ops";
import { buildOpsCockpitReport } from "@/lib/ops/ops-cockpit";
import { loadOpsSupportDigestCounts } from "@/lib/ops/ops-support";
import { buildOpsPlatformHealthReport } from "@/lib/ops/platform-health";
import { policyLiveConnectNewConnects } from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import type { OpsPermission } from "@/lib/ops/staff-permissions-shared";

/** Fixed read-only permission set for the bot (no tenant/staff/write scopes). */
const BOT_DIGEST_PERMISSIONS: readonly OpsPermission[] = [
  "ops:access",
  "platform:health",
  "platform:ai_usage",
  "feedback:view",
];

const ACTIVE_SUB_STATUSES = ["active", "trialing", "past_due"];

async function loadOldestOpenFeedback(): Promise<Date | null> {
  const [row] = await withServiceDb((db) =>
    db
      .select({ oldest: min(userFeedback.createdAt) })
      .from(userFeedback)
      .where(inArray(userFeedback.status, ["new", "triaged"])),
  );
  return row?.oldest ?? null;
}

async function loadActiveSubs(): Promise<number> {
  const [row] = await withServiceDb((db) =>
    db
      .select({ value: count() })
      .from(householdBilling)
      .where(inArray(householdBilling.subscriptionStatus, ACTIVE_SUB_STATUSES)),
  );
  return Number(row?.value ?? 0);
}

function settled<T>(p: Promise<T>): Promise<T | null> {
  return p.catch((err) => {
    console.error(
      "[ops/bot-digest] source failed",
      err instanceof Error ? err.name : "error",
    );
    return null;
  });
}

/**
 * What the public can use right now. Null when the platform settings could not
 * be read, so a bot never repeats a default as a fact.
 */
function readMarketingTruth(
  settingsLoaded: boolean,
  gtm: GtmPublicTruth | null,
) {
  if (!settingsLoaded) return null;
  const subscriptionsEnabled = isSubscriptionBillingEnabled();
  const price = (planId: "saas_pro" | "saas_family", locale: "en" | "de") =>
    gtm
      ? resolvePublicPriceLabel({ planId, locale, liveOffers: gtm.liveOffers })
      : null;
  return {
    subscriptionsEnabled,
    trialDays: getSaasTrialDays(),
    liveBankSyncPublic:
      liveConnectSecretsPresent("finapi") &&
      policyLiveConnectNewConnects("finapi") &&
      !finapiAccessHostIsSandbox(),
    // The soft flag alone defaults to on. Checkout also needs credentials.
    btcPayPublic: subscriptionsEnabled && isBtcpayConfigured(),
    soloDisplayEn: price("saas_pro", "en"),
    soloDisplayDe: price("saas_pro", "de"),
    familyDisplayEn: price("saas_family", "en"),
    familyDisplayDe: price("saas_family", "de"),
    activeCampaignSlugs: gtm?.activeCampaignSlugs ?? null,
  };
}

export async function buildBotDigest(now = new Date()): Promise<BotDigestV1> {
  await resolveStripeAccountMode();
  const settings = await settled(ensurePlatformRuntimeSettingsLoaded());
  const [
    cockpit,
    platform,
    act7,
    act30,
    oldestOpenAt,
    activeSubs,
    tickets,
    contracts,
    funnelWeeks,
    gtmTruth,
    umamiAttribution,
  ] = await Promise.all([
    settled(buildOpsCockpitReport(BOT_DIGEST_PERMISSIONS)),
    settled(buildOpsPlatformHealthReport()),
    settled(getMarketingActivationStats({ cohortDays: 7, now })),
    settled(getMarketingActivationStats({ cohortDays: 30, now })),
    settled(loadOldestOpenFeedback()),
    settled(loadActiveSubs()),
    settled(loadOpsSupportDigestCounts(now)),
    settled(loadOpsContractDigestCounts(now)),
    settled(loadProductFunnelWeeks(now)),
    settled(loadGtmPublicTruth()),
    settled(loadUmamiAttribution(28, now)),
  ]);

  return mapBotDigest({
    now,
    deploy: {
      sha: process.env.VERCEL_GIT_COMMIT_SHA ?? cockpit?.version,
      env: process.env.VERCEL_ENV,
      release: cockpit?.release,
    },
    platform: {
      status: cockpit?.overallStatus ?? platform?.overallStatus,
      db: platform?.db,
      migrationsOk: platform?.migrationsOk,
      envOk: platform?.envOk,
    },
    attention: (cockpit?.attention ?? []).filter((a) => a.severity !== "ok"),
    funnel: act30
      ? {
          cohortDays: act30.cohortDays,
          cohortTotal: act30.cohortTotal,
          onboardingCompleted: act30.onboardingCompleted,
          fullyActivated: act30.fullyActivated,
          firstNetWorth7d: funnelWeeks?.netWorth7d ?? null,
          firstSession7d: funnelWeeks?.firstSession7d ?? null,
        }
      : null,
    activation7: act7,
    activation30: act30,
    support: {
      contactOpen: cockpit?.feedback?.contactNew ?? 0,
      feedbackOpen: cockpit?.feedback?.totalOpen ?? 0,
      oldestOpenAt,
      ticketsDue: tickets?.due ?? 0,
      ticketsOpen: tickets?.open ?? 0,
      ticketsUrgent: tickets?.urgent ?? 0,
      ticketsPrivacy: tickets?.privacy ?? 0,
      ticketsOldestAt: tickets?.oldestUnansweredAt
        ? new Date(tickets.oldestUnansweredAt)
        : null,
      contractsPendingReview: contracts?.pendingReview ?? null,
      contractsSlaOverdue: contracts?.slaOverdue ?? null,
      contractsRefundDue: contracts?.refundDue ?? null,
    },
    // Credits are not EUR; cost stays null until a EUR source exists.
    ai: platform
      ? { messages: platform.aiUsage.messages, costEur: null }
      : null,
    billing: {
      stripeKey: stripeIdMode() === "sandbox" ? "sk_test_" : "sk_live_",
      activeSubs: activeSubs ?? 0,
    },
    marketing: {
      truth: readMarketingTruth(settings != null, gtmTruth),
      attribution28d: funnelWeeks?.attribution28d ?? null,
      topHelpPages28d: umamiAttribution?.topHelpPages ?? null,
    },
  });
}

type Outcome = "ok" | "unauthorized" | "rate_limited";

async function countSince(
  clientKey: string,
  since: Date,
  outcome?: Outcome,
): Promise<number> {
  const conds = [
    eq(auditLog.action, BOT_DIGEST_AUDIT_ACTION),
    eq(auditLog.entityType, `bot_digest:${clientKey}`),
    gte(auditLog.createdAt, since),
  ];
  if (outcome) conds.push(sql`${auditLog.metadata}->>'outcome' = ${outcome}`);
  const [row] = await withOwnerDb((db) =>
    db
      .select({ n: count() })
      .from(auditLog)
      .where(and(...conds)),
  );
  return Number(row?.n ?? 0);
}

/** True while the caller (keyed client hash) is under 30 calls / hour. */
export async function consumeBotDigestBudget(
  clientKey: string,
): Promise<boolean> {
  const since = new Date(Date.now() - BOT_DIGEST_RATE_LIMIT.windowMs);
  return (await countSince(clientKey, since)) < BOT_DIGEST_RATE_LIMIT.max;
}

/** Deletes bot-digest audit rows older than 24 h (L-61 M5 retention). */
export async function purgeBotDigestAudit(now = new Date()): Promise<void> {
  // Also run daily from /api/auth/sessions-cleanup-cron (L-61 M5b).
  const cutoff = new Date(now.getTime() - BOT_DIGEST_AUDIT_RETENTION_MS);
  await withOwnerDb((db) =>
    db
      .delete(auditLog)
      .where(
        and(
          eq(auditLog.action, BOT_DIGEST_AUDIT_ACTION),
          like(auditLog.entityType, "bot_digest:%"),
          lt(auditLog.createdAt, cutoff),
        ),
      ),
  );
}

/**
 * Audit row ops.bot_digest_read — keyed client hash + {outcome} only.
 * 429s are logged at most once per window per client (L-61 M5 cap).
 */
export async function recordBotDigestRead(
  clientKey: string,
  outcome: Outcome,
): Promise<void> {
  if (outcome === "rate_limited") {
    const since = new Date(Date.now() - BOT_DIGEST_RATE_LIMIT.windowMs);
    if ((await countSince(clientKey, since, "rate_limited")) > 0) return;
  }
  await withOwnerDb((db) =>
    db.insert(auditLog).values({
      userId: null,
      action: BOT_DIGEST_AUDIT_ACTION,
      entityType: `bot_digest:${clientKey}`,
      metadata: { outcome },
    }),
  );
  await purgeBotDigestAudit();
}

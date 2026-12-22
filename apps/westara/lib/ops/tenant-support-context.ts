import "server-only";

import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  like,
  max,
  or,
  sql,
} from "drizzle-orm";

import {
  emptyTaskCounts,
  parseAiUsageMetadata,
} from "@/lib/captain/ai/ai-usage-admin-shared";
import { tallyStaleAisHolenRemotes } from "@/lib/captain/bank-ais/bank-ais-holen-shared";
import { healAbandonedIncompleteAisConsents } from "@/lib/captain/bank-ais/bank-ais-incomplete-consent";
import {
  groupBankAisVendorGroups,
  hideSupersededBankAisVendorGroups,
  isBankAisConnectionStatus,
  parseBankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { summarizeAutopilotFunnelFromAuditCounts } from "@/lib/captain/budget/budget-rules-analytics-shared";
import { resolveGrokConnectionPath } from "@/lib/captain/integrations/grok-connection-path-shared";
import { getXaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration";
import { withCronTenantDb, withServiceDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import { bankAisConnections, budgetTransactions } from "@/lib/db/domain-schema";
import {
  auditLog,
  householdBilling,
  householdMembers,
  households,
} from "@/lib/db/schema";
import { getHouseholdRecentFeedback } from "@/lib/ops/feedback-inbox";
import {
  sanitizeSupportSignalMessage,
  summarizeAuditMetadata,
} from "@/lib/ops/operator-audit-shared";
import {
  buildOpsTenantConnectLogins,
  tallyOpsConnectKinds,
} from "@/lib/ops/ops-connect-activation-shared";
import {
  bucketOpsOpenBankingLastError,
  buildOpsOpenBankingCaptainPlaybook,
  classifyOpsOpenBankingAttention,
  pickOpsOpenBankingAttentionReason,
} from "@/lib/ops/ops-open-banking-attention-shared";
import {
  buildOpenBankingSupportSignal,
  buildOpsSupportChecklist,
  emptyOpsTenantOpenBankingSummary,
  estimateOnboardingStep,
  formatGrokPathSupportMessage,
  type OpsTenantGrokPathSummary,
  type OpsTenantOpenBankingSummary,
  type OpsTenantSupportContext,
  resolveOnboardingStepDisplay,
  resolveOwnerLastActive,
} from "@/lib/ops/tenant-support-context-shared";

const ACTIVITY_WINDOW_DAYS = 7;

/**
 * Safe support metadata for a household — audit_log counts and onboarding fields only.
 * Never queries holdings, budget, logbook row contents, or net-worth.
 */
export async function getOpsTenantSupportContext(
  householdId: string,
): Promise<OpsTenantSupportContext | null> {
  return withServiceDb(async (db) => {
    const [household] = await db
      .select({
        ownerId: households.ownerId,
      })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);

    if (!household) return null;

    const memberRows = await db
      .select({ userId: householdMembers.userId })
      .from(householdMembers)
      .where(eq(householdMembers.householdId, householdId));

    const memberIds = memberRows.map((row) => row.userId);
    if (!memberIds.includes(household.ownerId)) {
      memberIds.push(household.ownerId);
    }

    const since = new Date();
    since.setUTCDate(since.getUTCDate() - ACTIVITY_WINDOW_DAYS);
    since.setUTCHours(0, 0, 0, 0);

    const [
      ownerProfile,
      ownerUser,
      ownerBilling,
      ownerSettings,
      ownerAuditLastSeen,
      activityCounts,
      aiAuditRows,
      recentAuditRows,
      lastComped,
    ] = await Promise.all([
      db
        .select({
          displayName: profiles.displayName,
          onboardingCompletedAt: profiles.onboardingCompletedAt,
          onboardingLastStep: profiles.onboardingLastStep,
        })
        .from(profiles)
        .where(eq(profiles.id, household.ownerId))
        .limit(1),
      db
        .select({
          lastSeenAt: users.lastSeenAt,
          emailVerified: users.emailVerified,
        })
        .from(users)
        .where(eq(users.id, household.ownerId))
        .limit(1),
      db
        .select({
          planId: householdBilling.planId,
          billingMode: householdBilling.billingMode,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, householdId))
        .limit(1),
      db
        .select({
          captainFocus: userSettings.captainFocus,
          onboardingIntent: userSettings.onboardingIntent,
        })
        .from(userSettings)
        .where(eq(userSettings.userId, household.ownerId))
        .limit(1),
      db
        .select({ lastSeen: max(auditLog.createdAt) })
        .from(auditLog)
        .where(eq(auditLog.userId, household.ownerId)),
      memberIds.length > 0
        ? db
            .select({
              action: auditLog.action,
              eventCount: count(),
            })
            .from(auditLog)
            .where(
              and(
                inArray(auditLog.userId, memberIds),
                gte(auditLog.createdAt, since),
              ),
            )
            .groupBy(auditLog.action)
        : Promise.resolve([]),
      memberIds.length > 0
        ? db
            .select({
              action: auditLog.action,
              metadata: auditLog.metadata,
            })
            .from(auditLog)
            .where(
              and(
                inArray(auditLog.userId, memberIds),
                gte(auditLog.createdAt, since),
                inArray(auditLog.action, ["ai_chat", "ai_chat_failed"]),
              ),
            )
        : Promise.resolve([]),
      memberIds.length > 0
        ? db
            .select({
              action: auditLog.action,
              metadata: auditLog.metadata,
              createdAt: auditLog.createdAt,
            })
            .from(auditLog)
            .where(
              and(
                inArray(auditLog.userId, memberIds),
                gte(auditLog.createdAt, since),
                or(
                  eq(auditLog.action, "health.alert"),
                  sql`${auditLog.metadata}::text ilike '%error%'`,
                  sql`${auditLog.metadata}::text ilike '%fail%'`,
                ),
              ),
            )
            .orderBy(desc(auditLog.createdAt))
            .limit(5)
        : Promise.resolve([]),
      db
        .select({ createdAt: auditLog.createdAt })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.action, "ops.comped_grant"),
            eq(auditLog.entityId, householdId),
          ),
        )
        .orderBy(desc(auditLog.createdAt))
        .limit(1),
    ]);

    const profile = ownerProfile[0];
    const settings = ownerSettings[0];
    const onboardingCompleted = Boolean(profile?.onboardingCompletedAt);

    let logbookEvents = 0;
    let aiChatEvents = 0;
    let aiEstimatedCredits = 0;
    let aiFailures = 0;
    const aiByTask = emptyTaskCounts();
    const autopilotCounts = new Map<string, number>();
    let totalEvents = 0;
    for (const row of activityCounts) {
      const n = Number(row.eventCount);
      totalEvents += n;
      if (row.action.startsWith("logbook.")) logbookEvents += n;
      if (row.action === "ai_chat") aiChatEvents += n;
      if (row.action === "ai_chat_failed") aiFailures += n;
      if (row.action.startsWith("budget.rules.")) {
        autopilotCounts.set(row.action, n);
      }
    }

    for (const row of aiAuditRows) {
      if (row.action === "ai_chat_failed") continue;
      const parsed = parseAiUsageMetadata(row.metadata);
      aiEstimatedCredits += parsed.estimatedCredits;
      aiByTask[parsed.task] += 1;
    }

    const signals: OpsTenantSupportContext["signals"] = [];

    if (aiChatEvents > 0 || aiFailures > 0) {
      const taskSummary = Object.entries(aiByTask)
        .filter(([, count]) => count > 0)
        .map(([task, count]) => `${task}:${count}`)
        .join(" · ");
      signals.push({
        kind: "activity",
        message: `AI: ${aiChatEvents} call${aiChatEvents === 1 ? "" : "s"} · ${aiEstimatedCredits} billed credits${aiFailures > 0 ? ` · ${aiFailures} failure${aiFailures === 1 ? "" : "s"}` : ""}${taskSummary ? ` (${taskSummary})` : ""}`,
        at: null,
      });
    }

    const autopilot = summarizeAutopilotFunnelFromAuditCounts(autopilotCounts);
    if (autopilot.message) {
      signals.push({
        kind: "activity",
        message: autopilot.message,
        at: null,
      });
    }

    if (logbookEvents > 0) {
      signals.push({
        kind: "activity",
        message: `${logbookEvents} logbook event${logbookEvents === 1 ? "" : "s"} in the last ${ACTIVITY_WINDOW_DAYS} days`,
        at: null,
      });
    } else if (onboardingCompleted) {
      signals.push({
        kind: "activity",
        message: `No logbook activity in the last ${ACTIVITY_WINDOW_DAYS} days`,
        at: null,
      });
    }

    for (const row of recentAuditRows) {
      const { record } = summarizeAuditMetadata(row.metadata);
      const message =
        sanitizeSupportSignalMessage(record.message) ??
        sanitizeSupportSignalMessage(record.error) ??
        sanitizeSupportSignalMessage(record.reason);
      if (message) {
        signals.push({
          kind: "error_hint",
          message: `${row.action}: ${message}`,
          at: row.createdAt.toISOString(),
        });
      }
    }

    if (lastComped[0]) {
      signals.push({
        kind: "billing",
        message: "Complimentary plan last granted by operator",
        at: lastComped[0].createdAt.toISOString(),
      });
    }

    const estimatedOnboardingStep = estimateOnboardingStep({
      completed: onboardingCompleted,
      displayName: profile?.displayName ?? "",
      captainFocus: settings?.captainFocus ?? "unified",
      onboardingIntent: settings?.onboardingIntent ?? null,
    });

    const lastActive = resolveOwnerLastActive({
      explicitLastSeenAt: ownerUser[0]?.lastSeenAt?.toISOString() ?? null,
      auditLogLastSeenAt:
        ownerAuditLastSeen[0]?.lastSeen?.toISOString() ?? null,
    });

    const onboardingStepDisplay = resolveOnboardingStepDisplay({
      persistedStep: profile?.onboardingLastStep ?? null,
      estimatedStep: estimatedOnboardingStep,
      completed: onboardingCompleted,
    });

    const recentFeedback = await getHouseholdRecentFeedback(memberIds, 3);

    // FORCE RLS: read under owner tenant session — status counts only (no IBAN/amounts)
    const openBanking = await loadOpenBankingSummaryForUser(household.ownerId);
    const aisSignal = openBanking
      ? buildOpenBankingSupportSignal(openBanking)
      : null;
    if (aisSignal) signals.push(aisSignal);

    let grokPath: OpsTenantGrokPathSummary | null = null;
    try {
      const xai = await getXaiIntegrationStatus(household.ownerId);
      const path = resolveGrokConnectionPath({
        configured: xai.configured,
        keySource: xai.keySource,
        grokIncludedWithPlan: xai.grokIncludedWithPlan,
        platformGrokEnabled: xai.platformGrokEnabled,
        hasUserApiKey: xai.hasUserApiKey,
        planId: xai.planId,
      });
      grokPath = {
        kind: path.kind,
        path: path.path,
        whoPays: path.whoPays,
        live: path.live,
        planIncludesGrok: path.planIncludesGrok,
        platformGrokEnabled: path.platformGrokEnabled,
        hasUserApiKey: xai.hasUserApiKey,
      };
      signals.unshift({
        kind: path.live ? "activity" : "error_hint",
        message: formatGrokPathSupportMessage(grokPath),
        at: null,
      });
    } catch {
      // Support sheet still works without Grok status
    }

    const emailVerified = Boolean(ownerUser[0]?.emailVerified);
    const planId = ownerBilling[0]?.planId ?? null;
    const billingMode = ownerBilling[0]?.billingMode ?? null;
    const openFeedbackCount = recentFeedback.filter(
      (item) => item.status === "new" || item.status === "triaged",
    ).length;

    const checklist = buildOpsSupportChecklist({
      emailVerified,
      onboardingComplete: onboardingCompleted,
      onboardingStep: onboardingStepDisplay.step,
      planId,
      billingMode,
      grokPath,
      openBanking,
      openFeedbackCount,
      lastSeenAt: lastActive.at,
    });

    return {
      ownerLastSeenAt: lastActive.at,
      ownerLastActiveSource: lastActive.source,
      emailVerified,
      onboardingStatus: onboardingCompleted ? "complete" : "in_progress",
      onboardingCompletedAt:
        profile?.onboardingCompletedAt?.toISOString() ?? null,
      onboardingStep: onboardingStepDisplay.step,
      onboardingStepSource: onboardingStepDisplay.source,
      estimatedOnboardingStep,
      captainFocus: settings?.captainFocus ?? null,
      onboardingIntent: settings?.onboardingIntent ?? null,
      planId,
      billingMode,
      recentActivity: {
        windowDays: ACTIVITY_WINDOW_DAYS,
        logbookEvents,
        aiChatEvents,
        aiEstimatedCredits,
        aiByTask,
        aiFailures,
        totalEvents,
      },
      openBanking,
      grokPath,
      signals,
      recentFeedback,
      lastCompedGrantAt: lastComped[0]?.createdAt.toISOString() ?? null,
      checklist,
    };
  });
}

async function loadOpenBankingSummaryForUser(
  ownerUserId: string,
): Promise<OpsTenantOpenBankingSummary | null> {
  try {
    await healAbandonedIncompleteAisConsents({
      userIds: [ownerUserId],
    }).catch(() => 0);
    return await withCronTenantDb(ownerUserId, async (db) => {
      const rows = await db
        .select({
          id: bankAisConnections.id,
          status: bankAisConnections.status,
          lastSyncedAt: bankAisConnections.lastSyncedAt,
          accessExpiresAt: bankAisConnections.accessExpiresAt,
          lastError: bankAisConnections.lastError,
          vendorConnectionId: bankAisConnections.vendorConnectionId,
          requisitionId: bankAisConnections.requisitionId,
          accountId: bankAisConnections.accountId,
          providerAccountId: bankAisConnections.providerAccountId,
          updatedAt: bankAisConnections.updatedAt,
          remoteKind: bankAisConnections.remoteKind,
          remoteDisplayName: bankAisConnections.remoteDisplayName,
          institutionId: bankAisConnections.institutionId,
          institutionName: bankAisConnections.institutionName,
        })
        .from(bankAisConnections)
        .where(eq(bankAisConnections.userId, ownerUserId))
        .limit(50);

      if (rows.length === 0) {
        return emptyOpsTenantOpenBankingSummary();
      }

      let linkedCount = 0;
      let expiredCount = 0;
      let errorCount = 0;
      let pendingCount = 0;
      let revokedCount = 0;
      let reauthSoonCount = 0;
      let incompleteCount = 0;
      let addScopeMissCount = 0;
      let lastSyncedAt: string | null = null;
      let errorBucket: ReturnType<typeof bucketOpsOpenBankingLastError> = null;
      const now = new Date();

      for (const row of rows) {
        const accessExpiresAt = row.accessExpiresAt?.toISOString() ?? null;
        const lastSyncedIso = row.lastSyncedAt?.toISOString() ?? null;
        const reason = classifyOpsOpenBankingAttention(
          {
            userId: ownerUserId,
            status: row.status,
            accessExpiresAt,
            lastSyncedAt: lastSyncedIso,
            lastError: row.lastError,
            vendorConnectionId: row.vendorConnectionId,
            accountId: row.accountId,
            providerAccountId: row.providerAccountId,
            updatedAt: row.updatedAt,
          },
          now,
        );
        if (reason === "consent_incomplete") incompleteCount++;
        else if (reason === "add_scope_miss") {
          addScopeMissCount++;
          if (row.status === "linked") linkedCount++;
        } else if (reason === "expired" || row.status === "expired") {
          expiredCount++;
        } else if (row.status === "linked") linkedCount++;
        else if (row.status === "error") errorCount++;
        else if (row.status === "pending") pendingCount++;
        else if (row.status === "revoked") revokedCount++;
        if (reason === "reauth_soon") reauthSoonCount++;
        if (reason === "error" && !errorBucket) {
          errorBucket = bucketOpsOpenBankingLastError(row.lastError);
        }
        if (reason === "consent_incomplete" && !errorBucket) {
          errorBucket = "consent_incomplete";
        }
        if (reason === "add_scope_miss" && !errorBucket) {
          errorBucket = "add_scope";
        }
        if (row.lastSyncedAt) {
          const iso = row.lastSyncedAt.toISOString();
          if (!lastSyncedAt || iso > lastSyncedAt) lastSyncedAt = iso;
        }
      }

      const linkedForStale = rows.filter((row) => row.status === "linked");
      const hostIds = [
        ...new Set(
          linkedForStale
            .map((row) => row.accountId)
            .filter((id): id is string => Boolean(id?.trim())),
        ),
      ];
      const latestByAccount = new Map<string, string>();
      if (hostIds.length > 0) {
        const latestRows = await db
          .select({
            accountId: budgetTransactions.accountId,
            latest: max(budgetTransactions.date),
          })
          .from(budgetTransactions)
          .where(
            and(
              inArray(budgetTransactions.accountId, hostIds),
              like(budgetTransactions.importHash, "bankais:%"),
            ),
          )
          .groupBy(budgetTransactions.accountId);
        for (const latest of latestRows) {
          if (latest.accountId && latest.latest) {
            latestByAccount.set(latest.accountId, String(latest.latest));
          }
        }
      }
      const staleBookingCount = tallyStaleAisHolenRemotes(
        linkedForStale.map((row) => ({
          userId: ownerUserId,
          accountId: row.accountId,
          remoteKind: row.remoteKind,
          lastSyncedAt: row.lastSyncedAt,
        })),
        latestByAccount,
        now,
      ).total;

      const primaryReason = pickOpsOpenBankingAttentionReason({
        errorCount,
        expiredCount,
        incompleteCount,
        reauthSoonCount,
        staleBookingCount,
        addScopeMissCount,
      });
      const playbook = buildOpsOpenBankingCaptainPlaybook({
        primaryReason,
        errorCount,
        expiredCount,
        incompleteCount,
        reauthSoonCount,
        staleBookingCount,
        addScopeMissCount,
        linkedCount,
        errorBucket,
      });

      const grouped = hideSupersededBankAisVendorGroups(
        groupBankAisVendorGroups(
          rows.flatMap((row) => {
            if (!isBankAisConnectionStatus(row.status)) return [];
            return [
              {
                id: row.id,
                vendorConnectionId: row.vendorConnectionId,
                requisitionId: row.requisitionId,
                institutionId: row.institutionId,
                institutionName: row.institutionName,
                status: row.status,
                lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
                remoteDisplayName: row.remoteDisplayName,
                remoteKind: parseBankAisRemoteKind(row.remoteKind),
              },
            ];
          }),
        ),
      );

      return {
        connectionCount: rows.length,
        linkedCount,
        expiredCount,
        errorCount,
        pendingCount,
        revokedCount,
        reauthSoonCount,
        lastSyncedAt,
        incompleteCount,
        addScopeMissCount,
        staleBookingCount,
        loginCount: grouped.length,
        kindCounts: tallyOpsConnectKinds(rows),
        logins: buildOpsTenantConnectLogins(grouped),
        primaryReason,
        errorBucket,
        playbook,
      };
    });
  } catch {
    // Table missing on pre-migration envs — support context still loads
    return null;
  }
}

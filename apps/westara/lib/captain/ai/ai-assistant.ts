import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, or, sql } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import type {
  AiChatMessage,
  AiConversationContextCache,
  AiConversationSummary,
} from "@/lib/captain/ai/ai-assistant-shared";
import {
  AI_MAX_MESSAGE_CHARS,
  AI_MAX_MESSAGES_PER_REQUEST,
  AI_MAX_TOTAL_CHARS,
} from "@/lib/captain/ai/ai-assistant-shared";
import {
  type AiChatAuditInput,
  aiTaskCheckedCredits,
  buildAiChatAuditMetadata,
} from "@/lib/captain/ai/ai-billing-shared";
import {
  AI_BYOK_HOUSEHOLD_SCOPE,
  AI_BYOK_HOUSEHOLD_SCOPE_MESSAGE,
  chooseXaiKeyForScope,
  type XaiKeyChoice,
} from "@/lib/captain/ai/ai-key-scope-shared";
import {
  type AiMonthlyUsageStatus,
  buildAiMonthlyUsageStatus,
  sumAuditCredits,
} from "@/lib/captain/ai/ai-monthly-credits-shared";
import {
  type AiPoolMembershipWindow,
  sumHouseholdPoolCredits,
} from "@/lib/captain/ai/ai-pool-membership-shared";
import { aiTaskFeatureGate } from "@/lib/captain/ai/ai-task-registry-shared";
import type { AiUsageTask } from "@/lib/captain/ai/ai-usage-shared";
import { isSaasGrokIncludedPlan } from "@/lib/captain/integrations/grok-plan-shared";
import { isPlatformGrokEnabled } from "@/lib/captain/integrations/grok-platform-shared";
import {
  normalizeXaiModelId,
  XAI_DAILY_MESSAGE_LIMIT,
  XAI_DEFAULT_MODEL_ID,
  type XaiErrorKind,
  type XaiModelId,
} from "@/lib/captain/integrations/xai-integration-shared";
import { getXaiIntegrationSettings } from "@/lib/captain/profile/user-settings";
import {
  type CaptainDb,
  withServiceDb,
  withServiceDbTransaction,
  withUserDb,
} from "@/lib/db";
import {
  aiConversations,
  auditLog,
  householdMembers,
  householdMembershipHistory,
} from "@/lib/db/domain-schema";
import { isSaaS, isSovereign } from "@/lib/deployment/mode";
import { EntitlementError } from "@/lib/entitlements/access";
import {
  type AiMonthlyQuotaScope,
  aiMonthlyPeriodStart,
  aiMonthlyQuotaScope,
  aiMonthlyResetAt,
  canConsumeSnapshotQuota,
  type EntitlementSnapshot,
  getQuotaLimit,
} from "@/lib/entitlements/catalog-shared";
import {
  assertPrimaryHouseholdAiMonthlyBudget,
  assertPrimaryHouseholdFeature,
  resolveDataScopeHouseholdEntitlements,
} from "@/lib/entitlements/enforce";
import { aiMonthlyLimitFallbackMessage } from "@/lib/entitlements/error-payload-shared";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import { policyPlatformGrokEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

export type { AiUsageTask };
export { isPlatformGrokEnabled };

const DAILY_MESSAGE_LIMIT = XAI_DAILY_MESSAGE_LIMIT;

export {
  AI_MAX_MESSAGE_CHARS,
  AI_MAX_MESSAGES_PER_REQUEST,
  AI_MAX_TOTAL_CHARS,
};

type StoredMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  householdScope?: boolean;
};

function toSummary(row: {
  id: string;
  title: string | null;
  messages: unknown;
  updatedAt: Date;
  systemContext?: string | null;
  contextFingerprint?: string | null;
  contextMode?: string | null;
  contextYear?: number | null;
  contextMonth?: number | null;
}): AiConversationSummary {
  const messages = (
    Array.isArray(row.messages) ? row.messages : []
  ) as StoredMessage[];
  return {
    id: row.id,
    title: row.title,
    messages: messages.map((m) => ({
      role: m.role,
      content: m.content,
      createdAt: m.createdAt ?? new Date().toISOString(),
      ...(typeof m.householdScope === "boolean"
        ? { householdScope: m.householdScope }
        : {}),
    })),
    updatedAt: row.updatedAt.toISOString(),
    contextCache:
      row.systemContext && row.contextFingerprint && row.contextMode
        ? {
            systemContext: row.systemContext,
            contextFingerprint: row.contextFingerprint,
            contextMode: row.contextMode,
            contextYear: row.contextYear ?? null,
            contextMonth: row.contextMonth ?? null,
          }
        : null,
  };
}

export async function getActiveConversation(
  userId: string,
): Promise<AiConversationSummary | null> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        id: aiConversations.id,
        title: aiConversations.title,
        messages: aiConversations.messages,
        updatedAt: aiConversations.updatedAt,
        systemContext: aiConversations.systemContext,
        contextFingerprint: aiConversations.contextFingerprint,
        contextMode: aiConversations.contextMode,
        contextYear: aiConversations.contextYear,
        contextMonth: aiConversations.contextMonth,
      })
      .from(aiConversations)
      .where(eq(aiConversations.userId, userId))
      .orderBy(desc(aiConversations.updatedAt))
      .limit(1);

    return row ? toSummary(row) : null;
  });
}

function startOfUtcDay(): Date {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

async function sumUserAiCreditsSince(
  db: CaptainDb,
  userId: string,
  since: Date,
): Promise<number> {
  const rows = await db
    .select({ metadata: auditLog.metadata })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.userId, userId),
        eq(auditLog.action, "ai_chat"),
        gte(auditLog.createdAt, since),
      ),
    );
  return sumAuditCredits(rows);
}

/**
 * Open memberships plus closed windows. A leave keeps the window so a charge
 * from that stint still belongs to this pool.
 */
async function loadHouseholdMembershipWindows(
  db: CaptainDb,
  householdId: string,
): Promise<AiPoolMembershipWindow[]> {
  const openRows = await db
    .select({
      userId: householdMembers.userId,
      joinedAt: householdMembers.joinedAt,
    })
    .from(householdMembers)
    .where(eq(householdMembers.householdId, householdId));
  const closedRows = await db
    .select({
      userId: householdMembershipHistory.userId,
      joinedAt: householdMembershipHistory.joinedAt,
      leftAt: householdMembershipHistory.leftAt,
    })
    .from(householdMembershipHistory)
    .where(eq(householdMembershipHistory.householdId, householdId));
  return [
    ...openRows.map((row) => ({
      userId: row.userId,
      joinedAt: row.joinedAt,
      leftAt: null,
    })),
    ...closedRows,
  ];
}

/**
 * Rows stamped with `metadata.householdId` count for that household even
 * after the member left. Unstamped legacy rows count only inside a
 * membership window, so a mid-month join does not pull in earlier usage
 * and a mid-month leave does not give the pool those credits back.
 */
async function sumHouseholdAiCreditsSince(
  db: CaptainDb,
  householdId: string,
  since: Date,
): Promise<number> {
  const rows = await db
    .select({
      userId: auditLog.userId,
      createdAt: auditLog.createdAt,
      metadata: auditLog.metadata,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.action, "ai_chat"),
        gte(auditLog.createdAt, since),
        or(
          sql`${auditLog.metadata}->>'householdId' = ${householdId}`,
          and(
            sql`(${auditLog.metadata}->>'householdId') is null`,
            sql`${auditLog.userId} in (
              select ${householdMembers.userId} from ${householdMembers}
              where ${householdMembers.householdId} = ${householdId}
              union
              select ${householdMembershipHistory.userId} from ${householdMembershipHistory}
              where ${householdMembershipHistory.householdId} = ${householdId}
            )`,
          ),
        ),
      ),
    );
  const windows = await loadHouseholdMembershipWindows(db, householdId);
  return sumHouseholdPoolCredits(
    rows.map((row) => ({
      userId: row.userId ?? "",
      createdAt: row.createdAt,
      metadata: row.metadata,
    })),
    householdId,
    windows,
  );
}

export async function getAiDailyCreditsUsage(userId: string): Promise<number> {
  return withUserDb(userId, (db) =>
    sumUserAiCreditsSince(db, userId, startOfUtcDay()),
  );
}

export async function getAiMonthlyCreditsUsage(
  userId: string,
): Promise<number> {
  return withUserDb(userId, (db) =>
    sumUserAiCreditsSince(db, userId, aiMonthlyPeriodStart()),
  );
}

/**
 * Family shared pool: `ai_chat` credits charged to the household this
 * calendar month (UTC). Service DB — spans members' rows.
 */
export async function getHouseholdAiMonthlyCreditsUsage(
  householdId: string,
): Promise<number> {
  return withServiceDb((db) =>
    sumHouseholdAiCreditsSince(db, householdId, aiMonthlyPeriodStart()),
  );
}

/** Monthly credits used for the given quota scope (Family pool vs one user). */
export async function getAiMonthlyCreditsUsageForScope(
  userId: string,
  scope: AiMonthlyQuotaScope,
  householdId: string,
): Promise<number> {
  return scope === "household"
    ? getHouseholdAiMonthlyCreditsUsage(householdId)
    : getAiMonthlyCreditsUsage(userId);
}

/**
 * Monthly KI credit meter for the UI (SaaS only). Same household resolution
 * and scope as the budget gate, so every Family member sees the shared pool.
 */
export async function getAiMonthlyUsageStatus(
  userId: string,
): Promise<AiMonthlyUsageStatus | null> {
  if (!isSaaS()) return null;
  const resolved = await resolveDataScopeHouseholdEntitlements(userId);
  if (!resolved) return null;
  const { household, snapshot } = resolved;
  const scope = aiMonthlyQuotaScope(snapshot);
  const used = await getAiMonthlyCreditsUsageForScope(
    userId,
    scope,
    household.id,
  );
  return buildAiMonthlyUsageStatus({
    scope,
    used,
    limit: getQuotaLimit(snapshot, "max_ai_messages_month"),
    resetsAt: aiMonthlyResetAt(),
  });
}

/** @deprecated Prefer getAiDailyCreditsUsage — quota is credit-weighted. */
export async function getAiDailyUsage(userId: string): Promise<number> {
  return getAiDailyCreditsUsage(userId);
}

/** @deprecated Prefer getAiMonthlyCreditsUsage — quota is credit-weighted. */
export async function getAiMonthlyUsage(userId: string): Promise<number> {
  return getAiMonthlyCreditsUsage(userId);
}

/**
 * Limit check for one user action (no reservation — parallel callers can all
 * pass). Prefer {@link reserveAiTaskBudget}. Returns the checked credits —
 * exactly what {@link recordAiChatUsage} bills (one billed row per action).
 */
export async function assertAiTaskBudget(
  userId: string,
  task: AiUsageTask,
): Promise<number> {
  const credits = aiTaskCheckedCredits(task);
  const feature = aiTaskFeatureGate(task);

  if (isSaaS()) {
    await assertPrimaryHouseholdFeature(userId, feature);
    // Inclusive: allowed while used + cost <= limit. Solo/trial: per user;
    // Family: shared household pool across all members.
    await assertPrimaryHouseholdAiMonthlyBudget(userId, credits, (scope, hh) =>
      getAiMonthlyCreditsUsageForScope(userId, scope, hh),
    );
    return credits;
  }

  const dailyCredits = await getAiDailyCreditsUsage(userId);
  if (dailyCredits + credits > DAILY_MESSAGE_LIMIT) {
    throw new Error(
      `Daily AI limit reached (${DAILY_MESSAGE_LIMIT} credits). Resets at midnight UTC.`,
    );
  }
  return credits;
}

/** @deprecated Use assertAiTaskBudget(userId, task) for weighted quotas. */
export async function assertAiDailyBudget(userId: string): Promise<void> {
  await assertAiTaskBudget(userId, "chat");
}

export type AiChatUsageMetadata = AiChatAuditInput & {
  model: string;
  task: AiUsageTask;
};

/**
 * Credits of one user action, charged up front by {@link reserveAiTaskBudget}.
 * The first `recordUsage` settles the reserved row (success or soft-fail);
 * later calls add 0-credit rows. `release` refunds only while unsettled.
 */
export type AiTaskReservation = {
  readonly task: AiUsageTask;
  readonly checkedCredits: number;
  recordUsage(metadata: AiChatUsageMetadata): Promise<void>;
  release(): Promise<void>;
};

async function lockAiCreditsScope(db: CaptainDb, key: string): Promise<void> {
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`ai-credits:${key}`}))`,
  );
}

const AI_MONTHLY_QUOTA = "max_ai_messages_month" as const;

function assertLockedAiMonthlyAllowance(
  snapshot: EntitlementSnapshot,
  scope: AiMonthlyQuotaScope,
  used: number,
  cost: number,
): void {
  if (canConsumeSnapshotQuota(snapshot, AI_MONTHLY_QUOTA, used, cost)) return;
  const resetsAt = aiMonthlyResetAt();
  throw new EntitlementError(
    "AI_MONTHLY_LIMIT_REACHED",
    aiMonthlyLimitFallbackMessage(scope, resetsAt),
    { quota: AI_MONTHLY_QUOTA, scope, resetsAt: resetsAt.toISOString() },
  );
}

function pendingOperationMetadata(
  value: unknown,
  operationKey: string,
): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const metadata = value as Record<string, unknown>;
  if (metadata.idempotencyKey !== operationKey) return null;
  if (metadata.reservation !== "pending") return null;
  return metadata;
}

/**
 * Race-safe budget gate: under an advisory lock on the quota scope (user, or
 * household for the Family pool) re-checks usage and inserts the billed
 * `ai_chat` row before the model call. Parallel actions serialize here.
 *
 * Household and plan reads happen before the transaction. The owner pool is
 * small; a second checkout while this transaction is open deadlocks the pool
 * and a failed rollback then hides the original error. A caller-supplied
 * operation key reuses that call's still-pending row instead of reserving
 * again.
 */
export async function reserveAiTaskBudget(
  userId: string,
  task: AiUsageTask,
  operationKey?: string,
): Promise<AiTaskReservation> {
  const credits = aiTaskCheckedCredits(task);
  let householdId: string | null = null;
  let scope: AiMonthlyQuotaScope | null = null;
  let snapshot: EntitlementSnapshot | null = null;
  if (isSaaS()) {
    await assertPrimaryHouseholdFeature(userId, aiTaskFeatureGate(task));
    const resolved = await resolveDataScopeHouseholdEntitlements(userId);
    if (!resolved) {
      throw new EntitlementError(
        "QUOTA_EXCEEDED",
        "Complete household setup to use this feature.",
        { quota: AI_MONTHLY_QUOTA },
      );
    }
    const limit = getQuotaLimit(resolved.snapshot, AI_MONTHLY_QUOTA);
    if (limit === 0) {
      throw new EntitlementError(
        "QUOTA_EXCEEDED",
        `Plan limit reached for ${AI_MONTHLY_QUOTA} (0/0)`,
        { quota: AI_MONTHLY_QUOTA },
      );
    }
    snapshot = resolved.snapshot;
    scope = aiMonthlyQuotaScope(resolved.snapshot);
    if (scope === "household") householdId = resolved.household.id;
  }

  const stableKey = operationKey?.trim() || null;
  const { auditId, pendingMetadata } = await withServiceDbTransaction(
    async (tx) => {
      const lockKey =
        scope === "household" && householdId
          ? `household:${householdId}`
          : `user:${userId}`;
      await lockAiCreditsScope(tx, lockKey);
      const windowStart =
        snapshot && scope ? aiMonthlyPeriodStart() : startOfUtcDay();
      if (stableKey) {
        const existing = await tx
          .select({
            id: auditLog.id,
            metadata: auditLog.metadata,
            createdAt: auditLog.createdAt,
          })
          .from(auditLog)
          .where(
            and(
              eq(auditLog.userId, userId),
              eq(auditLog.action, "ai_chat"),
              sql`${auditLog.metadata}->>'idempotencyKey' = ${stableKey}`,
              sql`${auditLog.metadata}->>'reservation' = 'pending'`,
              sql`${auditLog.createdAt} >= ${windowStart}`,
            ),
          );
        const reused = existing
          .map((row) => ({
            id: row.id,
            createdAt: row.createdAt,
            metadata: pendingOperationMetadata(row.metadata, stableKey),
          }))
          .find(
            (row) =>
              row.metadata != null &&
              row.createdAt.getTime() >= windowStart.getTime(),
          );
        if (reused?.metadata) {
          return { auditId: reused.id, pendingMetadata: reused.metadata };
        }
      }
      // Plan/quota snapshot was resolved before the lock to avoid a second
      // pool checkout (deadlock). Re-check allowance under the lock; a
      // same-connection entitlements read is a follow-up (card …zhE4ykk).
      if (snapshot && scope) {
        const since = aiMonthlyPeriodStart();
        const used =
          scope === "household" && householdId
            ? await sumHouseholdAiCreditsSince(tx, householdId, since)
            : await sumUserAiCreditsSince(tx, userId, since);
        assertLockedAiMonthlyAllowance(snapshot, scope, used, credits);
      } else {
        const daily = await sumUserAiCreditsSince(tx, userId, startOfUtcDay());
        if (daily + credits > DAILY_MESSAGE_LIMIT) {
          throw new Error(
            `Daily AI limit reached (${DAILY_MESSAGE_LIMIT} credits). Resets at midnight UTC.`,
          );
        }
      }

      // Each paid action gets its own pending row unless the caller passes
      // the same operation key. Reuse of a recent row for the same user+task
      // was removed: concurrent calls shared one audit id so B.release()
      // could refund A.settle().
      const metadata: Record<string, unknown> = {
        ...buildAiChatAuditMetadata({ task }),
        reservation: "pending",
        idempotencyKey: stableKey ?? randomUUID(),
      };
      if (householdId) metadata.householdId = householdId;
      const [row] = await tx
        .insert(auditLog)
        .values({
          userId,
          action: "ai_chat",
          entityType: "ai_conversations",
          metadata,
        })
        .returning({ id: auditLog.id });
      return { auditId: row.id, pendingMetadata: metadata };
    },
  );

  let settled = false;
  const updateReserved = (metadata: Record<string, unknown>) =>
    withUserDb(userId, async (db) => {
      await db
        .update(auditLog)
        .set({ metadata })
        .where(
          and(
            eq(auditLog.id, auditId),
            eq(auditLog.userId, userId),
            sql`${auditLog.metadata}->>'reservation' = 'pending'`,
          ),
        );
    });

  return {
    task,
    checkedCredits: credits,
    async recordUsage(usage) {
      if (settled) {
        await recordAiChatUsage(userId, { ...usage, task, billed: false });
        return;
      }
      settled = true;
      const metadata: Record<string, unknown> = {
        ...buildAiChatAuditMetadata({ ...usage, task, billed: true }),
        reservation: "settled",
      };
      if (pendingMetadata.householdId) {
        metadata.householdId = pendingMetadata.householdId;
      }
      await updateReserved(metadata);
    },
    async release() {
      if (settled) return;
      settled = true;
      await updateReserved({
        ...pendingMetadata,
        billedCredits: 0,
        reservation: "released",
      });
    },
  };
}

/**
 * Records one `ai_chat` row. Bills `billedCredits` = the fixed task weight
 * that {@link assertAiTaskBudget} checked (or 0 when `billed: false` for an
 * extra per-call row of an already billed action). Never the model estimate.
 */
export async function recordAiChatUsage(
  userId: string,
  metadata?: AiChatUsageMetadata,
): Promise<void> {
  const auditMetadata = buildAiChatAuditMetadata(metadata);
  if (isSaaS() && typeof auditMetadata.householdId !== "string") {
    const resolved = await resolveDataScopeHouseholdEntitlements(userId);
    if (resolved && aiMonthlyQuotaScope(resolved.snapshot) === "household") {
      auditMetadata.householdId = resolved.household.id;
    }
  }

  await withUserDb(userId, async (db) => {
    await db.insert(auditLog).values({
      userId,
      action: "ai_chat",
      entityType: "ai_conversations",
      metadata: auditMetadata,
    });
  });
}

export type AiChatFailureMetadata = {
  task: AiUsageTask;
  model?: string;
  errorKind: XaiErrorKind;
  keySource?: "user" | "env";
};

export async function recordAiChatFailure(
  userId: string,
  metadata: AiChatFailureMetadata,
): Promise<void> {
  const model = metadata.model?.trim() || "unknown";
  const auditMetadata: Record<string, unknown> = {
    provider: "xai",
    ok: false,
    task: metadata.task,
    model,
    errorKind: metadata.errorKind,
  };
  if (metadata.keySource) auditMetadata.keySource = metadata.keySource;

  await withUserDb(userId, async (db) => {
    await db.insert(auditLog).values({
      userId,
      action: "ai_chat_failed",
      entityType: "ai_conversations",
      metadata: auditMetadata,
    });
  });
}

export async function saveAiConversationContextCache(
  userId: string,
  conversationId: string | undefined,
  cache: AiConversationContextCache,
): Promise<void> {
  if (!conversationId) return;

  await withUserDb(userId, async (db) => {
    await db
      .update(aiConversations)
      .set({
        systemContext: cache.systemContext,
        contextFingerprint: cache.contextFingerprint,
        contextMode: cache.contextMode,
        contextYear: cache.contextYear,
        contextMonth: cache.contextMonth,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(aiConversations.id, conversationId),
          eq(aiConversations.userId, userId),
        ),
      );
  });
}

export async function saveAiConversation(
  userId: string,
  messages: AiChatMessage[],
  conversationId?: string,
): Promise<string> {
  const title =
    messages.find((m) => m.role === "user")?.content.slice(0, 80) ?? "AI chat";

  return withUserDb(userId, async (db) => {
    if (conversationId) {
      await db
        .update(aiConversations)
        .set({
          messages,
          title,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(aiConversations.id, conversationId),
            eq(aiConversations.userId, userId),
          ),
        );
      return conversationId;
    }

    const [row] = await db
      .insert(aiConversations)
      .values({
        userId,
        title,
        messages,
        updatedAt: new Date(),
      })
      .returning({ id: aiConversations.id });

    return row.id;
  });
}

export async function clearAiConversation(userId: string): Promise<void> {
  await withUserDb(userId, async (db) => {
    await db.delete(aiConversations).where(eq(aiConversations.userId, userId));
  });
}

/** Env-only deployment model (ignores Ops platform routing). */
export function getDeploymentXaiModelId(): string {
  const raw = process.env.XAI_MODEL?.trim() || XAI_DEFAULT_MODEL_ID;
  return normalizeXaiModelId(raw);
}

/**
 * Effective deployment default — Ops platform routing overrides XAI_MODEL when set.
 */
export async function getEffectiveDeploymentXaiModelId(): Promise<string> {
  const { getPlatformAiRouting } = await import(
    "@/lib/ops/platform-ai-routing"
  );
  const { resolvePlatformSlotModelId } = await import(
    "@/lib/ops/platform-ai-routing-shared"
  );
  const routing = await getPlatformAiRouting();
  return resolvePlatformSlotModelId(
    "default",
    routing,
    process.env.XAI_MODEL?.trim() || null,
  );
}

/** @deprecated Use resolveXaiModelId(userId) for per-captain model selection. */
export function getXaiModelId(): string {
  return getDeploymentXaiModelId();
}

export async function resolveXaiModelId(userId: string): Promise<string> {
  const { getPlatformAiRouting } = await import(
    "@/lib/ops/platform-ai-routing"
  );
  const { normalizeWithAliases, resolvePlatformSlotModelId } = await import(
    "@/lib/ops/platform-ai-routing-shared"
  );

  const [{ modelOverride }, routing] = await Promise.all([
    getXaiIntegrationSettings(userId),
    getPlatformAiRouting(),
  ]);
  if (modelOverride) {
    return normalizeWithAliases(modelOverride, routing.aliases);
  }
  return resolvePlatformSlotModelId(
    "chat",
    routing,
    process.env.XAI_MODEL?.trim() || null,
  );
}

function deploymentXaiApiKey(): string | null {
  if (isSovereign()) return null;
  const key = process.env.XAI_API_KEY?.trim();
  return key || null;
}

export function isXaiEnvConfigured(): boolean {
  return Boolean(deploymentXaiApiKey());
}

/** @deprecated Use isXaiConfiguredForUser(userId) */
export function isXaiConfigured(): boolean {
  return isXaiEnvConfigured();
}

async function canUsePlatformGrokKey(userId: string): Promise<boolean> {
  if (isSovereign()) return false;
  if (!deploymentXaiApiKey()) return false;

  return withPlatformPolicy(async () => {
    if (!policyPlatformGrokEnabled()) return false;
    const entitlements = await getEntitlementsForUser(userId);
    if (!entitlements) return false;
    return isSaasGrokIncludedPlan(
      entitlements.planId,
      entitlements.billingMode,
    );
  });
}

/**
 * Own data only: may return "user" (BYOK). For prompts that can include other
 * household members' data use resolveXaiKeyForScope instead.
 */
export async function resolveXaiKeySource(
  userId: string,
): Promise<"user" | "env" | "none"> {
  if (isSovereign()) return "none";
  const { apiKey } = await getXaiIntegrationSettings(userId);
  if (apiKey) return "user";
  if (await canUsePlatformGrokKey(userId)) return "env";
  return "none";
}

/** Own data only — true also when only BYOK is set. See resolveXaiKeyForScope. */
export async function isXaiConfiguredForUser(userId: string): Promise<boolean> {
  return (await resolveXaiKeySource(userId)) !== "none";
}

/**
 * Own data only: returns the member's BYOK key first. For prompts that can
 * include other household members' data use requireXaiApiKeyForScope.
 */
export async function requireXaiApiKey(userId: string): Promise<string> {
  if (isSovereign()) {
    throw new Error(noXaiKeyMessage());
  }
  const { apiKey } = await getXaiIntegrationSettings(userId);
  if (apiKey) return apiKey;

  if (await canUsePlatformGrokKey(userId)) {
    const deploymentKey = deploymentXaiApiKey();
    if (deploymentKey) return deploymentKey;
  }

  const entitlements = await getEntitlementsForUser(userId);
  if (
    entitlements &&
    isSaasGrokIncludedPlan(entitlements.planId, entitlements.billingMode)
  ) {
    throw new Error(
      "Grok is included with your plan — open Integrations → AI for status. No personal xAI API key required.",
    );
  }

  throw new Error(noXaiKeyMessage());
}

/**
 * No-key message. Self-hosted has no Cloud plan, so it never mentions Pro.
 * Keeps "No xAI API key configured" so classifyXaiErrorMessage yields no_key.
 */
export function noXaiKeyMessage(): string {
  return isSovereign()
    ? "No xAI API key configured. Built-in AI is turned off on self-hosted installs – connect your own AI client via MCP instead."
    : "No xAI API key configured. Upgrade to Pro for included Grok, or check status under Integrations → AI.";
}

/**
 * Key for a prompt whose context may include other people's data.
 * BYOK only when the scope is the actor's own data; otherwise the platform
 * key (when the plan allows it) or no key (P0, BYOK own-data only).
 */
export async function resolveXaiKeyForScope(
  userId: string,
  options: { includesOtherMembers: boolean },
): Promise<XaiKeyChoice> {
  if (isSovereign()) return { kind: "none", reason: "no_key" };
  const { apiKey } = await getXaiIntegrationSettings(userId);
  const ownScopeWithByok = Boolean(apiKey) && !options.includesOtherMembers;
  const platformAllowed = ownScopeWithByok
    ? false
    : await canUsePlatformGrokKey(userId);
  return chooseXaiKeyForScope({
    byokKey: apiKey,
    platformAllowed,
    platformKey: deploymentXaiApiKey(),
    includesOtherMembers: options.includesOtherMembers,
  });
}

/**
 * Scope-aware requireXaiApiKey. Throws DomainError(AI_BYOK_HOUSEHOLD_SCOPE,
 * 409) when only the member's own key exists and the scope includes other
 * people's data; otherwise the usual no-key errors.
 */
export async function requireXaiApiKeyForScope(
  userId: string,
  options: { includesOtherMembers: boolean },
): Promise<{ apiKey: string; source: "user" | "env" }> {
  const choice = await resolveXaiKeyForScope(userId, options);
  if (choice.kind !== "none") {
    return { apiKey: choice.apiKey, source: choice.kind };
  }
  if (choice.reason === "byok_household_scope") {
    throw new DomainError(AI_BYOK_HOUSEHOLD_SCOPE, {
      httpStatus: 409,
      message: AI_BYOK_HOUSEHOLD_SCOPE_MESSAGE,
    });
  }
  // No usable key: reuse the plan-aware no-key errors (never returns BYOK here,
  // because the BYOK case was handled above).
  await requireXaiApiKey(userId);
  throw new Error(noXaiKeyMessage());
}

/**
 * Platform `XAI_API_KEY` only — never a personal (BYOK) key. For automatic
 * AI that runs without a tap (Übersicht fact phrasing, P3): null when the
 * platform key is not available to this user's plan.
 */
export async function requirePlatformXaiApiKey(
  userId: string,
): Promise<string | null> {
  if (!(await canUsePlatformGrokKey(userId))) return null;
  return deploymentXaiApiKey();
}

export type { XaiModelId };

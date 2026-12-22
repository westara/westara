import "server-only";

import { generateText, Output } from "ai";
import { and, eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import {
  recordAiChatFailure,
  recordAiChatUsage,
  requirePlatformXaiApiKey,
} from "@/lib/captain/ai/ai-assistant";
import { skipAutomaticAiInsights } from "@/lib/captain/ai/ai-auto-insights-gate";
import {
  aiTaskMaxOutputTokens,
  resolveAiTaskModel,
} from "@/lib/captain/ai/ai-task-registry";
import { redactXaiOutbound } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  buildAiFailureRecord,
  buildAiUsageRecord,
} from "@/lib/captain/ai/ai-usage-telemetry";
import {
  type OverviewPhrasingItem,
  type OverviewPhrasingLocale,
  overviewPhrasingSystemPrompt,
  overviewPhrasingUserPrompt,
} from "@/lib/captain/ai/overview-insights-prompt-shared";
import { overviewFactHash } from "@/lib/captain/ai/overview-insights-shared";
import { validateOverviewPhrase } from "@/lib/captain/ai/overview-insights-validate-shared";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { buildXaiProviderOptions } from "@/lib/captain/integrations/xai-integration-shared";
import { withUserDb } from "@/lib/db";
import { aiInsightsCache } from "@/lib/db/domain-schema";
import {
  type EntitlementSnapshot,
  hasFeatureAccess,
} from "@/lib/entitlements/catalog-shared";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import { logger } from "@/lib/logger";
import { getPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings";
import { isOverviewInsightsPhrasingOn } from "@/lib/ops/platform-runtime-settings-shared";

/**
 * Optional automatic phrasing of Übersicht facts (P3 §6). Templates always
 * render first; this only ever upgrades the next visit.
 *
 * Hard cap: at most one model call per user + scope per 24 h, also after
 * errors. The attempt time is the `ai_insights_cache.created_at` of the
 * `overview:<scope>` row, claimed in the database *before* the call by a
 * conditional upsert — not in memory, not on the client.
 */

export const OVERVIEW_PHRASING_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Fixed period columns: one row per user + scope. */
const OVERVIEW_CACHE_YEAR = 0;
const OVERVIEW_CACHE_MONTH = 0;

export function overviewPhrasingCacheScope(scopeKey: string): string {
  return `overview:${scopeKey}`;
}

export function overviewPhrasingFingerprint(
  factIds: readonly string[],
  locale: string,
): string {
  return overviewFactHash(`${[...factIds].sort().join(",")}|${locale}`);
}

type OverviewPhrasingCache = {
  kind: "overview_phrasing";
  status: "pending" | "ok" | "failed";
  items: { id: string; text: string }[];
};

export type OverviewPhrasingGateInput = {
  actorUserId: string;
  locale: string;
  entitlements: EntitlementSnapshot | null;
  filterUserIds: readonly string[];
};

/**
 * All gates for automatic phrasing: Ops switch on, DE/EN, plan has
 * `ai_insights`, platform key available (never BYOK), and nobody in the view
 * objected (P2). Any error → false.
 */
export async function overviewPhrasingAllowed(
  input: OverviewPhrasingGateInput,
): Promise<boolean> {
  try {
    const settings = await getPlatformRuntimeSettings();
    if (!isOverviewInsightsPhrasingOn(settings.flags)) return false;
    if (input.locale !== "de" && input.locale !== "en") return false;
    if (!input.entitlements) return false;
    if (!hasFeatureAccess(input.entitlements, "ai_insights")) return false;
    if (!(await requirePlatformXaiApiKey(input.actorUserId))) return false;
    if (
      await skipAutomaticAiInsights({
        actorUserId: input.actorUserId,
        filterUserIds: input.filterUserIds,
      })
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Run-time re-check for the deferred attempt (after the response): the Ops
 * switch may have been turned off or the plan downgraded since render. Read
 * fresh, before the cap claim, so a stopped feature never spends the window.
 */
async function overviewPhrasingStillOn(
  userId: string,
  locale: string,
): Promise<boolean> {
  try {
    if (locale !== "de" && locale !== "en") return false;
    const settings = await getPlatformRuntimeSettings();
    if (!isOverviewInsightsPhrasingOn(settings.flags)) return false;
    const entitlements = await getEntitlementsForUser(userId);
    if (!entitlements) return false;
    return hasFeatureAccess(entitlements, "ai_insights");
  } catch {
    return false;
  }
}

function parseCache(raw: unknown): OverviewPhrasingCache | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<OverviewPhrasingCache>;
  if (value.kind !== "overview_phrasing") return null;
  const items = Array.isArray(value.items)
    ? value.items.filter(
        (item): item is { id: string; text: string } =>
          !!item &&
          typeof item.id === "string" &&
          typeof item.text === "string",
      )
    : [];
  return {
    kind: "overview_phrasing",
    status: value.status ?? "failed",
    items,
  };
}

/**
 * Phrased text for the current facts, only when the stored fingerprint
 * matches (same fact ids + locale) and the row is younger than 24 h. Every
 * item is validated again before it is shown.
 */
export async function readOverviewPhrasing(input: {
  userId: string;
  scopeKey: string;
  fingerprint: string;
  items: readonly OverviewPhrasingItem[];
  nowMs?: number;
}): Promise<{ phrased: Record<string, string> | null; attemptFresh: boolean }> {
  const nowMs = input.nowMs ?? Date.now();
  const row = await withUserDb(input.userId, async (db) => {
    const [found] = await db
      .select({
        dataFingerprint: aiInsightsCache.dataFingerprint,
        result: aiInsightsCache.result,
        createdAt: aiInsightsCache.createdAt,
      })
      .from(aiInsightsCache)
      .where(
        and(
          eq(aiInsightsCache.userId, input.userId),
          eq(aiInsightsCache.scope, overviewPhrasingCacheScope(input.scopeKey)),
          eq(aiInsightsCache.year, OVERVIEW_CACHE_YEAR),
          eq(aiInsightsCache.month, OVERVIEW_CACHE_MONTH),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) return { phrased: null, attemptFresh: false };
  const attemptFresh =
    nowMs - row.createdAt.getTime() < OVERVIEW_PHRASING_WINDOW_MS;
  if (!attemptFresh || row.dataFingerprint !== input.fingerprint) {
    return { phrased: null, attemptFresh };
  }
  const cache = parseCache(row.result);
  if (cache?.status !== "ok") return { phrased: null, attemptFresh };
  const byId = new Map(input.items.map((item) => [item.id, item]));
  const phrased: Record<string, string> = {};
  for (const item of cache.items) {
    const source = byId.get(item.id);
    if (!source) continue;
    const checked = validateOverviewPhrase(item.text, [source.number]);
    if (checked.ok) phrased[item.id] = checked.text;
  }
  return {
    phrased: Object.keys(phrased).length > 0 ? phrased : null,
    attemptFresh,
  };
}

/**
 * Claim the one attempt for this window. Inserts or takes over the row only
 * when the previous attempt is older than 24 h; returns false otherwise (a
 * second tab, device or request within the window makes no call).
 */
export async function claimOverviewPhrasingAttempt(input: {
  userId: string;
  scopeKey: string;
  fingerprint: string;
  now?: Date;
}): Promise<boolean> {
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - OVERVIEW_PHRASING_WINDOW_MS);
  const pending: OverviewPhrasingCache = {
    kind: "overview_phrasing",
    status: "pending",
    items: [],
  };
  const claimed = await withUserDb(input.userId, async (db) =>
    db
      .insert(aiInsightsCache)
      .values({
        userId: input.userId,
        scope: overviewPhrasingCacheScope(input.scopeKey),
        year: OVERVIEW_CACHE_YEAR,
        month: OVERVIEW_CACHE_MONTH,
        dataFingerprint: input.fingerprint,
        result: pending,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: [
          aiInsightsCache.userId,
          aiInsightsCache.scope,
          aiInsightsCache.year,
          aiInsightsCache.month,
        ],
        set: {
          dataFingerprint: input.fingerprint,
          result: pending,
          createdAt: now,
        },
        setWhere: sql`${aiInsightsCache.createdAt} < ${cutoff}`,
      })
      .returning({ id: aiInsightsCache.id }),
  );
  return claimed.length > 0;
}

async function storeOverviewPhrasing(
  userId: string,
  scopeKey: string,
  result: OverviewPhrasingCache,
): Promise<void> {
  // Keep created_at: it is the attempt time the 24 h cap counts from.
  await withUserDb(userId, async (db) => {
    await db
      .update(aiInsightsCache)
      .set({ result })
      .where(
        and(
          eq(aiInsightsCache.userId, userId),
          eq(aiInsightsCache.scope, overviewPhrasingCacheScope(scopeKey)),
          eq(aiInsightsCache.year, OVERVIEW_CACHE_YEAR),
          eq(aiInsightsCache.month, OVERVIEW_CACHE_MONTH),
        ),
      );
  });
}

const phrasingOutputSchema = z.object({
  items: z.array(z.object({ id: z.string(), text: z.string() })).max(3),
});

/**
 * One capped attempt: claim → call (platform key only) → validate → store.
 * Usage is recorded for Ops cost with 0 user credits (task weight 0,
 * `billed: false`). Errors are stored as `failed`; the cap still holds.
 */
export async function runOverviewPhrasing(input: {
  userId: string;
  scopeKey: string;
  locale: OverviewPhrasingLocale;
  fingerprint: string;
  items: readonly OverviewPhrasingItem[];
  /** Book owners in the view; the P2 objection gate is re-checked here. */
  filterUserIds: readonly string[];
}): Promise<"skipped" | "ok" | "failed"> {
  if (input.items.length === 0) return "skipped";
  // Runs after the response: re-check Ops switch + plan, then the household
  // switch + objections, all before the claim.
  if (!(await overviewPhrasingStillOn(input.userId, input.locale))) {
    return "skipped";
  }
  // (skipAutomaticAiInsights calls skipHouseholdAutomaticAi first).
  if (
    await skipAutomaticAiInsights({
      actorUserId: input.userId,
      filterUserIds: input.filterUserIds,
    })
  ) {
    return "skipped";
  }
  const claimed = await claimOverviewPhrasingAttempt({
    userId: input.userId,
    scopeKey: input.scopeKey,
    fingerprint: input.fingerprint,
  });
  if (!claimed) return "skipped";

  let modelId = "unknown";
  try {
    const apiKey = await requirePlatformXaiApiKey(input.userId);
    if (!apiKey) {
      await storeOverviewPhrasing(input.userId, input.scopeKey, {
        kind: "overview_phrasing",
        status: "failed",
        items: [],
      });
      return "failed";
    }
    const taskModel = await resolveAiTaskModel(
      input.userId,
      "overview_insights",
    );
    modelId = taskModel.modelId;
    const xai = createCaptainXaiProvider(apiKey);
    const system = overviewPhrasingSystemPrompt(input.locale);
    const prompt = overviewPhrasingUserPrompt(input.items, input.locale);
    const startedAt = Date.now();
    const result = await generateText({
      model: xai(modelId),
      ...redactXaiOutbound({ system, prompt }),
      output: Output.object({ schema: phrasingOutputSchema }),
      maxOutputTokens: aiTaskMaxOutputTokens("overview_insights"),
      providerOptions: buildXaiProviderOptions(
        modelId,
        taskModel.reasoningEffort ?? null,
      ),
    });
    const byId = new Map(input.items.map((item) => [item.id, item]));
    const items: { id: string; text: string }[] = [];
    for (const item of result.output?.items ?? []) {
      const source = byId.get(item.id);
      if (!source) continue;
      const checked = validateOverviewPhrase(item.text, [source.number]);
      if (checked.ok) items.push({ id: item.id, text: checked.text });
    }
    await storeOverviewPhrasing(input.userId, input.scopeKey, {
      kind: "overview_phrasing",
      status: items.length > 0 ? "ok" : "failed",
      items,
    });
    await recordAiChatUsage(
      input.userId,
      buildAiUsageRecord({
        task: "overview_insights",
        model: modelId,
        startedAt,
        usage: result.usage,
        contextChars: system.length + prompt.length,
        keySource: "env",
        billed: false,
      }),
    ).catch(() => undefined);
    return items.length > 0 ? "ok" : "failed";
  } catch (error) {
    logger.error("overview_insights.phrasing_failed", { userId: input.userId });
    await storeOverviewPhrasing(input.userId, input.scopeKey, {
      kind: "overview_phrasing",
      status: "failed",
      items: [],
    }).catch(() => undefined);
    try {
      await recordAiChatFailure(
        input.userId,
        buildAiFailureRecord({
          task: "overview_insights",
          model: modelId,
          error,
          keySource: "env",
        }),
      );
    } catch {
      // Telemetry only; the cap row is already stored as failed.
    }
    return "failed";
  }
}

/**
 * Schedule one capped attempt after the response (Next 16 `after()`), so the
 * page never waits for the model. Local `next dev` may never fire `after()`,
 * so development runs it on the same process without awaiting.
 */
export function scheduleOverviewPhrasing(
  input: Parameters<typeof runOverviewPhrasing>[0],
): void {
  const run = () =>
    runOverviewPhrasing(input).catch(() => {
      logger.error("overview_insights.phrasing_schedule_failed", {
        userId: input.userId,
      });
    });
  if (process.env.NODE_ENV === "development") {
    void run();
    return;
  }
  after(run);
}

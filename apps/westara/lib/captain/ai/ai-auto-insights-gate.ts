import "server-only";

import { inArray } from "drizzle-orm";
import {
  AI_AUTO_INSIGHTS_SKIP_EVENT,
  type AutoInsightsGateScope,
  autoInsightsScopeUserIds,
  shouldSkipAutoInsights,
} from "@/lib/captain/ai/ai-auto-insights-gate-shared";
import { skipHouseholdAutomaticAi } from "@/lib/captain/ai/household-ai-auto";
import { withOwnerDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";
import { isSovereign } from "@/lib/deployment/mode";
import { logger } from "@/lib/logger";

/**
 * Gate for automatic AI insights (Übersicht card phrasing, P3).
 *
 * Returns true (skip the model, keep the template text) when the household
 * Ops switch is on, the actor objected, or any member in `filterUserIds`
 * objected. Other members' flags are read with the owner connection (RLS
 * would hide them), selecting only `user_id` + `ai_auto_insights_off`.
 * Fails closed: any read error skips.
 */
export async function skipAutomaticAiInsights(
  scope: AutoInsightsGateScope,
): Promise<boolean> {
  if (isSovereign()) return true;
  const { actorUserId } = scope;
  // Household Ops switch wins; it already fails closed and logs its own skip.
  if (await skipHouseholdAutomaticAi(actorUserId)) return true;

  const ids = autoInsightsScopeUserIds(scope);
  let flags: Record<string, boolean>;
  try {
    const rows = await withOwnerDb((db) =>
      db
        .select({
          userId: userSettings.userId,
          off: userSettings.aiAutoInsightsOff,
        })
        .from(userSettings)
        .where(inArray(userSettings.userId, ids)),
    );
    flags = Object.fromEntries(rows.map((row) => [row.userId, row.off]));
  } catch {
    logger.error("ai_auto_insights.read_failed", { userId: actorUserId });
    return true;
  }

  const skip = shouldSkipAutoInsights({
    householdDisabled: false,
    flags,
    filterUserIds: scope.filterUserIds,
    actorUserId,
  });
  if (skip) logger.info(AI_AUTO_INSIGHTS_SKIP_EVENT, { userId: actorUserId });
  return skip;
}

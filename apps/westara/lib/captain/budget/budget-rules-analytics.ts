import "server-only";

/**
 * Autopilot funnel analytics (logs + audit_log + optional PostHog).
 *
 * Events:
 * - `budget.rules.suggest_shown` — suggestions returned to client
 * - `budget.rules.suggest_accepted` — user accepted create/update rules
 */

import { forwardStructuredAnalyticsEvent } from "@/lib/analytics/structured-events";
import { withUserDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export {
  BUDGET_RULES_FUNNEL_AUDIT_ACTIONS,
  summarizeAutopilotFunnelFromAuditCounts,
} from "@/lib/captain/budget/budget-rules-analytics-shared";

export type BudgetRulesAnalyticsEvent =
  | "budget.rules.suggest_shown"
  | "budget.rules.suggest_accepted";

export type BudgetRulesAnalyticsPayload = {
  userId: string;
  source?: "import_batch" | "history";
  suggestionCount?: number;
  selectedCount?: number;
  createdCount?: number;
  updatedCount?: number;
  appliedCount?: number;
  grokSuggestionsUsed?: boolean;
  sourceTransactionCount?: number;
  coveragePct?: number | null;
  projectedCoveragePct?: number | null;
};

export async function logBudgetRulesAnalytics(
  event: BudgetRulesAnalyticsEvent,
  payload: BudgetRulesAnalyticsPayload,
): Promise<void> {
  const props = {
    userId: payload.userId,
    source: payload.source,
    suggestionCount: payload.suggestionCount,
    selectedCount: payload.selectedCount,
    createdCount: payload.createdCount,
    updatedCount: payload.updatedCount,
    appliedCount: payload.appliedCount,
    grokSuggestionsUsed: payload.grokSuggestionsUsed,
    sourceTransactionCount: payload.sourceTransactionCount,
    coveragePct: payload.coveragePct,
    projectedCoveragePct: payload.projectedCoveragePct,
  };
  logger.info(event, props);
  forwardStructuredAnalyticsEvent(event, props);

  // Durable funnel signal for ops tenant support (no PII beyond counts).
  try {
    await withUserDb(payload.userId, async (db) => {
      await db.insert(auditLog).values({
        userId: payload.userId,
        action: event,
        entityType: "budget_rules",
        metadata: {
          source: props.source,
          suggestionCount: props.suggestionCount,
          selectedCount: props.selectedCount,
          createdCount: props.createdCount,
          updatedCount: props.updatedCount,
          appliedCount: props.appliedCount,
          grokSuggestionsUsed: props.grokSuggestionsUsed,
          sourceTransactionCount: props.sourceTransactionCount,
          coveragePct: props.coveragePct,
          projectedCoveragePct: props.projectedCoveragePct,
        },
      });
    });
  } catch (err) {
    logger.error("budget.rules.analytics_audit_failed", {
      userId: payload.userId,
      event,
      message: err instanceof Error ? err.message : "unknown",
    });
  }
}

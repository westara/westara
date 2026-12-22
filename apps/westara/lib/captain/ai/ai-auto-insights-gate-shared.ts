/**
 * Pure rule for the automatic-AI-insights gate (P2, Art. 21 GDPR).
 *
 * Skip the model when the household Ops switch is on, when the actor switched
 * automatic insights off, or when *any* member whose data is in the current
 * view switched them off (Tom's objection also covers his rows in Mara's
 * "Alle" view). A missing flag means "not objected".
 */

/** `audit_log.action` for every self-service change (metadata `{ off }`). */
export const AI_AUTO_INSIGHTS_OBJECTION_AUDIT_ACTION =
  "ai_auto_insights_objection" as const;

/** One info line per skipped model call. */
export const AI_AUTO_INSIGHTS_SKIP_EVENT = "skipped: ai_auto_insights_off";

export type AutoInsightsGateScope = {
  actorUserId: string;
  /** Members whose data is in the current view (Me: actor only; All: everyone). */
  filterUserIds: readonly string[];
};

export function shouldSkipAutoInsights(input: {
  householdDisabled: boolean;
  flags: Readonly<Record<string, boolean>>;
  filterUserIds: readonly string[];
  actorUserId: string;
}): boolean {
  if (input.householdDisabled) return true;
  if (input.flags[input.actorUserId] === true) return true;
  return input.filterUserIds.some((id) => input.flags[id] === true);
}

/** Actor first, then members in scope; no duplicates, no blanks. */
export function autoInsightsScopeUserIds(
  scope: AutoInsightsGateScope,
): string[] {
  const ids = [scope.actorUserId, ...scope.filterUserIds].filter(
    (id) => typeof id === "string" && id.trim() !== "",
  );
  return [...new Set(ids)];
}

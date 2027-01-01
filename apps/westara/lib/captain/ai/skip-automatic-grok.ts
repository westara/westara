import "server-only";

import { skipAutomaticAiInsights } from "@/lib/captain/ai/ai-auto-insights-gate";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

/**
 * One guard for every automatic (not user-asked) Grok call.
 *
 * Delegates to `skipAutomaticAiInsights`: household Ops switch, the actor's
 * own opt-out, and any member whose data is in view. Returns true when the
 * caller must skip the model and keep its local result.
 *
 * `includesOtherMembers` says whether the prompt can carry anyone else's data.
 * False: the view is the actor only. True: the view is the members the
 * person chip resolves to (default all). Fails closed: a scope read error skips.
 */
export async function skipAutomaticGrok(input: {
  actorUserId: string;
  includesOtherMembers: boolean;
  personFilter?: HouseholdPersonFilter;
}): Promise<boolean> {
  const { actorUserId } = input;
  let filterUserIds: string[] = [actorUserId];
  if (input.includesOtherMembers) {
    try {
      const scope = await resolveHouseholdLedgerScope(
        actorUserId,
        input.personFilter ?? { kind: "all" },
      );
      filterUserIds = scope.filterUserIds;
    } catch {
      logger.error("skip_automatic_grok.scope_failed", { userId: actorUserId });
      return true;
    }
  }
  return skipAutomaticAiInsights({ actorUserId, filterUserIds });
}

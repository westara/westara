import "server-only";

import {
  type AiScope,
  aiScopeFromLedgerSnapshot,
  normalizeAiScopeLocale,
} from "@/lib/captain/ai/ai-scope-shared";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/**
 * Resolve Ask Westara scope from the household ledger helper.
 * Never import household data-scope or remap to the owner user id.
 */
export async function resolveAiScope(
  actorUserId: string,
  locale?: string | null,
  filter: HouseholdPersonFilter = { kind: "me" },
): Promise<AiScope> {
  const ledger = await resolveHouseholdLedgerScope(actorUserId, filter);
  return aiScopeFromLedgerSnapshot(ledger, normalizeAiScopeLocale(locale));
}

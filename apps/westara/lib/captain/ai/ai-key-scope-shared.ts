/**
 * xAI key choice by data scope — pure, client-safe (no server imports).
 *
 * Rule (P0, BYOK Family): a member's own xAI key (BYOK) is only ever used for
 * that member's own data. When the prompt context includes another household
 * member's data, use the platform key (DPA with Westara) or make no model call.
 */

export type XaiKeyChoice =
  | { kind: "user" | "env"; apiKey: string }
  | { kind: "none"; reason: "no_key" | "byok_household_scope" };

/** Machine code thrown when a multi-member scope would need the member's BYOK key. */
export const AI_BYOK_HOUSEHOLD_SCOPE = "AI_BYOK_HOUSEHOLD_SCOPE" as const;

/** English transport message (UI shows localized grokErrors.byokHouseholdScope). */
export const AI_BYOK_HOUSEHOLD_SCOPE_MESSAGE =
  "Your own xAI key is only used for data you manage yourself. This request includes other people's data.";

/**
 * True when the scope reads data of anyone other than the actor.
 * Fail-closed: an unknown actor with a non-empty scope counts as multi-member.
 */
export function scopeIncludesOtherMembers(input: {
  actorUserId: string;
  filterUserIds: readonly string[] | null | undefined;
}): boolean {
  const ids = input.filterUserIds ?? [];
  if (!input.actorUserId) return ids.length > 0;
  return ids.some((id) => id !== input.actorUserId);
}

/**
 * Account labels whose rows can carry another person's data even though they
 * sit under the actor's own `user_id` (joint account, partner's account the
 * actor tracks). `unassigned` / `mine` count as own data.
 */
export const SHARED_ACCOUNT_ATTRIBUTIONS = ["joint", "partner"] as const;

export function isSharedAccountAttribution(
  attribution: string | null | undefined,
): boolean {
  return (SHARED_ACCOUNT_ATTRIBUTIONS as readonly string[]).includes(
    attribution ?? "",
  );
}

/**
 * Scope marker state of the stored Ask thread. Since P0 every stored message
 * carries an explicit `householdScope` boolean.
 * - `none`: no stored thread (or empty)
 * - `household`: some turn included other people's data (sticky)
 * - `unmarked`: some message has no marker (thread from before P0)
 * - `own`: every message is explicitly own-scope
 */
export type StoredThreadScope = "none" | "own" | "household" | "unmarked";

export function storedThreadScope(
  messages: readonly { householdScope?: boolean }[] | null | undefined,
): StoredThreadScope {
  const list = messages ?? [];
  if (list.length === 0) return "none";
  if (list.some((m) => m.householdScope === true)) return "household";
  if (list.some((m) => typeof m.householdScope !== "boolean")) {
    return "unmarked";
  }
  return "own";
}

/**
 * Does the Ask thread history force household scope (never the own key)?
 * - Marked household → yes.
 * - No stored thread, but the request resends earlier assistant turns
 *   (row deleted while a session was open) → yes, fail closed (S2-1).
 * - Unmarked pre-P0 thread → only if the actor currently shares a household
 *   with another member or has a joint/partner account (S2-2); Solo users
 *   without such accounts stay own scope instead of hitting 409s.
 * `actorHasOtherPeople` is called only for unmarked threads.
 */
export async function threadHistoryRequiresHouseholdScope(input: {
  thread: StoredThreadScope;
  requestHasPriorAssistantTurns: boolean;
  actorHasOtherPeople: () => Promise<boolean>;
}): Promise<boolean> {
  switch (input.thread) {
    case "household":
      return true;
    case "own":
      return false;
    case "none":
      return input.requestHasPriorAssistantTurns;
    case "unmarked":
      return input.actorHasOtherPeople();
  }
}

/**
 * Pick the xAI key for a request.
 * - Own-only scope: BYOK → platform → none(no_key) (unchanged behaviour).
 * - Multi-member scope: platform (if allowed) → none. BYOK is never chosen.
 */
export function chooseXaiKeyForScope(input: {
  byokKey: string | null | undefined;
  platformAllowed: boolean;
  platformKey: string | null | undefined;
  includesOtherMembers: boolean;
}): XaiKeyChoice {
  const byokKey = input.byokKey?.trim() || null;
  const platformKey = input.platformAllowed
    ? input.platformKey?.trim() || null
    : null;

  if (!input.includesOtherMembers) {
    if (byokKey) return { kind: "user", apiKey: byokKey };
    if (platformKey) return { kind: "env", apiKey: platformKey };
    return { kind: "none", reason: "no_key" };
  }

  if (platformKey) return { kind: "env", apiKey: platformKey };
  return {
    kind: "none",
    reason: byokKey ? "byok_household_scope" : "no_key",
  };
}

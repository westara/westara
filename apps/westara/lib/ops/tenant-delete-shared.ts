/**
 * Pure helpers for Ops tenant deletion — confirmations and safety gates.
 * Client-safe (no server-only).
 */

/** Operators must type this exact phrase to confirm irreversible delete. */
export const OPS_TENANT_DELETE_CONFIRM_PHRASE = "DELETE";

export type OpsTenantDeleteOwnerBlockCode =
  | "SELF_DELETE"
  | "STAFF_OWNER"
  | "OTHER_OWNED_HOUSEHOLDS";

export type OpsTenantDeleteOwnerDecision =
  | { ok: true }
  | {
      ok: false;
      code: OpsTenantDeleteOwnerBlockCode;
      message: string;
    };

export function normalizeOpsEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailsMatchForTenantDelete(
  expected: string,
  provided: string,
): boolean {
  return normalizeOpsEmail(expected) === normalizeOpsEmail(provided);
}

export function phraseMatchesForTenantDelete(provided: string): boolean {
  return provided.trim() === OPS_TENANT_DELETE_CONFIRM_PHRASE;
}

/**
 * Whether the owner user account may be permanently deleted after the
 * household is removed. Pure — call sites supply staff + ownership facts.
 */
export function evaluateOwnerAccountDeleteGuards(input: {
  actorUserId: string;
  ownerUserId: string;
  ownerIsStaff: boolean;
  otherOwnedHouseholdCount: number;
}): OpsTenantDeleteOwnerDecision {
  if (input.actorUserId === input.ownerUserId) {
    return {
      ok: false,
      code: "SELF_DELETE",
      message:
        "You cannot delete your own account from Ops. Use a different super_admin.",
    };
  }
  if (input.ownerIsStaff) {
    return {
      ok: false,
      code: "STAFF_OWNER",
      message:
        "Owner has an active staff role. Revoke staff access first, then retry.",
    };
  }
  if (input.otherOwnedHouseholdCount > 0) {
    return {
      ok: false,
      code: "OTHER_OWNED_HOUSEHOLDS",
      message: `Owner still owns ${input.otherOwnedHouseholdCount} other household${input.otherOwnedHouseholdCount === 1 ? "" : "s"}. Delete those first, or uncheck “also delete owner account”.`,
    };
  }
  return { ok: true };
}

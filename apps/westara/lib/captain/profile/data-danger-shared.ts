/**
 * Client-safe confirm phrases + eligibility for Profile / Household danger actions.
 */

/** Type-to-confirm for budget + actuals wipe. */
export const CLEAR_BUDGET_CONFIRM_PHRASE = "CLEAR BUDGET";

/** Type-to-confirm for depot / logbook / holdings wipe. */
export const CLEAR_PORTFOLIO_CONFIRM_PHRASE = "CLEAR PORTFOLIO";

/** Type-to-confirm for full Westara account deletion (same as Ops). */
export const DELETE_ACCOUNT_CONFIRM_PHRASE = "DELETE";

export function phraseMatchesClearBudget(provided: string): boolean {
  return provided.trim() === CLEAR_BUDGET_CONFIRM_PHRASE;
}

export function phraseMatchesClearPortfolio(provided: string): boolean {
  return provided.trim() === CLEAR_PORTFOLIO_CONFIRM_PHRASE;
}

export function phraseMatchesDeleteAccount(provided: string): boolean {
  return provided.trim() === DELETE_ACCOUNT_CONFIRM_PHRASE;
}

/**
 * Owner may disband a household from Haushalt settings only when there is
 * real collaboration to end (other members or open invites). Pure solo
 * households should use Profile → clear data / delete account instead.
 */
export function shouldShowHouseholdDisband(input: {
  isOwner: boolean;
  memberCount: number;
  pendingInviteCount: number;
}): boolean {
  if (!input.isOwner) return false;
  return input.memberCount > 1 || input.pendingInviteCount > 0;
}

/**
 * Profile budget/portfolio wipes only apply to the actor’s own user_id rows.
 * Invited members view the owner’s data scope — they must not get a false
 * “cleared” success for shared numbers.
 */
export function canActorClearOwnCaptainData(input: {
  isInvitedMember: boolean;
}): boolean {
  return !input.isInvitedMember;
}

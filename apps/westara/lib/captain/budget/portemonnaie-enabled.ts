/**
 * The Portemonnaie experience is on for every household.
 * It does not read PORTEMONNAIE_COMING_ENABLED or the QA household list.
 * Ops synthetic seeds use opsQaSeedHouseholdAllowlist() on their own.
 */

import "server-only";

import type { CaptainDb } from "@/lib/db";

export async function isPortemonnaieEnabledForUser(
  _userId: string | null | undefined,
): Promise<boolean> {
  return true;
}

/** Same answer, on the caller's transaction. No extra query. */
export async function isPortemonnaieEnabledForUserInDb(
  _db: CaptainDb,
  _userId: string,
): Promise<boolean> {
  return true;
}

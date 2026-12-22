import { redirect } from "next/navigation";

import { STALE_CAPTAIN_SESSION_PATH } from "@/lib/auth/captain-session-shared";
import { isProfileNotFoundError } from "@/lib/captain/profile/profile-not-found-shared";
import { observeBranch } from "./observe-branch-shared";

type Observe = (promise: Promise<unknown>) => Observe;

/**
 * Observe sibling branches so a failed morning load cannot leave them
 * unhandled. Chainable: g.observe(a)(b)(c) — keeps the page free of
 * Promise.all-style argument lists (see overview-load-parallel.test.ts).
 */
export const observe: Observe = (promise) => {
  observeBranch(promise);
  return observe;
};

/**
 * Stale session (users row gone): open the clear-stale lander (GET → same-
 * origin POST clears the cookie). A redirect straight to /login loops,
 * because the cookie is still there and /login sends that session back to
 * /bridge.
 */
export async function redirectOnMissingProfile(error: unknown): Promise<never> {
  if (!isProfileNotFoundError(error)) throw error;
  redirect(STALE_CAPTAIN_SESSION_PATH);
}

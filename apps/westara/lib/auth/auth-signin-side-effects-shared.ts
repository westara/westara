/**
 * NextAuth Email calls `callbacks.signIn` while *sending* the magic link
 * (`email.verificationRequest`), with a stub `user.id` equal to the address
 * when no users row exists yet. `users.id` is UUID — treating the email as an
 * id throws `invalid input syntax for type uuid` and surfaces as a generic
 * "Sign-in failed" on the login form.
 */

const AUTH_USER_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isAuthUserUuid(value: string | null | undefined): boolean {
  return typeof value === "string" && AUTH_USER_UUID_RE.test(value);
}

/** Profile bootstrap + last-seen belong on a real session, not link send. */
export function shouldRunSignInSideEffects(input: {
  userId?: string | null;
  verificationRequest?: boolean | null;
}): boolean {
  if (input.verificationRequest) return false;
  return isAuthUserUuid(input.userId);
}

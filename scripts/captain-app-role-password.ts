/** Minimum length for the captain_app password set by the self-host script. */
export const CAPTAIN_APP_PASSWORD_MIN_LENGTH = 24;

/**
 * Characters that are safe inside a single-quoted SQL literal in a DO $$ block
 * and in a postgres:// URL without percent-encoding (`/` would end the URL's
 * user part). Covers `openssl rand -hex 32` output.
 */
const SQL_SAFE_PASSWORD = /^[A-Za-z0-9_.~-]+$/;

/** True when the password can be placed in the role SQL without escaping. */
export function isSqlSafeCaptainAppPassword(password: string): boolean {
  return SQL_SAFE_PASSWORD.test(password);
}

/** Returns why a self-host captain_app password is unusable, or null. */
export function captainAppPasswordProblem(
  password: string | undefined,
): string | null {
  if (!password) {
    return "CAPTAIN_APP_PASSWORD is not set (use: openssl rand -hex 32)";
  }
  if (password.length < CAPTAIN_APP_PASSWORD_MIN_LENGTH) {
    return `CAPTAIN_APP_PASSWORD must be at least ${CAPTAIN_APP_PASSWORD_MIN_LENGTH} characters`;
  }
  if (!isSqlSafeCaptainAppPassword(password)) {
    return "CAPTAIN_APP_PASSWORD may only contain letters, digits and _ . ~ - (use: openssl rand -hex 32)";
  }
  return null;
}

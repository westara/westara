/**
 * Self-hosted "disable account" marker (scripts/disable-account.mts).
 *
 * A disabled login keeps its real bcrypt hash behind a prefix no bcrypt
 * digest can start with, so the password stops matching and `--enable` can
 * restore it unchanged. No migration and no data is deleted.
 */

export const DISABLED_PASSWORD_HASH_PREFIX = "!disabled!";

export function isDisabledPasswordHash(
  hash: string | null | undefined,
): boolean {
  return (
    typeof hash === "string" && hash.startsWith(DISABLED_PASSWORD_HASH_PREFIX)
  );
}

/** Stored value for a disabled login. An account with no password keeps an empty tail. */
export function disabledPasswordHash(hash: string | null | undefined): string {
  if (isDisabledPasswordHash(hash)) return hash as string;
  return `${DISABLED_PASSWORD_HASH_PREFIX}${hash ?? ""}`;
}

/** Original stored value (null when the account had no password). */
export function enabledPasswordHash(
  hash: string | null | undefined,
): string | null {
  if (!isDisabledPasswordHash(hash)) return hash ?? null;
  const tail = (hash as string).slice(DISABLED_PASSWORD_HASH_PREFIX.length);
  return tail || null;
}

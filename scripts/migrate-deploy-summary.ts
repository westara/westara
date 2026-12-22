/**
 * One Vercel build-log line for migrate-deploy. Tags are journal names only.
 * The line never includes a URL, host, or secret.
 */

export type MigrateJournalEntry = {
  tag: string;
  when: number;
};

const JOURNAL_TAG = /^[0-9]{4}_[a-z0-9_]+$/;

/** Drizzle applies a migration when its journal `when` is after the latest row. */
export function planMigrateDeploySummary(
  entries: readonly MigrateJournalEntry[],
  lastCreatedAt: number | null,
): { applied: number; latestTag: string | null } {
  const cursor =
    lastCreatedAt !== null && Number.isFinite(lastCreatedAt)
      ? lastCreatedAt
      : null;
  const ordered = entries
    .filter((entry) => Number.isFinite(entry.when))
    .slice()
    .sort((a, b) => a.when - b.when || a.tag.localeCompare(b.tag));
  const pending =
    cursor === null ? ordered : ordered.filter((entry) => entry.when > cursor);
  const latest =
    pending.length > 0
      ? pending[pending.length - 1]
      : ordered
          .filter((entry) => cursor !== null && entry.when <= cursor)
          .at(-1);
  return {
    applied: pending.length,
    latestTag: latest?.tag ?? null,
  };
}

const SQLSTATE = /^[0-9A-Z]{5}$/;

/** SQLSTATE only. Messages and hosts stay out of the build log. */
function sqlState(error: unknown): string {
  let current: unknown = error;
  const seen = new Set<unknown>();
  for (
    let depth = 0;
    depth < 6 &&
    current != null &&
    typeof current === "object" &&
    !seen.has(current);
    depth++
  ) {
    seen.add(current);
    if ("code" in current) {
      const code = String((current as { code?: unknown }).code ?? "");
      if (SQLSTATE.test(code)) return code;
    }
    current =
      "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return "";
}

/**
 * Failure line for the pre-build migration read.
 * Includes a SQLSTATE when one is present so 28P01 is visible without a host.
 */
export function formatMigrateReadFailure(error: unknown): string {
  const code = sqlState(error);
  if (code) {
    return `[migrate-deploy] could not read applied migrations (${code})`;
  }
  return "[migrate-deploy] could not read applied migrations";
}

export function formatMigrateDeploySummaryLine(
  applied: number,
  latestTag: string | null,
): string {
  const count = Number.isSafeInteger(applied) && applied > 0 ? applied : 0;
  const tag =
    latestTag !== null && JOURNAL_TAG.test(latestTag) ? latestTag : "none";
  if (count === 0) {
    return `[migrate-deploy] up to date, latest ${tag}`;
  }
  return `[migrate-deploy] applied ${count} migration(s), latest ${tag}`;
}

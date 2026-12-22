/**
 * About-card build stamp. A real build date wins; package.json is the fallback.
 * A missing or non-hex commit becomes "local". Never invent a sha.
 */

export const WESTARA_BUILD_LOCAL = "local";

const SHORT_COMMIT_LENGTH = 7;
const SHA_RE = /^[0-9a-f]+$/i;
const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})/;

export type WestaraBuildIdentityInput = {
  /** apps/westara package.json version, used when buildDate is missing. */
  packageVersion?: string | null;
  /** ISO-8601 timestamp or YYYY-MM-DD from the build that produced this client. */
  buildDate?: string | null;
  /** Full or short git sha (VERCEL_GIT_COMMIT_SHA or git rev-parse). */
  commitSha?: string | null;
};

export type WestaraBuildIdentity = {
  version: string;
  commit: string;
  /** `<version> · <commit>` */
  line: string;
};

function cleanToken(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === WESTARA_BUILD_LOCAL) return null;
  return trimmed;
}

/** YYYY-MM-DD (or a longer ISO timestamp) → YYYY.MM.DD. Invalid days are dropped. */
export function formatWestaraBuildDate(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const match = ISO_DAY_RE.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}.${match[2]}.${match[3]}`;
}

/** First 7 hex chars, lowercased. Anything else is not a commit. */
export function shortWestaraCommit(
  value: string | null | undefined,
): string | null {
  const trimmed = cleanToken(value)?.toLowerCase();
  if (
    !trimmed ||
    !SHA_RE.test(trimmed) ||
    trimmed.length < SHORT_COMMIT_LENGTH
  ) {
    return null;
  }
  return trimmed.slice(0, SHORT_COMMIT_LENGTH);
}

export function deriveWestaraBuildIdentity(
  input: WestaraBuildIdentityInput = {},
): WestaraBuildIdentity {
  const version =
    formatWestaraBuildDate(input.buildDate) ??
    cleanToken(input.packageVersion) ??
    WESTARA_BUILD_LOCAL;
  const commit = shortWestaraCommit(input.commitSha) ?? WESTARA_BUILD_LOCAL;
  return {
    version,
    commit,
    line: `${version} · ${commit}`,
  };
}

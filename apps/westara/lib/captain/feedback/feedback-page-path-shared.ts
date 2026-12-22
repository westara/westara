/**
 * Stored feedback page path.
 * Legal 04.10.2026 (6): no query, no hash, and no raw ids in path segments.
 * UUID, numeric, cuid, and nanoid-like segments become `:id`.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_COMPACT_RE = /^[0-9a-f]{32}$/i;
const NUMERIC_RE = /^\d+$/;
/** cuid v1 is `c` plus 24 base36 characters. */
const CUID_RE = /^c[0-9a-z]{24}$/;
/** cuid2 is 24 lowercase letters and digits and always includes a digit. */
const CUID2_RE = /^[a-z][0-9a-z]{23}$/;

const PAGE_PATH_MAX = 2048;

/**
 * Opaque token, not a readable slug.
 * Requires a letter and a digit so words and year-slugs (`budget-2026`) stay.
 * Hyphen-only slugs stay. Underscore, mixed case, or a compact token counts.
 */
function isNanoidLike(segment: string): boolean {
  if (segment.length < 16 || segment.length > 128) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) return false;
  if (!/\d/.test(segment) || !/[A-Za-z]/.test(segment)) return false;
  const hyphens = segment.split("-").length - 1;
  const mixedCase = /[a-z]/.test(segment) && /[A-Z]/.test(segment);
  if (hyphens > 0 && !segment.includes("_") && !mixedCase) return false;
  return true;
}

export function isFeedbackPathIdSegment(segment: string): boolean {
  if (segment === ":id") return false;
  if (UUID_RE.test(segment) || UUID_COMPACT_RE.test(segment)) return true;
  if (NUMERIC_RE.test(segment)) return true;
  if (CUID_RE.test(segment)) return true;
  if (CUID2_RE.test(segment) && /\d/.test(segment)) return true;
  return isNanoidLike(segment);
}

function stripQueryAndHash(value: string): string {
  const hashAt = value.indexOf("#");
  const queryAt = value.indexOf("?");
  const cut = [hashAt, queryAt].filter((index) => index >= 0);
  if (cut.length === 0) return value.trim();
  return value.slice(0, Math.min(...cut)).trim();
}

/**
 * One decode. A malformed `%` does not abort the rest of the string:
 * valid escapes such as `%3F` still become `?` so the strip can see them.
 */
function decodeOnce(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    const repaired = value.replace(/%(?![0-9A-Fa-f]{2})/g, "%25");
    try {
      return decodeURIComponent(repaired);
    } catch {
      return value;
    }
  }
}

/** Percent-decode until the text stops changing. Cap is a loop guard. */
function decodeUntilStable(value: string): string {
  let current = value;
  for (let i = 0; i < 8; i += 1) {
    const decoded = decodeOnce(current);
    if (decoded === current) return current;
    current = decoded;
  }
  return current;
}

/** `@` is never a product segment. Encoded `%40` is decoded before this runs. */
function isFeedbackEmailSegment(segment: string): boolean {
  return segment.includes("@");
}

function redactSegment(segment: string): string {
  if (segment === "" || segment === "." || segment === "..") return segment;
  if (isFeedbackEmailSegment(segment) || isFeedbackPathIdSegment(segment)) {
    return ":id";
  }
  return segment;
}

/**
 * Decode first, then drop query, hash, email segments, and ids.
 * A single product path starts with one slash and has no query.
 */
function normalizeDecodedPath(value: string): string | null {
  let current = stripQueryAndHash(decodeUntilStable(value));
  if (!current) return null;

  if (/^[a-z][a-z0-9+.-]*:/i.test(current)) {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(current)) return null;
    try {
      current = new URL(current).pathname;
    } catch {
      return null;
    }
    current = stripQueryAndHash(decodeUntilStable(current));
  }

  if (!current.startsWith("/") || current.startsWith("//")) return null;
  if (
    current.includes("?") ||
    current.includes("#") ||
    current.includes("\\")
  ) {
    return null;
  }

  const path = current.split("/").map(redactSegment).join("/");
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  if (path.includes("?") || path.includes("#") || path.includes("@"))
    return null;
  return path.length > PAGE_PATH_MAX ? path.slice(0, PAGE_PATH_MAX) : path;
}

/**
 * `/accounts/3f2a1c4e-8b0d-4e2a-9c11-abcdef012345/tx?x=1#y`
 * becomes `/accounts/:id/tx`.
 * Empty input stays null so the column can stay unset.
 * Encoded `?`, `#`, and `@` are decoded before the strip so they cannot
 * come back as a query, a fragment, or an email segment.
 */
export function sanitizeFeedbackPagePath(
  raw: string | null | undefined,
): string | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return normalizeDecodedPath(trimmed);
}

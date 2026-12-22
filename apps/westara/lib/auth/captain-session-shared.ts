import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";

/**
 * Active sessions — pure rules. No database, no request headers, no IP.
 *
 * A session id (`sid`) is a claim on the existing auth JWT. Tokens issued
 * before this release have no `sid` and stay valid until they expire or
 * `token_version` bumps. A present `sid` that is missing, revoked, or not a
 * UUID is rejected when the lookup succeeds. A lookup error fails open.
 *
 * Stored columns are the parsed device label plus city and country. Never a
 * raw IP, an IP hash, or the raw User-Agent string.
 */

export const SESSION_LAST_SEEN_MIN_INTERVAL_MS = 5 * 60 * 1000;

export const CAPTAIN_SESSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export const CAPTAIN_SECURITY_MAIL_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** Keep in sync with NextAuth `session.maxAge` (30 days). */
export const CAPTAIN_SESSION_JWT_MAX_AGE_SEC = 30 * 24 * 60 * 60;

/**
 * Public clear-stale lander. A Server Component redirects here (GET); the
 * handler auto-POSTs same-origin so only POST expires the session cookie.
 * A Server Component cannot call `cookies().set`.
 */
export const STALE_CAPTAIN_SESSION_PATH = "/auth/clear-stale";

/** Columns on `captain_sessions`. Legal compares this list. */
export const CAPTAIN_SESSION_COLUMNS = [
  "id",
  "user_id",
  "created_at",
  "last_seen_at",
  "revoked_at",
  "device_label",
  "country",
  "city",
] as const;

export const CAPTAIN_SESSION_CLEANUP_SQL =
  "DELETE FROM captain_sessions WHERE (revoked_at IS NOT NULL AND revoked_at < $1) OR (revoked_at IS NULL AND last_seen_at < $1)";

export const CAPTAIN_SECURITY_MAIL_CLEANUP_SQL =
  "DELETE FROM captain_security_mail_sends WHERE sent_at < $1";

/**
 * Purges leftover sign-out links. Nothing writes this table since the
 * "sign out all other devices" link was removed; the table stays until a
 * later migration drops it.
 */
export const CAPTAIN_SESSION_STEPUP_CLEANUP_SQL =
  "DELETE FROM captain_session_stepup_tokens WHERE expires_at < $1 OR used_at IS NOT NULL";

export const CAPTAIN_SESSION_LAST_SEEN_TOUCH_SQL =
  "UPDATE captain_sessions SET last_seen_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND last_seen_at < now() - interval '5 minutes'";

const SESSION_SID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isSessionSid(value: unknown): value is string {
  return typeof value === "string" && SESSION_SID_RE.test(value);
}

export type SessionSidLookup =
  | "row_active"
  | "row_revoked"
  | "row_missing"
  | "error";

export type SessionSidVerdict = "allow" | "reject" | "fail_open";

/**
 * Missing `sid` is a legacy token: allow. Present `sid` needs an active row.
 */
export function classifySessionSid(input: {
  sid: unknown;
  lookup: SessionSidLookup;
}): SessionSidVerdict {
  if (input.sid == null || input.sid === "") return "allow";
  if (!isSessionSid(input.sid)) return "reject";
  switch (input.lookup) {
    case "error":
      return "fail_open";
    case "row_missing":
    case "row_revoked":
      return "reject";
    case "row_active":
      return "allow";
    default:
      return "reject";
  }
}

export type SessionJwtClaims = {
  sub?: string;
  sid?: string;
  sidSeenAt?: number;
  sidRejected?: boolean;
};

/** Reject clears `sub` so the rewritten JWT fails the proxy gate. */
export function applySidVerdict(
  token: SessionJwtClaims,
  verdict: SessionSidVerdict,
): SessionJwtClaims {
  if (verdict === "reject") {
    const next = { ...token, sidRejected: true };
    delete next.sub;
    return next;
  }
  return { ...token, sidRejected: false };
}

export function lastSeenTouchDue(
  sidSeenAt: number | null | undefined,
  nowMs: number,
): boolean {
  if (typeof sidSeenAt !== "number" || !Number.isFinite(sidSeenAt)) return true;
  return nowMs - sidSeenAt >= SESSION_LAST_SEEN_MIN_INTERVAL_MS;
}

export function captainSessionWritesSkipped(input: {
  preview: boolean;
  demo: boolean;
}): boolean {
  return input.preview || input.demo;
}

/** A profile younger than this is the first sign-in, not a purged history. */
export const NEW_ACCOUNT_SESSION_MAIL_GRACE_MS = 10 * 60 * 1000;

/**
 * True when this account should not get a "new sign-in" mail yet.
 * A missing timestamp is treated as new so a bootstrap race stays quiet.
 */
export function isBrandNewCaptainAccount(
  createdAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!createdAt || Number.isNaN(createdAt.getTime())) return true;
  return (
    now.getTime() - createdAt.getTime() < NEW_ACCOUNT_SESSION_MAIL_GRACE_MS
  );
}

export function shouldSendNewDeviceEmail(input: {
  priorSessionCount: number;
  knownDeviceCountry: boolean;
  skip: boolean;
  /**
   * When false, a zero prior count is an older account whose rows were
   * purged, not the first sign-in. Omitted keeps the first-sign-in silence.
   */
  accountIsNew?: boolean;
}): boolean {
  if (input.skip) return false;
  if (input.knownDeviceCountry) return false;
  if (input.priorSessionCount <= 0) return input.accountIsNew === false;
  return true;
}

export type SignInSessionMailFacts = {
  createdAt: Date | null;
  priorSessionCount: number;
  knownDeviceCountry: boolean;
};

/**
 * Facts from the sign-in snapshot row (`created_at`, `prior`, `known`).
 * A driver may return the timestamp as a Date or an ISO string, the count
 * as a number or a numeric string, and `exists` as a boolean or `t`.
 */
export function signInSessionMailFactsFromRow(
  row: Record<string, unknown>,
): SignInSessionMailFacts {
  return {
    createdAt: timestampFromSql(row.created_at),
    priorSessionCount: countFromSql(row.prior),
    knownDeviceCountry: flagFromSql(row.known),
  };
}

function timestampFromSql(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== "string" && typeof value !== "number") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function countFromSql(value: unknown): number {
  if (value == null || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
}

function flagFromSql(value: unknown): boolean {
  return (
    value === true ||
    value === "t" ||
    value === "true" ||
    value === 1 ||
    value === "1"
  );
}

/** Sid to revoke when NextAuth fires `events.signOut`. This device only. */
export function signOutSessionToRevoke(
  token: { sub?: unknown; sid?: unknown } | null | undefined,
): { userId: string; sid: string } | null {
  const userId = typeof token?.sub === "string" ? token.sub : "";
  const sid = typeof token?.sid === "string" ? token.sid : "";
  if (!isAuthUserUuid(userId) || !isSessionSid(sid)) return null;
  return { userId, sid };
}

/**
 * Cookie map `getToken` actually reads. A raw `Cookie` header is ignored:
 * NextAuth's session store only walks `req.cookies`, including `.0` chunks.
 */
export function sessionCookieJar(
  all: ReadonlyArray<{ name: string; value: string }>,
  cookieName: string,
): Record<string, string> {
  const jar: Record<string, string> = {};
  const chunkPrefix = `${cookieName}.`;
  for (const cookie of all) {
    if (cookie.name === cookieName || cookie.name.startsWith(chunkPrefix)) {
      jar[cookie.name] = cookie.value;
    }
  }
  return jar;
}

const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6_RE = /^[0-9a-f:]+$/i;

export function looksLikeIp(value: string): boolean {
  const trimmed = value.trim();
  if (IPV4_RE.test(trimmed)) return true;
  return trimmed.includes(":") && IPV6_RE.test(trimmed);
}

export function captainSessionColumnStoresIpOrRawUa(column: string): boolean {
  const name = column.toLowerCase();
  return (
    name.includes("ip") ||
    name.includes("user_agent") ||
    name.includes("useragent")
  );
}

type HeaderReader = { get(name: string): string | null };

/** Only the two Vercel geo headers. Never an IP header. */
export function parseVercelGeo(headers: HeaderReader): {
  country: string | null;
  city: string | null;
} {
  const countryRaw =
    headers.get("x-vercel-ip-country")?.trim().toUpperCase() ?? "";
  let country: string | null = null;
  if (
    /^[A-Z]{2}$/.test(countryRaw) &&
    countryRaw !== "XX" &&
    countryRaw !== "T1"
  ) {
    country = countryRaw;
  }
  return {
    country,
    city: sanitizeSessionCity(headers.get("x-vercel-ip-city")),
  };
}

function stripControlChars(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code >= 32 && code !== 127) out += char;
  }
  return out;
}

export function sanitizeSessionCity(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;
  const plusAsSpace = value.replace(/\+/g, " ");
  try {
    value = decodeURIComponent(plusAsSpace);
  } catch {
    value = plusAsSpace;
  }
  value = stripControlChars(value).trim();
  if (!value) return null;
  if (value.length > 80) value = value.slice(0, 80).trim();
  if (!value || looksLikeIp(value)) return null;
  return value;
}

/**
 * Browser + OS label. The raw User-Agent is not returned and must not be stored.
 * "Unknown device" when the string is empty or neither family matches.
 */
export function deviceLabelFromUserAgent(
  userAgent: string | null | undefined,
): string {
  const raw = (userAgent ?? "").trim();
  if (!raw) return "Unknown device";
  const browser = browserFromUserAgent(raw);
  const os = osFromUserAgent(raw);
  if (!browser && !os) return "Unknown device";
  const label = browser && os ? `${browser} · ${os}` : (browser ?? os ?? "");
  return label.slice(0, 80);
}

function browserFromUserAgent(ua: string): string | null {
  if (/Edg(?:e|A|iOS)?\//i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Internet";
  if (/FxiOS|Firefox/i.test(ua)) return "Firefox";
  if (/CriOS/i.test(ua)) return "Chrome";
  if (/Chrome/i.test(ua)) return "Chrome";
  if (/Safari/i.test(ua)) return "Safari";
  return null;
}

function osFromUserAgent(ua: string): string | null {
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Linux/i.test(ua)) return "Linux";
  return null;
}

export function formatSessionPlace(input: {
  city: string | null;
  country: string | null;
  unknownLabel: string;
}): string {
  const city = input.city?.trim() || null;
  const country = input.country?.trim() || null;
  if (city && country) return `${city}, ${country}`;
  if (country) return country;
  if (city) return city;
  return input.unknownLabel;
}

export function sessionsVisibleToViewer<T extends { userId: string }>(
  rows: readonly T[],
  viewerUserId: string,
): T[] {
  return rows.filter((row) => row.userId === viewerUserId);
}

/** Other devices for this user only. A null keep id revokes every visible row. */
export function sessionIdsToRevoke(
  rows: readonly { id: string; userId: string }[],
  viewerUserId: string,
  keepSid: string | null,
): string[] {
  const ids: string[] = [];
  for (const row of sessionsVisibleToViewer(rows, viewerUserId)) {
    if (keepSid != null && row.id === keepSid) continue;
    ids.push(row.id);
  }
  return ids;
}

/**
 * 30 days from sign-out (`revoked_at`) or, while still active, from last
 * activity. A row revoked yesterday stays even if `last_seen_at` is older.
 */
export function sessionRowEligibleForCleanup(
  row: { revokedAt: Date | null; lastSeenAt: Date },
  cutoff: Date,
): boolean {
  if (row.revokedAt) return row.revokedAt.getTime() < cutoff.getTime();
  return row.lastSeenAt.getTime() < cutoff.getTime();
}

export function securityMailEligibleForCleanup(
  sentAt: Date,
  cutoff: Date,
): boolean {
  return sentAt.getTime() < cutoff.getTime();
}

export function captainSessionCleanupCutoffs(now: Date): {
  sessionCutoff: Date;
  mailCutoff: Date;
} {
  return {
    sessionCutoff: new Date(now.getTime() - CAPTAIN_SESSION_RETENTION_MS),
    mailCutoff: new Date(now.getTime() - CAPTAIN_SECURITY_MAIL_RETENTION_MS),
  };
}

/**
 * Daily Logo.dev caps and backoff, kept free of the database so it is testable.
 * Transaction counts every validated request (also repeats and errors) against
 * 1,000 per UTC day and about 60 per minute. Search and Logo spend API credits.
 */

export type LogoDevKind = "transaction" | "search" | "logo";

/** Today's spend for one kind, for /ops/logos. No domain or payee. */
export type LogoDevUsageToday = {
  kind: LogoDevKind;
  count: number;
  cap: number;
  blockedUntil: string | null;
};

export const LOGO_DEV_TRANSACTION_DAILY_CAP = 900;
export const LOGO_DEV_API_DAILY_CAP_DEFAULT = 150;
/** Stop before the provider's own limit when its header says so. */
export const LOGO_DEV_REMAINING_FLOOR = 50;
export const LOGO_DEV_AUTH_BLOCK_SECONDS = 3600;

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw?.trim());
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function logoDevDailyCap(
  kind: LogoDevKind,
  env: Record<string, string | undefined> = process.env,
): number {
  if (kind === "transaction") {
    return Math.min(
      positiveInt(
        env.LOGO_DEV_TRANSACTION_DAILY_CAP,
        LOGO_DEV_TRANSACTION_DAILY_CAP,
      ),
      LOGO_DEV_TRANSACTION_DAILY_CAP,
    );
  }
  return positiveInt(
    env.LOGO_DEV_DAILY_API_CAP,
    LOGO_DEV_API_DAILY_CAP_DEFAULT,
  );
}

/** Brand Search as a fallback matcher costs API credits. Off unless asked for. */
export function logoDevSearchFallbackOn(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.LOGO_DEV_SEARCH_FALLBACK?.trim().toLowerCase() === "on";
}

export function logoDevDayUtc(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Seconds to stop calling this kind after a response, or null to carry on.
 * 401/403 stop for an hour. 409/429/503 wait out Retry-After.
 * A low X-RateLimit-Remaining waits for X-RateLimit-Reset.
 */
export function logoDevBlockSeconds(
  status: number,
  headers: { get(name: string): string | null },
  now: number,
): number | null {
  if (status === 401 || status === 403) return LOGO_DEV_AUTH_BLOCK_SECONDS;
  if (status === 409 || status === 429 || status === 503) {
    const retry = Number(headers.get("retry-after"));
    if (Number.isFinite(retry) && retry > 0) return Math.min(retry, 86_400);
    return status === 503 ? 60 : status === 429 ? 60 : 2;
  }
  const remaining = Number(headers.get("x-ratelimit-remaining"));
  if (
    headers.get("x-ratelimit-remaining") != null &&
    Number.isFinite(remaining) &&
    remaining <= LOGO_DEV_REMAINING_FLOOR
  ) {
    const reset = Number(headers.get("x-ratelimit-reset"));
    if (!Number.isFinite(reset) || reset <= 0) return 3600;
    // Reset may be epoch seconds or seconds from now.
    const seconds = reset > 1e9 ? Math.ceil(reset - now / 1000) : reset;
    return Math.max(1, Math.min(seconds, 86_400));
  }
  return null;
}

/**
 * Client-safe Turnstile constants and action names.
 * Server siteverify lives in `turnstile.ts` (`server-only`).
 */

/** Stable siteverify `action` values (1–32 chars, [A-Za-z0-9_-]). */
export const TURNSTILE_ACTIONS = {
  login: "login",
  magicLink: "magic_link",
  register: "register",
  /** Public cancellation / withdrawal declarations. */
  contractRequest: "contract_request",
} as const;

export type TurnstileAction =
  (typeof TURNSTILE_ACTIONS)[keyof typeof TURNSTILE_ACTIONS];

export const TURNSTILE_ACTIONS_LIST: readonly TurnstileAction[] = [
  TURNSTILE_ACTIONS.login,
  TURNSTILE_ACTIONS.magicLink,
  TURNSTILE_ACTIONS.register,
  TURNSTILE_ACTIONS.contractRequest,
];

export function isTurnstileAction(value: unknown): value is TurnstileAction {
  return (
    typeof value === "string" &&
    (TURNSTILE_ACTIONS_LIST as readonly string[]).includes(value)
  );
}

/** Public site key — empty when Turnstile is not configured for this deploy. */
export function getTurnstileSiteKey(): string {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
}

/**
 * Client hint: show the widget when a site key is published.
 * E2E builds set `NEXT_PUBLIC_E2E_SKIP_TURNSTILE=true` so headless Chromium
 * is not blocked on interaction-only challenges (server already skips via
 * `E2E_SKIP_RATE_LIMITS`).
 *
 * Pass `runtimeEnforced: false` from deployment runtime when Ops killed
 * Turnstile — otherwise the widget stays required after server skip.
 */
export function isTurnstileUiEnabled(runtimeEnforced?: boolean): boolean {
  if (process.env.NEXT_PUBLIC_E2E_SKIP_TURNSTILE === "true") return false;
  if (runtimeEnforced === false) return false;
  return getTurnstileSiteKey().length > 0;
}

/**
 * Map a failed `/api/auth/turnstile` status to the copy kind: 503 is a
 * temporarily unavailable check (retry later), anything else a failed challenge.
 */
export function turnstileGateFailureCopy(
  status: number,
): "unavailable" | "failed" {
  return status === 503 ? "unavailable" : "failed";
}

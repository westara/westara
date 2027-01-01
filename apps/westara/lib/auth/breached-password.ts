import "server-only";

import { createHash } from "node:crypto";

import { isSovereign } from "@/lib/deployment/mode";
import { logger } from "@/lib/logger";

/**
 * Have I Been Pwned "Pwned Passwords" range check (k-anonymity).
 *
 * Only the first 5 hex characters of the SHA-1 leave this server. The other 35
 * are matched locally against the returned list. Fails open: if the service is
 * slow, down, or unreachable (offline self-hosted box), the password is treated
 * as not breached so sign-up and password changes keep working.
 */

export const BREACHED_PASSWORD_CODE = "BREACHED_PASSWORD";
export const BREACHED_PASSWORD_MESSAGE =
  "This password has appeared in a known data breach. Choose a different password.";

const HIBP_RANGE_URL = "https://api.pwnedpasswords.com/range/";
const HIBP_USER_AGENT = "Westara-PasswordCheck";
export const HIBP_TIMEOUT_MS = 2500;

const OFF_VALUES = new Set(["off", "false", "0", "disabled", "no"]);

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type BreachedPasswordCheckOptions = {
  /** Test seam. When given, the check runs even under Vitest. */
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
};

export function isBreachCheckDisabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.HIBP_BREACH_CHECK?.trim().toLowerCase();
  return raw ? OFF_VALUES.has(raw) : false;
}

function logCheckFailure(reason: string): void {
  // Self-hosted boxes are often offline on purpose; stay quiet there.
  if (isSovereign()) {
    logger.debug("auth.breach_check.unavailable", { reason });
    return;
  }
  logger.warn("auth.breach_check.unavailable", { reason });
}

/** Returns the count for `suffix` in a range body, 0 when absent, null when unparseable. */
export function breachCountFromRangeBody(
  body: string,
  suffix: string,
): number | null {
  const wanted = suffix.toUpperCase();
  let sawLine = false;
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const sep = line.indexOf(":");
    if (sep <= 0) continue;
    const lineSuffix = line.slice(0, sep).trim();
    const count = Number.parseInt(line.slice(sep + 1).trim(), 10);
    if (lineSuffix.length !== 35 || !Number.isFinite(count)) continue;
    sawLine = true;
    if (lineSuffix.toUpperCase() === wanted) return count;
  }
  return sawLine ? 0 : null;
}

/**
 * True only when HIBP lists the password with a count above 0. Any failure,
 * the opt-out env, or a Vitest run without an injected fetch returns false.
 */
export async function isPasswordBreached(
  password: string,
  options: BreachedPasswordCheckOptions = {},
): Promise<boolean> {
  const env = options.env ?? process.env;
  if (isBreachCheckDisabled(env)) return false;
  if (!options.fetchImpl && env.VITEST) return false;

  const fetchImpl: FetchLike = options.fetchImpl ?? fetch;
  const hash = createHash("sha1").update(password, "utf8").digest("hex");
  const upper = hash.toUpperCase();
  const prefix = upper.slice(0, 5);
  const suffix = upper.slice(5);

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? HIBP_TIMEOUT_MS,
  );
  try {
    const response = await fetchImpl(`${HIBP_RANGE_URL}${prefix}`, {
      method: "GET",
      headers: {
        "Add-Padding": "true",
        "User-Agent": HIBP_USER_AGENT,
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      logCheckFailure(`http_${response.status}`);
      return false;
    }
    const body = await response.text();
    const count = breachCountFromRangeBody(body, suffix);
    if (count === null) {
      logCheckFailure("unparseable");
      return false;
    }
    return count > 0;
  } catch (error) {
    const aborted =
      controller.signal.aborted ||
      (error instanceof Error && error.name === "AbortError");
    logCheckFailure(aborted ? "timeout" : "network");
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Throws `BREACHED_PASSWORD` when HIBP lists the password. Run after the local policy. */
export async function assertPasswordNotBreached(
  password: string,
  options?: BreachedPasswordCheckOptions,
): Promise<void> {
  if (await isPasswordBreached(password, options)) {
    throw new Error(BREACHED_PASSWORD_CODE);
  }
}

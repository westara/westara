/** Client-safe helpers for the SaaS email confirmation flow. */

export const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Identifier stored after `verifyEmailToken` consumes a signup link.
 * The raw email stays on the unconsumed row. This prefix is the click.
 */
export const CONSUMED_EMAIL_VERIFICATION_PREFIX = "verified:";

export function consumedEmailVerificationIdentifier(email: string): string {
  return `${CONSUMED_EMAIL_VERIFICATION_PREFIX}${email.trim().toLowerCase()}`;
}

/**
 * Set `email_verified_by_link` only when a consumed verification-token row
 * matches this address. A timestamp in `email_verified` is not a click
 * (OAuth, admin, seed, import). Already-true rows are left alone.
 */
export function shouldBackfillEmailVerifiedByLink(input: {
  emailVerifiedByLink: boolean | null;
  email: string;
  verificationTokenIdentifiers: readonly string[];
}): boolean {
  if (input.emailVerifiedByLink === true) return false;
  const expected = consumedEmailVerificationIdentifier(input.email);
  return input.verificationTokenIdentifiers.some(
    (identifier) => identifier === expected,
  );
}

/**
 * sessionStorage key for the one-shot local-dev verification path returned by
 * register/resend (never set in production responses).
 */
export const DEV_VERIFY_PATH_STORAGE_KEY = "captain.devVerifyPath";

/**
 * sessionStorage key: last email confirmed in this tab (normalized).
 * Lets the pending verify screen stay "verified" after a successful confirm
 * without re-querying the server (and without email-enumeration side channels).
 */
export const EMAIL_VERIFIED_ACK_STORAGE_KEY = "captain.emailVerifiedAck";

/** Our signup tokens are 32 random bytes → 64 hex chars. */
const DEV_VERIFY_TOKEN_RE = /^[a-f0-9]{64}$/i;

/**
 * Relative path for the verify-email screen (pending resend or deep link from login).
 * Does not include callbackUrl — use {@link appendCallbackQuery} at the call site.
 */
export function buildVerifyEmailPath(
  email: string,
  options?: { token?: string },
): string {
  const params = new URLSearchParams();
  const normalized = email.trim().toLowerCase();
  if (normalized) params.set("email", normalized);
  const token = options?.token?.trim();
  if (token) params.set("token", token);
  const qs = params.toString();
  return qs ? `/verify-email?${qs}` : "/verify-email";
}

/**
 * Login deep-link after a successful email confirmation.
 * Prefills email and shows the verified banner.
 */
export function buildLoginAfterVerifyPath(email: string): string {
  const params = new URLSearchParams();
  params.set("verified", "1");
  const normalized = email.trim().toLowerCase();
  if (normalized) params.set("email", normalized);
  return `/login?${params.toString()}`;
}

/** Relative sign-in path with email prefilled (duplicate-signup notice, verify). */
export function buildLoginWithEmailPath(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return "/login";
  return `/login?email=${encodeURIComponent(normalized)}`;
}

/** Absolute sign-in URL for outbound existing-account mail. */
export function buildLoginWithEmailUrl(baseUrl: string, email: string): string {
  const url = new URL("/login", baseUrl);
  const normalized = email.trim().toLowerCase();
  if (normalized) url.searchParams.set("email", normalized);
  return url.toString();
}

/** Absolute confirmation link for outbound verification email. */
export function buildEmailVerificationUrl(
  baseUrl: string,
  email: string,
  token: string,
): string {
  const url = new URL("/verify-email", baseUrl);
  url.searchParams.set("email", email.trim().toLowerCase());
  url.searchParams.set("token", token);
  return url.toString();
}

/**
 * Whether register/resend may include a tokenized verify path for local DX.
 * Never true in production builds — email clients cannot open localhost links
 * from a phone, so local signup often stuck on EMAIL_NOT_VERIFIED otherwise.
 */
export function shouldExposeDevVerifyPath(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv === "development";
}

/**
 * Accept only same-origin relative `/verify-email?email=&token=` paths.
 * Rejects open redirects and malformed register/resend payloads.
 */
export function isSafeDevVerifyPath(
  path: string | null | undefined,
): path is string {
  if (typeof path !== "string") return false;
  const trimmed = path.trim();
  if (!trimmed.startsWith("/verify-email")) return false;
  if (trimmed.startsWith("//") || trimmed.includes("://")) return false;

  try {
    const url = new URL(trimmed, "http://local.invalid");
    if (url.pathname !== "/verify-email") return false;
    const email = url.searchParams.get("email")?.trim().toLowerCase() ?? "";
    const token = url.searchParams.get("token")?.trim() ?? "";
    if (!email || email.length > 320 || !email.includes("@")) return false;
    if (!DEV_VERIFY_TOKEN_RE.test(token)) return false;
    return true;
  } catch {
    return false;
  }
}

/** Normalize an email from a URL/search param for form prefill (best-effort). */
export function normalizeAuthEmailParam(
  raw: string | null | undefined,
): string {
  const value = raw?.trim().toLowerCase() ?? "";
  if (!value || value.length > 320 || !value.includes("@")) return "";
  return value;
}

/**
 * NextAuth's own rules for the sign-in form, plus no colon. The rows in
 * `verification_tokens` are told apart by prefixes such as `email-change:` and
 * `code:`, so nobody may type an address that reads like one of them.
 */
export function normalizeSignInEmail(raw: unknown): string {
  // First NFKC: it turns look-alikes such as a full-width colon into the sign.
  const value = typeof raw === "string" ? raw.normalize("NFKC").trim() : "";
  const [local, domain, ...more] = value.toLowerCase().split("@");
  const host = domain?.split(",")[0] ?? "";
  if (!local || !host.includes(".") || more.length > 0 || /[":]/.test(value)) {
    throw new Error("Invalid email address format.");
  }
  return `${local}@${host}`;
}

export function writeDevVerifyPathToStorage(
  path: string | null | undefined,
): void {
  if (typeof window === "undefined") return;
  try {
    if (isSafeDevVerifyPath(path)) {
      sessionStorage.setItem(DEV_VERIFY_PATH_STORAGE_KEY, path);
    } else {
      sessionStorage.removeItem(DEV_VERIFY_PATH_STORAGE_KEY);
    }
  } catch {
    // private mode / quota
  }
}

export function readDevVerifyPathFromStorage(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(DEV_VERIFY_PATH_STORAGE_KEY);
    return isSafeDevVerifyPath(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeEmailVerifiedAck(email: string): void {
  if (typeof window === "undefined") return;
  const normalized = normalizeAuthEmailParam(email);
  if (!normalized) return;
  try {
    sessionStorage.setItem(EMAIL_VERIFIED_ACK_STORAGE_KEY, normalized);
  } catch {
    // private mode / quota
  }
}

/** Drop same-tab verified ack (new signup, or login still reports unverified). */
export function clearEmailVerifiedAck(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(EMAIL_VERIFIED_ACK_STORAGE_KEY);
  } catch {
    // private mode / quota
  }
}

export function readEmailVerifiedAck(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      normalizeAuthEmailParam(
        sessionStorage.getItem(EMAIL_VERIFIED_ACK_STORAGE_KEY),
      ) || null
    );
  } catch {
    return null;
  }
}

export function matchesEmailVerifiedAck(email: string): boolean {
  const ack = readEmailVerifiedAck();
  if (!ack) return false;
  return ack === normalizeAuthEmailParam(email);
}

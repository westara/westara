const AUTH_LOOP_PATHS = new Set([
  "/login",
  "/sign-up",
  "/register",
  "/welcome",
  "/verify-email",
  "/auth/confirm",
]);

const PLACEHOLDER_ORIGIN = "https://placeholder.invalid";

function hasUnsafeRedirectChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    // Control chars, space, DEL, and backslash.
    if (code <= 0x20 || code === 0x7f || code === 0x5c) return true;
  }
  return false;
}

function isUnsafeRelativeForm(value: string): boolean {
  return (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    hasUnsafeRedirectChar(value)
  );
}

/**
 * Browsers treat `\\` as `/` and strip tabs/newlines while parsing, so
 * `/\\evil.com` or `/\t/evil.com` would become protocol-relative redirects.
 * The percent-decoded path is checked too because some redirect layers decode.
 */
export function isSameOriginRelativePath(value: string): boolean {
  if (isUnsafeRelativeForm(value)) return false;
  try {
    const pathOnly = value.split(/[?#]/)[0] ?? value;
    if (isUnsafeRelativeForm(decodeURIComponent(pathOnly))) return false;
    return new URL(value, PLACEHOLDER_ORIGIN).origin === PLACEHOLDER_ORIGIN;
  } catch {
    return false;
  }
}

/** Sanitize a post-auth redirect to same-origin relative paths only. */
export function safeAuthCallbackPath(
  raw: string | null | undefined,
  fallback = "/bridge",
): string {
  const value = raw?.trim();
  if (!value) return fallback;
  if (!isSameOriginRelativePath(value)) return fallback;

  const pathOnly = value.split("?")[0]?.split("#")[0] ?? value;
  if (AUTH_LOOP_PATHS.has(pathOnly)) return fallback;

  return value;
}

/**
 * Path stored in the NextAuth callback-url cookie.
 * Unsafe and auth-loop values become "" so callers can substitute their own default.
 * Never returns the raw cookie value.
 */
export function callbackPathFromNextAuthCookie(
  raw: string | null | undefined,
): string {
  const value = raw?.trim() ?? "";
  if (!value) return "";
  if (value.startsWith("/")) return safeAuthCallbackPath(value, "");
  try {
    const url = new URL(value);
    return safeAuthCallbackPath(`${url.pathname}${url.search}`, "");
  } catch {
    return "";
  }
}

export function appendCallbackQuery(
  path: string,
  callbackUrl: string | null | undefined,
  fallback = "/bridge",
): string {
  const safe = safeAuthCallbackPath(callbackUrl, fallback);
  if (safe === fallback && !callbackUrl?.trim()) return path;

  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}callbackUrl=${encodeURIComponent(safe)}`;
}

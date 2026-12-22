/** Build a prefetch-safe landing page URL instead of the raw Auth.js callback. */
export function buildMagicLinkConfirmUrl(callbackUrl: string): string {
  const callback = new URL(callbackUrl);
  const confirm = new URL("/auth/confirm", callback.origin);

  for (const key of ["token", "email", "callbackUrl"] as const) {
    const value = callback.searchParams.get(key);
    if (value) confirm.searchParams.set(key, value);
  }

  return confirm.toString();
}

export function buildMagicLinkCallbackUrl(
  origin: string,
  params: { token: string; email: string; callbackUrl: string },
): string {
  const callback = new URL("/api/auth/callback/email", origin);
  callback.searchParams.set("token", params.token);
  callback.searchParams.set("email", params.email);
  callback.searchParams.set("callbackUrl", params.callbackUrl);
  return callback.toString();
}

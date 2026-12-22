/**
 * Runtime env guards — fail fast when a required secret is missing.
 */

import { resolveRegistrationEnabled } from "@/lib/deployment/registration-shared";

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

/** Call from server entrypoints that need full auth + DB config. */
export function assertServerEnv(): void {
  requireEnv("DATABASE_URL");
  authSecret();
}

/**
 * Single source of truth for the NextAuth signing secret.
 *
 * Prefers `NEXTAUTH_SECRET`, falling back to `AUTH_SECRET` (v5 naming) so a
 * single value works whichever env var is set. Both `authOptions` and the
 * edge `getToken` call in `proxy.ts` must use the same value or JWTs fail to
 * decode in middleware.
 */
export function authSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("Missing environment variable: NEXTAUTH_SECRET");
  }
  return secret;
}

/**
 * Whether NextAuth session cookies use the `__Secure-` / `__Host-` prefixes.
 *
 * NextAuth sets cookies from the **request origin** (HTTPS on Vercel), but
 * `getToken()` defaults `secureCookie` from `NEXTAUTH_URL.startsWith("https://")`
 * only — an `http://` dev URL left in production env makes that `false` while
 * cookies are still issued as `__Secure-next-auth.session-token`, so proxy auth
 * silently fails after a successful login.
 */
export function secureAuthCookiesEnabled(): boolean {
  const url = process.env.NEXTAUTH_URL ?? process.env.AUTH_URL;
  if (url?.startsWith("https://")) return true;
  if (url?.startsWith("http://")) {
    if (process.env.VERCEL) return true;
    return false;
  }
  return !!process.env.VERCEL || process.env.NODE_ENV === "production";
}

/**
 * Open signup — env-only resolve (edge-safe).
 * Server Node paths that need Ops/DB overrides should use
 * `isRegistrationEnabled` from `@/lib/deployment/registration`.
 */
export function isRegistrationAllowed(): boolean {
  return resolveRegistrationEnabled({
    registrationEnabled: process.env.REGISTRATION_ENABLED,
    allowRegistration: process.env.ALLOW_REGISTRATION,
    deploymentMode: process.env.DEPLOYMENT_MODE,
    sovereignModeFlag: process.env.SOVEREIGN_MODE,
    nodeEnv: process.env.NODE_ENV,
  });
}

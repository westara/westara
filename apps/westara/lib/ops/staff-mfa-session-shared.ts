import {
  appendCallbackQuery,
  safeAuthCallbackPath,
} from "@/lib/auth/auth-callback-shared";

/** Post-MFA destinations must not loop back into ops auth surfaces. */
const OPS_AUTH_LOOP_PATHS = new Set(["/ops/mfa", "/ops/login"]);

export function safeOpsCallbackPath(
  raw: string | null | undefined,
  fallback = "/ops",
): string {
  const value = safeAuthCallbackPath(raw, fallback);
  const pathOnly = value.split("?")[0]?.split("#")[0] ?? value;
  if (OPS_AUTH_LOOP_PATHS.has(pathOnly)) return fallback;
  return value;
}

export function buildStaffMfaGateRedirectPath(
  callbackPath: string,
  fallback = "/ops",
): string {
  return appendCallbackQuery(
    "/ops/mfa",
    safeOpsCallbackPath(callbackPath, fallback),
    fallback,
  );
}

export function buildOpsStaffLoginRedirectPath(
  callbackPath: string,
  fallback = "/ops",
): string {
  return appendCallbackQuery(
    "/ops/login",
    safeOpsCallbackPath(callbackPath, fallback),
    fallback,
  );
}

export type StaffMfaSessionLike =
  | {
      staffMfaVerified?: boolean;
    }
  | null
  | undefined;

export function isStaffMfaJwtVerified(session: StaffMfaSessionLike): boolean {
  return session?.staffMfaVerified === true;
}

export const STAFF_MFA_SESSION_REFRESH_FAILED =
  "Could not refresh your session. Try verifying again.";

/**
 * Pure Read vs Write classification for eToro /me scopes.
 * Fail closed: any :write grant is a Write key.
 */

export const ETORO_READ_SCOPES = [
  "etoro-public:real:read",
  "etoro-public:trade.real:read",
] as const;

export type EtoroMeProfile = {
  gcid?: number | null;
  realCid?: number | null;
  demoCid?: number | null;
  username?: string | null;
  scopes?: readonly string[] | null;
};

export type EtoroKeyValidationOk = {
  ok: true;
  realCid: string;
  username: string | null;
  cidLast4: string;
  scopes: string[];
};

export type EtoroKeyValidationFail = {
  ok: false;
  code:
    | "WRITE_KEY_REJECTED"
    | "READ_SCOPE_MISSING"
    | "DEMO_KEY_REJECTED"
    | "INVALID_KEY";
};

export type EtoroKeyValidationResult =
  | EtoroKeyValidationOk
  | EtoroKeyValidationFail;

export function normalizeEtoroScope(raw: string): string {
  return raw.trim().toLowerCase();
}

export function etoroScopeIsWrite(scope: string): boolean {
  const s = normalizeEtoroScope(scope);
  if (!s) return false;
  return s.includes(":write") || s.endsWith(":transfer");
}

export function etoroScopeIsRealRead(scope: string): boolean {
  const s = normalizeEtoroScope(scope);
  return (ETORO_READ_SCOPES as readonly string[]).includes(s);
}

export function cidLast4(realCid: string): string {
  const digits = realCid.replace(/\D/g, "");
  if (digits.length >= 4) return digits.slice(-4);
  return realCid.slice(-4).padStart(4, "0");
}

/**
 * Classify a /me payload. Missing realCid or empty scopes → INVALID_KEY.
 * Demo-only (no realCid) → DEMO_KEY_REJECTED.
 */
export function evaluateEtoroMeProfile(
  profile: EtoroMeProfile | null | undefined,
): EtoroKeyValidationResult {
  if (!profile) return { ok: false, code: "INVALID_KEY" };
  const scopes = (profile.scopes ?? [])
    .filter((s): s is string => typeof s === "string")
    .map((s) => s.trim())
    .filter(Boolean);
  if (scopes.some(etoroScopeIsWrite)) {
    return { ok: false, code: "WRITE_KEY_REJECTED" };
  }
  const realCidRaw = profile.realCid;
  const realCid =
    realCidRaw != null && Number.isFinite(Number(realCidRaw))
      ? String(Math.trunc(Number(realCidRaw)))
      : "";
  if (!realCid || realCid === "0") {
    return { ok: false, code: "DEMO_KEY_REJECTED" };
  }
  if (!scopes.some(etoroScopeIsRealRead)) {
    return { ok: false, code: "READ_SCOPE_MISSING" };
  }
  const username =
    typeof profile.username === "string" && profile.username.trim()
      ? profile.username.trim()
      : null;
  return {
    ok: true,
    realCid,
    username,
    cidLast4: cidLast4(realCid),
    scopes,
  };
}

export function etoroConnectEnabledFromEnv(
  raw: string | null | undefined,
): boolean {
  return raw?.trim().toLowerCase() === "true";
}

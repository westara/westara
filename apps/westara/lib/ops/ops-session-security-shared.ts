/**
 * Ops session security case.
 * Default view is a count and a last sign-in. Device and place stay hidden
 * until staff type a reason.
 */

export const OPS_SESSION_REASON_MIN = 10;

export const OPS_SESSION_REASON_MAX = 500;

export type OpsSessionCount = {
  userId: string;
  role: "owner" | "member";
  activeSessions: number;
  lastSignInAt: string | null;
};

export type OpsSessionRevealRow = {
  id: string;
  deviceLabel: string;
  place: string;
  createdAt: string;
  lastSeenAt: string;
};

export type OpsSessionHealth = {
  cleanupLastRunAt: string | null;
  cleanupSessionsRemoved: number | null;
  cleanupOk: boolean | null;
  newSignInMails7d: number;
};

export function parseOpsSessionReason(
  raw: string,
): { ok: true; reason: string } | { ok: false; error: string } {
  const reason = raw.trim().replace(/\s+/g, " ");
  if (reason.length < OPS_SESSION_REASON_MIN) {
    return {
      ok: false,
      error: `Schreib mindestens ${OPS_SESSION_REASON_MIN} Zeichen.`,
    };
  }
  if (reason.length > OPS_SESSION_REASON_MAX) {
    return { ok: false, error: "Der Grund ist zu lang." };
  }
  return { ok: true, reason };
}

/** City and country only. Missing headers stay “Unbekannter Ort”. */
export function approximateSessionPlace(
  city: string | null | undefined,
  country: string | null | undefined,
): string {
  const cityLabel = city?.trim() ?? "";
  const countryLabel = country?.trim() ?? "";
  if (cityLabel && countryLabel) return `${cityLabel}, ${countryLabel}`;
  if (cityLabel) return cityLabel;
  if (countryLabel) return countryLabel;
  return "Unbekannter Ort";
}

export function countActiveSessions(
  rows: readonly { revokedAt: string | null }[],
): number {
  return rows.filter((row) => row.revokedAt == null).length;
}

export function readSessionCleanupHealth(input: {
  createdAt: string | null;
  metadata: unknown;
}): Pick<
  OpsSessionHealth,
  "cleanupLastRunAt" | "cleanupSessionsRemoved" | "cleanupOk"
> {
  if (!input.createdAt) {
    return {
      cleanupLastRunAt: null,
      cleanupSessionsRemoved: null,
      cleanupOk: null,
    };
  }
  const meta =
    input.metadata && typeof input.metadata === "object"
      ? (input.metadata as Record<string, unknown>)
      : {};
  const removed = meta.sessionsDeleted;
  const ok = meta.ok;
  return {
    cleanupLastRunAt: input.createdAt,
    cleanupSessionsRemoved:
      typeof removed === "number" && Number.isFinite(removed) ? removed : null,
    cleanupOk: ok === true ? true : ok === false ? false : null,
  };
}

/**
 * Liveness probe contract — process/env only, never Postgres.
 * UptimeRobot hits GET /api/health/live so Neon can scale to zero.
 * Deep readiness is GET /api/health with Bearer CRON_SECRET (ops smoke).
 */

export type HealthLivePublicPayload = {
  live: true;
  ok: boolean;
};

/** 503 only for env/process misconfig — never for DB down or stale marks. */
export function healthLiveHttpStatus(envOk: boolean): 200 | 503 {
  return envOk ? 200 : 503;
}

/** Public body — no env error strings, role, or git SHA. */
export function buildHealthLivePublicPayload(
  envOk: boolean,
): HealthLivePublicPayload {
  return { live: true, ok: envOk };
}

export type HealthPublicPayload = {
  ok: boolean;
  db: "ok" | "error";
};

export function buildHealthPublicPayload(input: {
  dbOk: boolean;
  envOk: boolean;
}): HealthPublicPayload {
  const db: "ok" | "error" = input.dbOk ? "ok" : "error";
  return { ok: input.envOk && input.dbOk, db };
}

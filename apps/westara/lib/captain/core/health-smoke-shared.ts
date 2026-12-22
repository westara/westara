/** Client-safe health endpoint checks for deploy smoke tests. */

export type HealthSmokePayload = {
  db?: string;
  env?: { ok?: boolean; errors?: string[] };
  databaseRole?: string | null;
  migrations?: { ok?: boolean };
  stale?: boolean;
};

export type HealthSmokeResult =
  | { ok: true; summary: string }
  | { ok: false; summary: string; failures: string[] };

export function assessHealthTenOfTen(
  payload: HealthSmokePayload,
): HealthSmokeResult {
  const failures: string[] = [];

  if (payload.db !== "ok") {
    failures.push(`db is "${payload.db ?? "missing"}" (expected "ok")`);
  }
  if (payload.env?.ok !== true) {
    const errors = payload.env?.errors?.join("; ") ?? "env.ok is not true";
    failures.push(`env not ok (${errors})`);
  }
  if (payload.databaseRole !== "captain_app") {
    failures.push(
      `databaseRole is "${payload.databaseRole ?? "missing"}" (expected "captain_app")`,
    );
  }
  if (payload.migrations?.ok !== true) {
    failures.push("migrations.ok is not true");
  }
  if (payload.stale !== false) {
    failures.push(`stale is ${String(payload.stale)} (expected false)`);
  }

  if (failures.length === 0) {
    return {
      ok: true,
      summary:
        "Health 10/10 — db ok, env ok, captain_app, migrations ok, stale false",
    };
  }

  return {
    ok: false,
    summary: `Health check failed (${failures.length} issue${failures.length === 1 ? "" : "s"})`,
    failures,
  };
}

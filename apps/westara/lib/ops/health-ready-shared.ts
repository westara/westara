/**
 * Readiness contract for self-hosted containers (Docker, StartOS).
 *
 * Ready means the app can serve: settings, database, migrations and the
 * runtime role are right. Price age is left out on purpose, so a dead price
 * job never restarts the app.
 */

export type HealthReadyChecks = {
  env: boolean;
  db: boolean;
  migrations: boolean;
  /** The app connects as captain_app, so row-level security applies. */
  role: boolean;
};

export type HealthReadyPayload = {
  ready: boolean;
  checks: HealthReadyChecks;
};

/** Public body: booleans only, no error text, role name or version. */
export function buildHealthReadyPayload(
  checks: HealthReadyChecks,
): HealthReadyPayload {
  return {
    ready: checks.env && checks.db && checks.migrations && checks.role,
    checks,
  };
}

/**
 * UptimeRobot operator deep links — link-out only (no product API).
 * SSOT: docs/ops.md § External uptime (UptimeRobot).
 */

/** Operator dashboard (login required). Open in a new tab from Ops. */
export const UPTIMEROBOT_DASHBOARD_URL =
  "https://dashboard.uptimerobot.com/" as const;

/** Short UI label for the deep link. */
export const UPTIMEROBOT_DASHBOARD_LABEL = "UptimeRobot" as const;

/**
 * Production liveness URL for UptimeRobot — process/env only, no Postgres.
 * Expect HTTP 200 when the app process is up; 503 on env misconfig.
 * Deep DB/migrations/marks: GET /api/health (ops smoke, not this monitor).
 */
export const WESTARA_PRODUCTION_HEALTH_URL =
  "https://app.westara.io/api/health/live" as const;

/** Accessible name for the dashboard deep link control. */
export function uptimeRobotDashboardLinkAriaLabel(): string {
  return "Open UptimeRobot dashboard (external)";
}

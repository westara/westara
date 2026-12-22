/**
 * Jobs that open Postgres on production — derived from the Ops jobs catalog.
 */

import { OPS_JOB_CATALOG } from "@/lib/ops/ops-jobs-catalog-shared";
import { WESTARA_PRODUCTION_HEALTH_URL } from "@/lib/ops/uptime-robot-shared";

export type NeonWakeCron = {
  path: string;
  schedule: string;
  label: string;
};

/** Crons that hit tenant or service DB (wake compute if it was idle). */
export const NEON_WAKE_CRONS: readonly NeonWakeCron[] = OPS_JOB_CATALOG.filter(
  (row) => row.wakesNeon,
).map((row) => ({
  path: row.cronPath,
  schedule: row.schedule,
  label: row.label,
}));

export function uptimeRobotHitsLiveProbe(url: string): boolean {
  try {
    const path = new URL(url).pathname.replace(/\/+$/, "");
    return path.endsWith("/health/live");
  } catch {
    return url.includes("/api/health/live");
  }
}

export function defaultUptimeRobotMonitorUrl(): string {
  return WESTARA_PRODUCTION_HEALTH_URL;
}

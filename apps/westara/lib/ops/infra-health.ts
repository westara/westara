/**
 * Ops payment infrastructure health report with short in-process cache.
 * Metadata only — never secrets.
 */
import "server-only";

import { runOpsInfraHealthProbes } from "@/lib/ops/infra-health-probe";
import type { OpsInfraHealthReport } from "@/lib/ops/infra-health-shared";

/** Best-effort in-process cache (per serverless instance). */
const CACHE_TTL_MS = 45_000;

let cached: { at: number; report: OpsInfraHealthReport } | null = null;
/** Coalesce concurrent cold probes (Cockpit + panel + prefetch stampede). */
let inFlight: Promise<OpsInfraHealthReport> | null = null;

/**
 * Cached snapshot for GET / Cockpit.
 * Pass `forceRefresh: true` to bypass cache (POST probe).
 */
export async function buildOpsInfraHealthReport(options?: {
  forceRefresh?: boolean;
}): Promise<OpsInfraHealthReport> {
  const force = Boolean(options?.forceRefresh);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.report;
  }

  if (!force && inFlight) {
    return inFlight;
  }

  const run = runOpsInfraHealthProbes()
    .then((report) => {
      cached = { at: Date.now(), report };
      return report;
    })
    .finally(() => {
      inFlight = null;
    });

  if (!force) {
    inFlight = run;
  }

  return run;
}

/** Test helper — clear cache between unit tests if needed. */
export function clearOpsInfraHealthCacheForTests(): void {
  cached = null;
  inFlight = null;
}

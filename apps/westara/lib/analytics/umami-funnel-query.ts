import "server-only";

import type { FunnelWeek } from "@/lib/analytics/funnel-shared";
import {
  loadUmamiAttributionMetrics,
  loadUmamiFunnelWeeks,
  type UmamiFunnelLoad,
} from "@/lib/analytics/umami-funnel-load";
import {
  blankUmamiEvents,
  parseUmamiFunnelConfig,
  UMAMI_FUNNEL_UNAVAILABLE_NOTE,
  type UmamiAttributionSnapshot,
} from "@/lib/analytics/umami-funnel-shared";
import { logger } from "@/lib/logger";

/** Ops funnel columns from the self-hosted Umami API. Never throws. */
export async function loadUmamiFunnel(
  weeks: readonly FunnelWeek[],
): Promise<UmamiFunnelLoad> {
  const config = parseUmamiFunnelConfig(process.env);
  try {
    return await loadUmamiFunnelWeeks({ weeks, config });
  } catch (error) {
    logger.warn("ops.funnel.umami_unavailable", {
      name: error instanceof Error ? error.name : "error",
    });
    return {
      connected: false,
      weeks: weeks.map((week) => ({ ...week })),
      events: blankUmamiEvents(),
      note: UMAMI_FUNNEL_UNAVAILABLE_NOTE,
    };
  }
}

/** Optional Umami UTM + Help page metrics over the rolling window. Never throws. */
export async function loadUmamiAttribution(
  windowDays = 28,
  now = new Date(),
): Promise<UmamiAttributionSnapshot | null> {
  const config = parseUmamiFunnelConfig(process.env);
  if (!config) return null;
  try {
    return await loadUmamiAttributionMetrics({ config, windowDays, now });
  } catch (error) {
    logger.warn("ops.funnel.umami_attribution_unavailable", {
      name: error instanceof Error ? error.name : "error",
    });
    return null;
  }
}

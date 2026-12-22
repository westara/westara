import "server-only";

import type { FunnelWeek } from "@/lib/analytics/funnel-shared";
import {
  loadUmamiFunnelWeeks,
  type UmamiFunnelLoad,
} from "@/lib/analytics/umami-funnel-load";
import {
  blankUmamiEvents,
  parseUmamiFunnelConfig,
  UMAMI_FUNNEL_UNAVAILABLE_NOTE,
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

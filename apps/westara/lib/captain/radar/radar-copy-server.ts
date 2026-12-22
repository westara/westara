import "server-only";

import { getTranslations } from "next-intl/server";

import {
  formatRadarPhaseLabel,
  type RadarScanFormatCopy,
  type RadarScanMeta,
} from "@/lib/captain/radar/radar-shared";

export async function getRadarScanFormatCopy(): Promise<RadarScanFormatCopy> {
  const t = await getTranslations("radar.scan");

  return {
    lastScanNever: t("lastScanNever"),
    phaseNoFleet: t("phase.noFleet"),
    phaseScored: t.raw("phase.scored"),
    phaseScoredWithAvg: t.raw("phase.scoredWithAvg"),
    badgeScanning: t("badge.scanning"),
    badgeScanningProgress: t.raw("badge.scanningProgress"),
    badgeScored: t.raw("badge.scored"),
    pendingHistoryZero: t.raw("pendingHistory.zero"),
    pendingHistoryPartial: t.raw("pendingHistory.partial"),
  };
}

export async function formatRadarPhaseForPage(
  meta: Pick<RadarScanMeta, "scannedCount" | "scoredCount" | "avgScore">,
): Promise<string> {
  const copy = await getRadarScanFormatCopy();
  return formatRadarPhaseLabel(meta, copy);
}

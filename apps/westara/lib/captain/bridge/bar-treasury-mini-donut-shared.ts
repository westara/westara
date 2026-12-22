/** Tiny treasury donut for the sticky top bar — client-safe. */

import type { BarTreasuryPct } from "@/lib/captain/bridge/bar-allocation-copy-shared";
import {
  TREASURY_RING_SLICE_ORDER,
  TREASURY_RING_START_DEG,
  type TreasuryRingSlice,
} from "@/lib/captain/bridge/treasury-ring-order-shared";

export type TreasuryDonutSliceKey = TreasuryRingSlice;

export type TreasuryDonutSegment = {
  key: TreasuryDonutSliceKey;
  pct: number;
  startAngle: number;
  endAngle: number;
};

export function buildBarTreasuryDonutSegments(
  treasury: BarTreasuryPct,
): TreasuryDonutSegment[] {
  const slices = TREASURY_RING_SLICE_ORDER.map((key) => ({
    key,
    pct: Math.max(0, treasury[`${key}Pct`] ?? 0),
  }));
  const total = slices.reduce((sum, slice) => sum + slice.pct, 0);
  if (total <= 0) return [];

  let cursor = TREASURY_RING_START_DEG;
  const segments: TreasuryDonutSegment[] = [];

  for (const slice of slices) {
    if (slice.pct <= 0) continue;
    const sweep = (slice.pct / total) * 360;
    const endAngle = cursor + (sweep >= 360 ? 359.99 : sweep);
    segments.push({
      key: slice.key,
      pct: slice.pct,
      startAngle: cursor,
      endAngle,
    });
    cursor = endAngle;
  }

  return segments;
}

function polarPoint(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

/** SVG annulus sector path (outer → inner arc). */
export function treasuryDonutSlicePath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = endAngle - startAngle;
  if (sweep <= 0) return "";

  const outerStart = polarPoint(cx, cy, outerRadius, endAngle);
  const outerEnd = polarPoint(cx, cy, outerRadius, startAngle);
  const innerEnd = polarPoint(cx, cy, innerRadius, startAngle);
  const innerStart = polarPoint(cx, cy, innerRadius, endAngle);
  const largeArc = sweep > 180 ? 1 : 0;

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 0 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 1 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

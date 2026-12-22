"use client";

import type { BarTreasuryPct } from "@/lib/captain/bridge/bar-allocation-copy-shared";
import {
  buildBarTreasuryDonutSegments,
  treasuryDonutSlicePath,
} from "@/lib/captain/bridge/bar-treasury-mini-donut-shared";
import { cn } from "@/lib/utils";

type BarTreasuryMiniDonutProps = {
  treasury: BarTreasuryPct;
  className?: string;
  /** Accessible label — parent usually sets aria on the badge. */
  "aria-hidden"?: boolean;
};

const CX = 8;
const CY = 8;
const OUTER_R = 7;
const INNER_R = 4;

export function BarTreasuryMiniDonut({
  treasury,
  className,
  "aria-hidden": ariaHidden = true,
}: BarTreasuryMiniDonutProps) {
  const segments = buildBarTreasuryDonutSegments(treasury);

  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("captain-bar-treasury-donut", className)}
      aria-hidden={ariaHidden}
      focusable="false"
    >
      <title>Treasury allocation</title>
      {segments.length === 0 ? (
        <circle
          cx={CX}
          cy={CY}
          r={OUTER_R - 0.5}
          className="captain-bar-treasury-donut__ring"
          fill="none"
          strokeWidth={1.25}
        />
      ) : (
        segments.map((segment) => (
          <path
            key={segment.key}
            d={treasuryDonutSlicePath(
              CX,
              CY,
              OUTER_R,
              INNER_R,
              segment.startAngle,
              segment.endAngle,
            )}
            className={cn(
              "captain-bar-treasury-donut__slice",
              `captain-bar-treasury-donut__slice--${segment.key}`,
            )}
          />
        ))
      )}
    </svg>
  );
}

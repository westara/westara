import type { ReactNode } from "react";

import {
  type BridgePlanGauge as BridgePlanGaugeData,
  bridgePlanGaugePoint,
} from "@/lib/captain/bridge/bridge-plan-gauge-shared";
import { CAPTAIN_STATUS_POSITIVE_TEXT } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

/** Half ring over the top, radius 52, centred on (60, 60) in a 120 × 64 box. */
const ARC = "M8 60 A52 52 0 0 1 112 60";
/** Paper between two segments, as a share of the ring. */
const GAP = 0.008;

function dash(length: number): string {
  return `${Math.max(length, 0.002)} 2`;
}

/**
 * Übersicht household plan gauge — the website's household-book ring in the
 * app (2026-12-20). Categories in gold shades, largest first; the free
 * part of the plan in green while within plan. The ring is decorative: the
 * figure and the room line beside it carry the numbers for screen readers.
 */
export function BridgePlanGauge({
  gauge,
  figure,
  roomLabel = null,
  pace = null,
  masked = false,
  className,
}: {
  gauge: BridgePlanGaugeData;
  /** Spent share of the plan („91 %“), already formatted. */
  figure: ReactNode;
  /** „285,40 € Luft im Plan“ — only while within plan. */
  roomLabel?: string | null;
  /** Open-month calendar pace (0–1): a quiet tick on the ring. */
  pace?: number | null;
  /** Privacy mode: neutral track, no category split. */
  masked?: boolean;
  className?: string;
}) {
  const showRoom = !masked && gauge.room != null && gauge.end < 1;
  const paceInner =
    !masked && pace != null ? bridgePlanGaugePoint(pace, 45) : null;
  const paceOuter =
    !masked && pace != null ? bridgePlanGaugePoint(pace, 59) : null;
  return (
    <div
      className={cn("bridge-plan-gauge", className)}
      data-bridge-plan-gauge={
        masked ? "masked" : gauge.room != null ? "within" : "over"
      }
    >
      <svg
        className="bridge-plan-gauge__ring"
        viewBox="0 0 120 64"
        aria-hidden="true"
        focusable="false"
      >
        {masked ? (
          <path className="bridge-plan-gauge__track" d={ARC} />
        ) : (
          <>
            {gauge.parts.map((part) => (
              <path
                key={part.key}
                className="bridge-plan-gauge__seg"
                data-tone={part.tone}
                d={ARC}
                pathLength={1}
                strokeDasharray={dash(part.length - GAP)}
                strokeDashoffset={-part.start}
              />
            ))}
            {showRoom ? (
              <path
                className="bridge-plan-gauge__room-arc"
                d={ARC}
                pathLength={1}
                strokeDasharray={dash(1 - gauge.end)}
                strokeDashoffset={-gauge.end}
              />
            ) : null}
            {paceInner && paceOuter ? (
              <line
                className="bridge-plan-gauge__pace"
                x1={paceInner.x}
                y1={paceInner.y}
                x2={paceOuter.x}
                y2={paceOuter.y}
              />
            ) : null}
          </>
        )}
      </svg>
      <span className="bridge-plan-gauge__text">
        <span className="bridge-plan-gauge__value">{figure}</span>
        {showRoom && roomLabel ? (
          <span
            className={cn(
              "bridge-plan-gauge__room",
              CAPTAIN_STATUS_POSITIVE_TEXT,
            )}
          >
            {roomLabel}
          </span>
        ) : null}
      </span>
    </div>
  );
}

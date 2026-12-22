"use client";

import { type ReactNode, useEffect, useState } from "react";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/utils";

const SIZE = 148;
const STROKE = 10;

function ringPaint(tone: "gold" | "muted" | "positive"): {
  stroke: string;
  opacity: number;
} {
  if (tone === "positive") {
    return { stroke: "var(--captain-positive)", opacity: 1 };
  }
  if (tone === "gold") {
    return { stroke: "var(--captain-gold)", opacity: 1 };
  }
  return { stroke: "var(--muted-foreground)", opacity: 0.55 };
}

function paceTick(
  pacePercent: number,
  size: number,
  radius: number,
  stroke: number,
): { x1: number; y1: number; x2: number; y2: number } | null {
  if (pacePercent <= 0 || pacePercent >= 100) return null;
  const theta = (pacePercent / 100) * Math.PI * 2;
  const cx = size / 2;
  const cy = size / 2;
  const inner = radius - stroke * 0.2;
  const outer = radius + stroke * 0.85;
  return {
    x1: cx + inner * Math.cos(theta),
    y1: cy + inner * Math.sin(theta),
    x2: cx + outer * Math.cos(theta),
    y2: cy + outer * Math.sin(theta),
  };
}

/**
 * One glance for a savings goal.
 * Gold is open progress. Positive is a reached goal. A missed date stays muted.
 * A zero-length stroke with a round cap would draw a dot, so 0% draws the track only.
 * The arc draws once, then eases when the percent changes. A date tick marks
 * where the balance should be today.
 */
export function SavingsGoalRing({
  percent,
  label,
  tone,
  size = SIZE,
  stroke = STROKE,
  hideProgress = false,
  pacePercent = null,
  color = null,
  children,
}: {
  percent: number;
  label: string;
  tone: "gold" | "muted" | "positive";
  size?: number;
  stroke?: number;
  /** Wealth eye: keep the track, drop the arc so the percent is not still visible. */
  hideProgress?: boolean;
  /** 1–99. Where today should sit on the ring. */
  pacePercent?: number | null;
  /** CSS colour for the arc instead of the tone's (dashboard: gold to green). */
  color?: string | null;
  children: ReactNode;
}) {
  const reduce = usePrefersReducedMotion();
  const [drawn, setDrawn] = useState(false);
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dash = (clamped / 100) * circ;
  const paint = ringPaint(tone);
  const tick =
    hideProgress || pacePercent == null
      ? null
      : paceTick(pacePercent, size, radius, stroke);

  useEffect(() => {
    if (reduce) return;
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, [reduce]);

  const showArc = !hideProgress && clamped > 0;
  const settled = reduce || drawn;
  const offset = settled ? circ - dash : circ;

  return (
    <div
      className={cn("relative mx-auto", size === SIZE && "size-[148px]")}
      style={size === SIZE ? undefined : { width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="size-full -rotate-90 motion-reduce:transition-none"
        role={hideProgress ? undefined : "img"}
        aria-label={hideProgress ? undefined : label}
        aria-hidden={hideProgress || undefined}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-border"
        />
        {showArc ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap={settled ? "round" : "butt"}
            stroke={color ?? paint.stroke}
            opacity={paint.opacity}
            style={{
              strokeDasharray: `${circ} ${circ}`,
              strokeDashoffset: offset,
              transition: reduce
                ? "none"
                : "stroke-dashoffset var(--duration-captain-enter) var(--ease-captain-out)",
            }}
          />
        ) : null}
        {tick ? (
          <line
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke="var(--foreground)"
            strokeWidth={1.5}
            strokeLinecap="round"
            data-testid="savings-goal-pace-tick"
          />
        ) : null}
      </svg>
      <div
        className={cn(
          "pointer-events-none absolute inset-0 flex items-center justify-center text-center",
          size > SIZE ? "px-3" : size < SIZE ? "px-1" : "px-6",
        )}
      >
        {children}
      </div>
    </div>
  );
}

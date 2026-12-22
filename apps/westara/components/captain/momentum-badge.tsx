"use client";

import { Minus, TrendingDown, TrendingUp } from "lucide-react";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { FleetMomentum } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

type MomentumBadgeProps = {
  momentum: FleetMomentum;
  className?: string;
  /** Focus identity — quieter pill, no hover lift. */
  density?: "default" | "compact";
};

function signalStyles(signal: FleetMomentum["signal"]) {
  switch (signal) {
    case "strong":
      return {
        badge: "momentum-badge-strong",
        icon: TrendingUp,
        label: "Strong",
        ring: "from-[var(--captain-positive)] to-[var(--captain-positive-text)]",
      };
    case "weak":
      return {
        badge: "momentum-badge-weak",
        icon: TrendingDown,
        label: "Weak",
        ring: "from-[var(--captain-crimson)] to-[var(--captain-crimson)]",
      };
    default:
      return {
        badge: "momentum-badge-neutral",
        icon: Minus,
        label: "Neutral",
        ring: "from-[var(--captain-gold)] to-[var(--captain-gold-dim)]",
      };
  }
}

function fmt(v: number | null, suffix = "") {
  if (v == null) return "—";
  return `${v.toFixed(v % 1 === 0 ? 0 : 2)}${suffix}`;
}

export function MomentumBadge({
  momentum,
  className,
  density = "default",
}: MomentumBadgeProps) {
  const score = momentum.score;
  if (score == null) {
    return (
      <span className={cn("text-xs text-muted-foreground", className)}>—</span>
    );
  }

  const inferred =
    momentum.signal ??
    (score >= 70 ? "strong" : score >= 40 ? "neutral" : "weak");
  const { badge, icon: Icon, label, ring } = signalStyles(inferred);
  const compact = density === "compact";

  return (
    <Tooltip>
      <TooltipTrigger
        render={<span />}
        aria-label={`Momentum score ${Math.round(score)}, ${label}`}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        className={cn(
          "group relative inline-flex cursor-default items-center rounded-full border font-mono font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
          compact
            ? "h-6 gap-0.5 px-1.5 captain-type-meta"
            : "gap-1 px-2 py-0.5 text-xs transition-transform duration-150 hover:scale-[1.03] motion-reduce:transition-none motion-reduce:hover:scale-100",
          badge,
          className,
        )}
      >
        <span
          className={cn(
            "absolute inset-0 rounded-full bg-gradient-to-r opacity-0 transition-opacity duration-200 group-hover:opacity-20",
            ring,
          )}
          aria-hidden
        />
        <Icon className="relative size-3" aria-hidden />
        <span className="relative">{Math.round(score)}</span>
      </TooltipTrigger>
      <TooltipContent variant="panel" side="top" className="max-w-xs gap-1.5">
        <p className="font-semibold">
          Momentum {Math.round(score)} · {label}
        </p>
        <div className="space-y-0.5 font-mono tabular-nums text-muted-foreground">
          <p>RSI (14): {fmt(momentum.rsi14)}</p>
          <p>MACD: {fmt(momentum.macd)}</p>
          <p>MACD Signal: {fmt(momentum.macdSignal)}</p>
          <p>52w Strength: {fmt(momentum.strength52w, "%")}</p>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

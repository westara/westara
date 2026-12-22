"use client";

import { ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";

import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  type FleetMoveWhisperParts,
  fleetMoveToneValue,
  formatFleetMoveWhisper,
} from "@/lib/captain/fleet/fleet-focus-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

type FleetMoveWhisperProps = FleetMoveWhisperParts & {
  currency: string;
  className?: string;
  /** Day-direction glyph — Focus last-price stack only. */
  showArrow?: boolean;
};

function MoveArrow({ value }: { value: number | null }) {
  if (value == null || value === 0) {
    return <ArrowUpRight className="size-4 shrink-0 opacity-40" aria-hidden />;
  }
  if (value > 0) {
    return <TrendingUp className="size-4 shrink-0" aria-hidden />;
  }
  return <TrendingDown className="size-4 shrink-0" aria-hidden />;
}

/** Quiet signed € · % under a Focus primary (since purchase or vs previous day). */
export function FleetMoveWhisper({
  amount,
  pct,
  currency,
  className,
  showArrow = false,
}: FleetMoveWhisperProps) {
  const formatLocale = useFormatLocale();
  const line = formatFleetMoveWhisper({ amount, pct, currency }, formatLocale);
  if (!line) return null;

  const tone = fleetMoveToneValue({ amount, pct });

  return (
    <span
      className={cn(
        "captain-type-meta inline-flex items-center gap-1 whitespace-nowrap font-mono tabular-nums",
        fleetPnlClass(tone),
        className,
      )}
    >
      {showArrow ? <MoveArrow value={tone} /> : null}
      <FormattedNumericText text={line} />
    </span>
  );
}

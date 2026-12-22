"use client";

import { GitMerge } from "lucide-react";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  type FleetConsolidationHint,
  fleetConsolidationShortLabel,
  fleetConsolidationTooltip,
} from "@/lib/captain/fleet/fleet-consolidation-shared";
import { cn } from "@/lib/utils";

type FleetAccountConsolidationHintProps = {
  consolidation: FleetConsolidationHint;
  className?: string;
};

/** Subtle depot-consolidation cue beside the Fleet account label. */
export function FleetAccountConsolidationHint({
  consolidation,
  className,
}: FleetAccountConsolidationHintProps) {
  const shortLabel = fleetConsolidationShortLabel(consolidation);
  if (!shortLabel) return null;

  return (
    <Tooltip>
      <TooltipTrigger
        render={<span />}
        className={cn(
          "inline-flex max-w-full items-center gap-0.5 rounded-sm px-0.5 text-xs font-medium tracking-wide text-muted-foreground/80 transition-colors hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/35",
          className,
        )}
        aria-label={fleetConsolidationTooltip(consolidation)}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <GitMerge className="size-2.5 shrink-0 opacity-70" aria-hidden />
        <span className="truncate">{shortLabel}</span>
      </TooltipTrigger>
      <TooltipContent variant="panel" className="max-w-xs leading-relaxed">
        {fleetConsolidationTooltip(consolidation)}
      </TooltipContent>
    </Tooltip>
  );
}

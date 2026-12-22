"use client";

import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { preciousMetalClassFromInstrument } from "@/lib/captain/bridge/precious-metal-class-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

/** Quiet metal word for a quoted certificate. Null for every other row. */
export function FleetPreciousMetalMark({
  row,
  className,
}: {
  row: Pick<FleetRow, "assetClass" | "instrumentIsin" | "name" | "symbol">;
  className?: string;
}) {
  const fleetCopy = useFleetCopy();
  const metal = preciousMetalClassFromInstrument({
    isin: row.instrumentIsin,
    name: row.name,
    assetClass: row.assetClass,
    symbol: row.symbol,
  });
  if (!metal) return null;
  return (
    <span
      className={cn(
        "captain-type-meta shrink-0 text-muted-foreground",
        className,
      )}
    >
      {fleetCopy.preciousMetal.metalLabel(metal.metal)}
    </span>
  );
}

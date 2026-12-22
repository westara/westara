"use client";

/**
 * Lazy public entry for the position sheet.
 * Recharts + sheet chrome load on first open (or idle preload), not with the
 * Fleet table bundle. Implementation: `./fleet/fleet-position-sheet`.
 */
import dynamic from "next/dynamic";

export type { PositionSheetData } from "./fleet/fleet-position-sheet";

export const FleetPositionSheet = dynamic(
  () =>
    import("./fleet/fleet-position-sheet").then((m) => m.FleetPositionSheet),
  { ssr: false },
);

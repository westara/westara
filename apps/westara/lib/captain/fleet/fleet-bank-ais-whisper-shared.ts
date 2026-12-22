import type { FleetViewMode } from "@/lib/captain/fleet/fleet-shared";

/** Open Banking Holen line on Holdings — hidden on BTC (not a bank product). */
export type BankAisFleetWhisperSurface = "actuals" | "logbook" | "accounts";

export function bankAisFleetWhisperSurface(
  view: FleetViewMode,
): BankAisFleetWhisperSurface | null {
  if (view === "btc" || view === "xbt") return null;
  if (view === "cash") return "actuals";
  if (view === "equities") return "logbook";
  return "accounts";
}

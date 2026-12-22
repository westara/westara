/** Client-safe P&L bar scaling and display preference — no database imports. */

export const PNL_VISUAL_BARS_STORAGE_KEY = "captain-pnl-visual-bars";

export function readPnlVisualBarsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const value = sessionStorage.getItem(PNL_VISUAL_BARS_STORAGE_KEY);
    if (value === "false") return false;
    if (value === "true") return true;
  } catch {
    return true;
  }
  return true;
}

export function writePnlVisualBarsEnabled(enabled: boolean): void {
  try {
    sessionStorage.setItem(PNL_VISUAL_BARS_STORAGE_KEY, String(enabled));
  } catch {
    // ignore
  }
}

/** Largest |P&L| in the visible row set — bar lengths scale to this. */
export function computeMaxAbsPnl(
  values: Iterable<number | null | undefined>,
): number {
  let max = 0;
  for (const value of values) {
    if (value == null || !Number.isFinite(value)) continue;
    const abs = Math.abs(value);
    if (abs > max) max = abs;
  }
  return max;
}

export function pnlBarFillPct(
  value: number | null | undefined,
  maxAbs: number,
): number {
  if (value == null || !Number.isFinite(value) || maxAbs <= 0) return 0;
  return Math.min(100, (Math.abs(value) / maxAbs) * 100);
}

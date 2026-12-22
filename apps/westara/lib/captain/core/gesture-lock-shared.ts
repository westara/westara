import { GESTURE_HYSTERESIS_PX } from "@/lib/captain/core/gesture-physics-shared";

export type GestureAxis = "x" | "y";
export type GestureLockMode = "both" | "positive" | "negative";
export type GestureLockState = "pending" | "locked" | "ignored";

/** After ~10 px, lock to the dominant axis (and optional positive-only). */
export function resolveAxisLock(args: {
  deltaX: number;
  deltaY: number;
  axis: GestureAxis;
  hysteresisPx?: number;
  lock?: GestureLockMode;
}): GestureLockState {
  const hysteresis = args.hysteresisPx ?? GESTURE_HYSTERESIS_PX;
  const mode = args.lock ?? "both";
  const main = args.axis === "x" ? args.deltaX : args.deltaY;
  const cross = args.axis === "x" ? args.deltaY : args.deltaX;
  const absMain = Math.abs(main);
  const absCross = Math.abs(cross);
  if (absMain < hysteresis && absCross < hysteresis) return "pending";
  if (mode === "positive" && main < 0) return "ignored";
  if (mode === "negative" && main > 0) return "ignored";
  if (absCross > absMain) return "ignored";
  return "locked";
}

/**
 * Identity 0px transform on pointerdown beats Base UI `data-ending-style`
 * if the lock is later ignored (scroll / cross-axis) and never cleared.
 * Re-grab only when a settle is still on screen.
 */
export function pointerDownWriteOffset(liveOffset: number): number | null {
  return liveOffset === 0 ? null : liveOffset;
}

/**
 * Handle / header always. Body only when a scrollable ancestor is at rest
 * (overscroll-from-top). No ancestor → not a dismiss surface (composer, footer).
 */
export function shouldCaptureSheetDrag(args: {
  fromHandle: boolean;
  /** `null` when the pointer is not inside a scrollable ancestor of the sheet. */
  scrollTop: number | null;
}): boolean {
  if (args.fromHandle) return true;
  if (args.scrollTop == null) return false;
  return args.scrollTop <= 0;
}

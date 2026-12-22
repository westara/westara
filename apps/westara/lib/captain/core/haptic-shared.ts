/** Gentle mobile tap feedback when rules auto-apply (no-op on desktop). */

export function captainHapticPulse(pattern: number | number[] = 12): void {
  if (typeof navigator === "undefined" || !navigator.vibrate) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore unsupported environments
  }
}

/** Light tap for nav and chrome controls. */
export function captainHapticTap(): void {
  captainHapticPulse(8);
}

/** Double-tap pattern for successful saves and reconciles. */
export function captainHapticSuccess(): void {
  captainHapticPulse([12, 36, 12]);
}

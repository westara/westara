/**
 * Client-safe keyboard shortcut labels (⌘ vs Ctrl).
 * SSR / first paint: neutral dual label avoids hydration mismatch.
 */

export type PlatformShortcutFlavor = "apple" | "other" | "unknown";

/** Neutral label safe for SSR and first client paint. */
export const PLATFORM_SEARCH_SHORTCUT_NEUTRAL = "⌘K / Ctrl+K";

export function detectPlatformShortcutFlavor(): PlatformShortcutFlavor {
  if (typeof navigator === "undefined") return "unknown";
  const source = navigator.platform || navigator.userAgent || "";
  return /Mac|iPhone|iPad|iPod/i.test(source) ? "apple" : "other";
}

export function platformSearchShortcutLabel(
  flavor: PlatformShortcutFlavor,
  appleLabel: string,
  otherLabel: string,
): string {
  if (flavor === "apple") return appleLabel;
  if (flavor === "other") return otherLabel;
  return PLATFORM_SEARCH_SHORTCUT_NEUTRAL;
}

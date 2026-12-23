/**
 * WCAG contrast helpers for brand color policy (pure, no DOM).
 * Gold is accent-only; body contrast must use navy / foreground.
 */

function parseHex(hex: string): { r: number; g: number; b: number } {
  const raw = hex.trim().replace(/^#/, "");
  if (raw.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(raw)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return {
    r: Number.parseInt(raw.slice(0, 2), 16),
    g: Number.parseInt(raw.slice(2, 4), 16),
    b: Number.parseInt(raw.slice(4, 6), 16),
  };
}

/**
 * `color` as seen on `groundHex`: `rgba()` is mixed with the ground, a hex
 * comes back as it is. For places that cannot paint translucency (mail).
 */
export function opaqueColor(color: string, groundHex: string): string {
  if (color.startsWith("#")) {
    parseHex(color);
    return color;
  }
  const channels = color.match(/^rgba\(([^)]+)\)$/)?.[1]?.split(",");
  const [r, g, b, a] = (channels ?? []).map((part) => Number(part.trim()));
  if (r === undefined || g === undefined || b === undefined || !(a && a <= 1)) {
    throw new Error(`Invalid color: ${color}`);
  }
  const ground = parseHex(groundHex);
  const mix = (over: number, under: number) =>
    Math.round(over * a + under * (1 - a))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${mix(r, ground.r)}${mix(g, ground.g)}${mix(b, ground.b)}`;
}

function channelLuminance(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance (0–1) per WCAG 2.x. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

/** Contrast ratio between two sRGB hex colors (≥1). */
export function contrastRatio(
  foregroundHex: string,
  backgroundHex: string,
): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export const WCAG_AA_NORMAL_TEXT = 4.5;
export const WCAG_AA_LARGE_TEXT = 3;

/**
 * Unique donut fills for Positionen equities.
 * Stable preferred hue via symbol hash; collisions probe to a free slot
 * so TSLA/BKNG never share a colour in the same chart.
 * Palette keeps clear CIE76 ΔE from Bitcoin orange so AMZN ≠ BTC.
 */

import { CAPTAIN_BTC_ORANGE } from "@/lib/captain/core/chart-colors-shared";

/**
 * Soft distinct hues — enough for top-N equities without rainbow noise.
 * No warm orange/amber near {@link CAPTAIN_BTC_ORANGE} (#F7931A).
 */
export const BRIDGE_HOLDING_EQUITY_FILLS = [
  "hsl(217 72% 56%)",
  "hsl(172 42% 40%)",
  "hsl(262 42% 56%)",
  "hsl(340 42% 52%)",
  "hsl(225 48% 52%)",
  "hsl(195 42% 44%)",
  "hsl(145 32% 40%)",
  "hsl(95 28% 40%)",
  "hsl(310 36% 48%)",
  "hsl(205 55% 42%)",
  "hsl(190 38% 40%)",
  "hsl(160 28% 38%)",
] as const;

/** Minimum CIE76 ΔE between an equity slice and Bitcoin orange. */
export const BRIDGE_ALLOC_MIN_BTC_DELTA_E = 40;

export const BRIDGE_HOLDING_KIND_FILL = {
  cash: "hsl(215 14% 52%)",
  btc: CAPTAIN_BTC_ORANGE,
  xbt: "#3d4f86",
  other: "hsl(0 0% 48%)",
} as const;

type Lab = readonly [number, number, number];

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function rgbToLab(rgb: readonly [number, number, number]): Lab {
  const r = srgbChannelToLinear(rgb[0]);
  const g = srgbChannelToLinear(rgb[1]);
  const b = srgbChannelToLinear(rgb[2]);
  let x = r * 0.4124564 + g * 0.3575761 + b * 0.1804375;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  let z = r * 0.0193339 + g * 0.119192 + b * 0.9503041;
  x /= 0.95047;
  z /= 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return null;
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hslToRgb(
  h: number,
  sPct: number,
  lPct: number,
): [number, number, number] {
  const s = sPct / 100;
  const l = lPct / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
  };
  return [
    Math.round(f(0) * 255),
    Math.round(f(8) * 255),
    Math.round(f(4) * 255),
  ];
}

function parseCssColorToRgb(color: string): [number, number, number] | null {
  const hex = hexToRgb(color);
  if (hex) return hex;
  const hsl = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/i.exec(
    color.trim(),
  );
  if (!hsl) return null;
  return hslToRgb(Number(hsl[1]), Number(hsl[2]), Number(hsl[3]));
}

/** CIE76 ΔE between two CSS colours (hex or `hsl(h s% l%)`). */
export function cssColorDeltaE76(a: string, b: string): number {
  const rgbA = parseCssColorToRgb(a);
  const rgbB = parseCssColorToRgb(b);
  if (!rgbA || !rgbB) return Number.POSITIVE_INFINITY;
  const labA = rgbToLab(rgbA);
  const labB = rgbToLab(rgbB);
  return Math.hypot(labA[0] - labB[0], labA[1] - labB[1], labA[2] - labB[2]);
}

/** True when a slice fill is far enough from Bitcoin orange. */
export function isFillFarFromBitcoinOrange(
  fill: string,
  minDeltaE = BRIDGE_ALLOC_MIN_BTC_DELTA_E,
): boolean {
  return cssColorDeltaE76(fill, CAPTAIN_BTC_ORANGE) >= minDeltaE;
}

/** Preferred palette index for a ticker (stable across rank shifts). */
export function holdingEquityFillIndex(symbol: string): number {
  let hash = 0;
  const s = symbol.toUpperCase();
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return hash % BRIDGE_HOLDING_EQUITY_FILLS.length;
}

/**
 * Assign fills so every equity key in `symbols` gets a distinct colour.
 * Non-equity kinds are ignored (caller applies cash/btc/other fills).
 * Skips any palette slot within {@link BRIDGE_ALLOC_MIN_BTC_DELTA_E} of BTC.
 */
export function assignUniqueHoldingEquityFills(
  symbols: readonly { key: string; symbol: string }[],
): Map<string, string> {
  const fills = new Map<string, string>();
  const used = new Set<number>();
  const n = BRIDGE_HOLDING_EQUITY_FILLS.length;

  for (const row of symbols) {
    let idx = holdingEquityFillIndex(row.symbol);
    let attempts = 0;
    while (attempts < n) {
      const candidate =
        BRIDGE_HOLDING_EQUITY_FILLS[idx] ?? BRIDGE_HOLDING_KIND_FILL.other;
      if (!used.has(idx) && isFillFarFromBitcoinOrange(candidate)) {
        break;
      }
      idx = (idx + 1) % n;
      attempts += 1;
    }
    used.add(idx);
    fills.set(
      row.key,
      BRIDGE_HOLDING_EQUITY_FILLS[idx] ?? BRIDGE_HOLDING_KIND_FILL.other,
    );
  }
  return fills;
}

/**
 * Recharts `paddingAngle` (degrees) for an even ~`gapPx` gap at `outerRadius`.
 * gap / circumference * 360° = gap / (2πr) * 360 = gap * 180 / (πr).
 */
export function allocationDonutPaddingAngle(
  outerRadius: number,
  gapPx = 2,
): number {
  if (!(outerRadius > 0) || !(gapPx > 0)) return 0;
  return (gapPx * 180) / (Math.PI * outerRadius);
}

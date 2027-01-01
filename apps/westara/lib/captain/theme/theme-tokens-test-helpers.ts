/**
 * Resolves a theme's colour tokens from globals.css the way the cascade does
 * (`:root`, then `.dark`, then the palette's own blocks), for contrast tests.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  APP_THEME_PALETTE_DEFAULT,
  type AppThemePaletteId,
} from "@/lib/captain/theme/app-palette-shared";
import type { CaptainResolvedTheme } from "@/lib/captain/theme/theme-preference-shared";

type Rgb = [number, number, number];

const css = readFileSync(
  path.join(process.cwd(), "app/globals.css"),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

/** Every top-level rule whose selector is exactly `selector`, in order. */
function declarations(selector: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const rule of css.matchAll(/^([^\s@{}][^{}]*?)\s*\{([^{}]*)\}/gm)) {
    const selectors = (rule[1] ?? "").split(",").map((part) => part.trim());
    if (!selectors.includes(selector)) continue;
    for (const line of (rule[2] ?? "").matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
      found.set(line[1] ?? "", (line[2] ?? "").replace(/\s+/g, " ").trim());
    }
  }
  return found;
}

function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((c) =>
      Math.round(Math.min(1, Math.max(0, c)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function fromHex(hex: string): Rgb {
  return [1, 3, 5].map(
    (i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255,
  ) as Rgb;
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return toHex([f(0), f(8), f(4)]);
}

function oklchToHex(l: number, c: number, h: number): string {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return toHex(
    [
      4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
      -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
      -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
    ].map((v) => {
      const on = Math.max(0, v);
      return on <= 0.0031308 ? on * 12.92 : 1.055 * on ** (1 / 2.4) - 0.055;
    }) as Rgb,
  );
}

/** Reads opaque colours as lowercase hex; throws on anything it cannot. */
export function themeTokens(
  palette: AppThemePaletteId,
  mode: CaptainResolvedTheme,
): (name: string) => string {
  const selectors = [":root", ...(mode === "dark" ? [".dark"] : [])];
  if (palette !== APP_THEME_PALETTE_DEFAULT) {
    for (const attribute of ["[data-palette]", `[data-palette="${palette}"]`]) {
      selectors.push(
        mode === "dark"
          ? `html.dark${attribute}`
          : `html${attribute}:not(.dark)`,
      );
    }
  }
  const tokens = new Map(selectors.flatMap((s) => [...declarations(s)]));

  const expand = (value: string): string =>
    value.replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
      const next = tokens.get(name);
      if (next === undefined) throw new Error(`${name} is not set`);
      return expand(next);
    });

  return (name) => {
    const value = expand(`var(${name})`);
    if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
    const [x = 0, y = 0, z = 0, alpha] = (value.match(/[\d.]+/g) ?? []).map(
      Number,
    );
    if (alpha === undefined && value.startsWith("hsl(")) {
      return hslToHex(x, y / 100, z / 100);
    }
    if (alpha === undefined && value.startsWith("oklch(")) {
      return oklchToHex(x, y, z);
    }
    throw new Error(`${palette} ${mode} ${name}: cannot read ${value}`);
  };
}

function luminance(hex: string): number {
  const [r, g, b] = fromHex(hex).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

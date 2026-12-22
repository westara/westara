import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Card zhMKLu8: the FX footer on /fleet (`fleet-fx-whisper`) must reach WCAG AA
 * 4.5:1 for normal text in light and dark. Tailwind `/NN` renders as
 * `color-mix(in oklab, c NN%, transparent)`; the browser paints that alpha over
 * the page in sRGB, which is what this test models.
 */
type Rgb = [number, number, number];
const AA_NORMAL_TEXT = 4.5;
const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const encode = (v: number) =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
const decode = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

function oklchToSrgb(L: number, C: number, hDeg: number): Rgb {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => clamp(encode(clamp(v)))) as Rgb;
}

function hslToSrgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const t: Rgb =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return t.map((v) => v + m) as Rgb;
}

function parseColor(value: string): Rgb {
  const v = value.trim();
  let m = /^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(v);
  if (m) {
    const L = m[1].endsWith("%") ? Number.parseFloat(m[1]) / 100 : Number(m[1]);
    return oklchToSrgb(L, Number(m[2]), Number(m[3]));
  }
  m = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/.exec(v);
  if (m) return hslToSrgb(Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100);
  throw new Error(`unsupported colour: ${value}`);
}

/** First `--name: value;` inside the block that starts at `selector {`. */
function token(css: string, selector: string, name: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`selector not found: ${selector}`);
  const end = css.indexOf("\n}", start);
  const block = css.slice(start, end);
  const direct = new RegExp(`--${name}:\\s*([^;]+);`).exec(block);
  if (!direct) throw new Error(`--${name} not in ${selector}`);
  const value = direct[1].trim();
  const ref = /^var\(--([\w-]+)\)$/.exec(value);
  return ref ? token(css, selector, ref[1]) : value;
}

function resolveHslVars(css: string, selector: string, value: string): string {
  return value.replace(/var\(--([\w-]+)\)/g, (_, name: string) =>
    token(css, selector, name),
  );
}

function over(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return fg.map((v, i) => v * alpha + bg[i] * (1 - alpha)) as Rgb;
}

function luminance([r, g, b]: Rgb) {
  return 0.2126 * decode(r) + 0.7152 * decode(g) + 0.0722 * decode(b);
}

function contrast(a: Rgb, b: Rgb) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const css = read("app/globals.css");
const whisper = read("components/captain/fleet/fleet-fx-whisper.tsx");
const hook = read("hooks/use-fleet-fx-pair-lines.ts");

function footerMutedOpacity(): number {
  // Non-stale branch of the whisper class list.
  const m =
    /stale\s*\?\s*"[^"]*"\s*:\s*"text-muted-foreground(?:\/(\d+))?"/.exec(
      whisper,
    );
  if (!m) throw new Error("FX footer colour class not found");
  return m[1] ? Number(m[1]) / 100 : 1;
}

const themes = {
  light: ":root",
  dark: ".dark",
} as const;

describe("FX footer contrast (card zhMKLu8)", () => {
  for (const [theme, selector] of Object.entries(themes)) {
    it(`is ≥ ${AA_NORMAL_TEXT}:1 in ${theme}`, () => {
      const bg = parseColor(
        resolveHslVars(css, selector, token(css, selector, "background")),
      );
      const fg = parseColor(token(css, selector, "muted-foreground"));
      const ratio = contrast(over(fg, footerMutedOpacity(), bg), bg);
      expect(ratio).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
    });
  }

  it("drops the dead compact path", () => {
    expect(whisper).not.toMatch(/compact/i);
    expect(hook).not.toMatch(/compact/i);
  });
});

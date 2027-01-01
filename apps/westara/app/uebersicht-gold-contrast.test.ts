/**
 * Übersicht premium pass + L-01 on #330:
 * every small gold / muted text token passes 4.5:1 on every Übersicht
 * surface, light and dark; the hero and the chart line pass 3:1. Reads the
 * tokens straight from globals.css so a later edit cannot drift silently.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "globals.css"), "utf8");

type Rgb = [number, number, number];

function hex(value: string): Rgb {
  const h = value.trim().replace("#", "");
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function ratio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** `color-mix(in srgb, fg p%, transparent)` painted over `bg`. */
function over(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return fg.map((c, i) => c * alpha + (bg[i] ?? 0) * (1 - alpha)) as Rgb;
}

/** `oklch(L C H)` as sRGB, the way the browser paints it. */
function oklch(value: string): Rgb {
  const [l = 0, c = 0, h = 0] = (value.match(/[\d.]+/g) ?? []).map(Number);
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ].map((v) => {
    const on = Math.min(1, Math.max(0, v));
    const s = on <= 0.0031308 ? on * 12.92 : 1.055 * on ** (1 / 2.4) - 0.055;
    return s * 255;
  }) as Rgb;
}

/** `name` from the first top-level `selector {` block that declares it. */
function token(
  selector: string,
  name: string,
  value = "#[0-9a-fA-F]{6}",
): string {
  const re = new RegExp(`${name}:\\s*(${value})`);
  let at = css.indexOf(`\n${selector} {`);
  while (at >= 0) {
    const body = css.slice(at, css.indexOf("\n}", at + 1));
    const match = body.match(re);
    if (match?.[1]) return match[1];
    at = css.indexOf(`\n${selector} {`, at + 1);
  }
  throw new Error(`${selector} ${name} not found`);
}

const LIGHT = {
  page: hex("#FCFAF4"),
  card: hex("#FFFDF9"),
  chip: hex("#FFFFFF"),
  track: hex("#EFEBE2"),
};
const DARK = {
  page: hex("#10100E"),
  card: hex("#262422"),
  chip: hex("#2A2D33"),
};
/** Light --captain-gold is hsl(43 58% 42%) = #A9862D. */
const LIGHT_GOLD = hex("#A9862D");
const DARK_GOLD = hex(token(".dark", "--captain-gold"));

describe("Übersicht gold tokens meet WCAG (PREMIUM-PASS §4)", () => {
  const light = {
    goldText: hex(token(":root", "--gold-text")),
    lossMuted: hex(token(":root", "--loss-muted")),
    ink2: hex(token(":root", "--ink-2")),
  };
  const dark = {
    goldText: hex(token(".dark", "--gold-text")),
    lossMuted: hex(token(".dark", "--loss-muted")),
    ink2: hex(token(".dark", "--ink-2")),
  };

  it("uses the approved hex values", () => {
    expect(token(":root", "--gold-text").toLowerCase()).toBe("#806620");
    expect(token(":root", "--loss-muted").toLowerCase()).toBe("#9a4a3c");
    expect(token(".dark", "--loss-muted").toLowerCase()).toBe("#d99a94");
  });

  it("small text ≥4.5:1 on every light surface", () => {
    for (const [name, fg] of Object.entries(light)) {
      for (const [surface, bg] of Object.entries(LIGHT)) {
        expect(ratio(fg, bg), `${name} on ${surface}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  it("small text ≥4.5:1 on every dark surface", () => {
    for (const [name, fg] of Object.entries(dark)) {
      for (const [surface, bg] of Object.entries(DARK)) {
        expect(ratio(fg, bg), `${name} on ${surface}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  it("small gold text ≥4.5:1 on the light page and the pills on it", () => {
    for (const name of ["--background", "--card", "--muted"]) {
      const bg = oklch(token(":root", name, "oklch\\([^)]+\\)"));
      expect(ratio(light.goldText, bg), name).toBeGreaterThanOrEqual(4.5);
      // The hero gold is for large text only.
      expect(ratio(LIGHT_GOLD, bg), name).toBeLessThan(4.5);
    }
  });

  it("hero (large text) and chart line ≥3:1 on the page", () => {
    expect(ratio(LIGHT_GOLD, LIGHT.page)).toBeGreaterThanOrEqual(3);
    expect(ratio(DARK_GOLD, DARK.page)).toBeGreaterThanOrEqual(3);
  });

  it("AA gold passes inside the Noch pill (14 % gold tint on cream)", () => {
    for (const bg of [LIGHT.page, LIGHT.card]) {
      const pill = over(LIGHT_GOLD, 0.14, bg);
      expect(ratio(light.goldText, pill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("gold labels on cream use the AA gold, not only on hover", () => {
  const ruleStart = css.indexOf(
    "html:not(.dark) .bridge-page-calm .bridge-account-card__all,",
  );
  const rule = css.slice(ruleStart, css.indexOf("}", ruleStart) + 1);

  it("the rule covers the “Alle” link at rest", () => {
    expect(ruleStart).toBeGreaterThanOrEqual(0);
    expect(rule).toContain(
      "html:not(.dark) .bridge-page-calm .bridge-recent-activity-link--all,",
    );
    expect(rule).toMatch(/color:\s*var\(--gold-text\);/);
  });

  it("the old 3.37:1 pair is what the rule replaces", () => {
    expect(ratio(LIGHT_GOLD, LIGHT.card)).toBeLessThan(4.5);
    expect(
      ratio(hex(token(":root", "--gold-text")), LIGHT.card),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("light active tab label uses the AA gold", () => {
    expect(css).toMatch(
      /html:not\(\.dark\) \.captain-mobile-nav__item--active \.captain-mobile-nav__label,[\s\S]{0,160}color: var\(--gold-text\);/,
    );
  });
});

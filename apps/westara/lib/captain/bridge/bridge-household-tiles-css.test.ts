/**
 * Haushalts-Geldfluss guard: type scale, the phone header and the Saldo
 * chart's hover figure, and touch-reachable KPI sparkles.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { BRIDGE_CASHFLOW_TREND_MONTHS } from "@/lib/captain/bridge/bridge-cashflow-trend-shared";

const css = readFileSync(
  path.resolve(__dirname, "../../../app/globals.css"),
  "utf8",
)
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\s+/g, " ");

type Rule = { selector: string; body: string; index: number };

const RULES: Rule[] = (() => {
  const out: Rule[] = [];
  const re = /([^{};]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    out.push({
      selector: (m[1] ?? "").trim(),
      body: (m[2] ?? "").trim(),
      index: m.index,
    });
  }
  return out;
})();

/** Index ranges of `@media (max-width: 767px) { … }` blocks. */
const PHONE_RANGES: [number, number][] = (() => {
  const out: [number, number][] = [];
  const marker = "@media (max-width: 767px) {";
  for (
    let at = css.indexOf(marker);
    at >= 0;
    at = css.indexOf(marker, at + 1)
  ) {
    let depth = 0;
    let i = at + marker.length - 1;
    for (; i < css.length; i++) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    out.push([at, i]);
  }
  return out;
})();

const onPhone = (rule: Rule) =>
  PHONE_RANGES.some(([a, b]) => rule.index > a && rule.index < b);
const outsideMedia = (rule: Rule) => !onPhone(rule);

function rules(
  selectorPart: string,
  where: (rule: Rule) => boolean = () => true,
): Rule[] {
  return RULES.filter(
    (rule) => rule.selector.includes(selectorPart) && where(rule),
  );
}

describe("Haushalts-Geldfluss tiles (P3 §4d)", () => {
  it("phone type scale stays as live", () => {
    const sectionLabel = rules(".bridge-section-label", outsideMedia).find(
      (rule) => rule.selector === ".bridge-section-label",
    );
    expect(sectionLabel?.body).toContain("font-size: 1rem");
    expect(sectionLabel?.body).toContain("font-weight: 600");
    expect(sectionLabel?.body).toContain("text-transform: none");
    const subtitle = rules(
      ".bridge-instrument-header__subtitle",
      outsideMedia,
    ).find((rule) => rule.selector === ".bridge-instrument-header__subtitle");
    expect(subtitle?.body).toContain("font-size: 0.8125rem");

    const phone = (part: string, decl: string) =>
      rules(part, onPhone).some((rule) => rule.body.includes(decl));
    expect(
      phone(".bridge-instrument-header__mode", "justify-content: center"),
    ).toBe(true);
    expect(
      phone(
        ".bridge-cashflow-trend--tile .bridge-cashflow-trend__hover",
        "font-size: 1rem",
      ),
    ).toBe(true);
  });

  it("keeps the Haushalt hero eye and phone dev values at touch and legible sizes", () => {
    const eyeHit = rules(".bridge-hh-hero__eye::after").find(
      (rule) => rule.selector === ".bridge-hh-hero__eye::after",
    );
    expect(eyeHit?.body).toContain("inset: -0.5rem");
    expect(css).toContain(
      ".bridge-category-watch__dev-value { font-size: 0.875rem; }",
    );
  });

  it("the Saldo chart keeps six bars", () => {
    expect(BRIDGE_CASHFLOW_TREND_MONTHS).toBe(6);
  });

  it("keeps Haushalts-Geldfluss KPI sparkles tappable on touch", () => {
    const touch = rules(
      ".bridge-cashflow-section .explain-number-link--icon",
      onPhone,
    ).find((rule) => rule.body.includes("display: inline-flex"));
    expect(touch).toBeDefined();
    expect(css).toContain(
      ".bridge-cashflow-section .fleet-kpi--bridge .explain-number-link--icon",
    );
    expect(css).toContain(
      ".bridge-cashflow-section .fleet-kpi--bridge:hover .explain-number-link--icon",
    );
  });
});

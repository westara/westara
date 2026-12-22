import { describe, expect, it } from "vitest";

import {
  effectiveOpacity,
  parseCascadeRules,
  resolveDeclared,
} from "./css-cascade-shared";

const el = (tag: string, ...classes: string[]) => ({ tag, classes });

describe("css-cascade-shared", () => {
  const css = `
    @layer theme, base, components, utilities;
    /* a .x { opacity: .1 } comment */
    @layer components {
      .unit { opacity: 0.72; font-size: .72em; }
      .row .unit { font-size: .9em; }
      .hero .unit { opacity: 1; }
      .unit:hover { opacity: .2; }
      .row > .unit { opacity: .3; }
      @media (min-width: 40rem) { .wide .unit { opacity: .5; } }
    }
    @layer utilities { .fade { opacity: .5; } }
    html:not(.dark) .hero .unit { color: red; }
  `;
  const rules = parseCascadeRules(css);
  const unitIn = (...ancestors: string[]) => [
    el("html"),
    ...ancestors.map((c) => el("div", c)),
    el("span", "unit"),
  ];

  it("specificity then source order inside a layer", () => {
    expect(resolveDeclared(rules, unitIn(), "opacity")?.value).toBe("0.72");
    expect(resolveDeclared(rules, unitIn("hero"), "opacity")?.value).toBe("1");
    expect(resolveDeclared(rules, unitIn("row"), "font-size")?.value).toBe(
      ".9em",
    );
  });

  it("ignores hover, child combinators and comments; keeps @media", () => {
    expect(effectiveOpacity(rules, unitIn("row"))).toBeCloseTo(0.72);
    expect(effectiveOpacity(rules, unitIn("wide"))).toBeCloseTo(0.5);
  });

  it("stacks ancestor opacity and honours :not(.dark)", () => {
    expect(effectiveOpacity(rules, unitIn("fade", "hero"))).toBeCloseTo(0.5);
    expect(resolveDeclared(rules, unitIn("hero"), "color")?.value).toBe("red");
    const darkChain = [
      el("html", "dark"),
      el("div", "hero"),
      el("span", "unit"),
    ];
    expect(resolveDeclared(rules, darkChain, "color")).toBeNull();
  });
});

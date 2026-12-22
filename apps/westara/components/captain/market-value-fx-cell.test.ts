import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.join(process.cwd(), "components/captain/market-value-fx-cell.tsx"),
  "utf8",
);

describe("MarketValueFxCell", () => {
  it("uses a span tooltip trigger so it can render inside fleet row buttons", () => {
    expect(source).toContain("render={<span />}");
    expect(source).not.toMatch(/TooltipTrigger[\s\S]*type="button"/);
  });

  it("keeps primary market value at money-critical floor (≥ text-sm / 14 px)", () => {
    expect(source).toContain("font-mono text-sm font-semibold tabular-nums");
    expect(source).not.toMatch(/font-mono text-\[13px\]/);
  });

  it("uses a theme-aware stacked FX panel instead of the inverted one-line shell", () => {
    expect(source).toContain('variant="panel"');
    expect(source).not.toContain("CurrencyBadge");
  });
});

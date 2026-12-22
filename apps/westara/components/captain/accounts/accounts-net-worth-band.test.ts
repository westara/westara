import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  arcPath,
  formatAccountsInventoryLine,
  netWorthGrossRepeatsTotal,
} from "@/components/captain/accounts/accounts-net-worth-band";

describe("Konten summary card", () => {
  it("hides the gross line when it repeats net worth", () => {
    expect(netWorthGrossRepeatsTotal(250_000.5, 250_000.5)).toBe(true);
    expect(netWorthGrossRepeatsTotal(260_000, 250_000.5)).toBe(false);
  });

  it("builds the compact count line and skips an empty source split", () => {
    expect(
      formatAccountsInventoryLine(
        "21 Konten",
        "18 verbunden · 3 manuell",
        "12 Depot-Positionen",
      ),
    ).toBe("21 Konten · 18 verbunden · 3 manuell · 12 Depot-Positionen");
    expect(
      formatAccountsInventoryLine("21 Konten", null, "12 Depot-Positionen"),
    ).toBe("21 Konten · 12 Depot-Positionen");
  });

  it("prints ring arcs to 3 decimals so server and client match", () => {
    const d = arcPath(42, 0.637, 0.363);
    expect(d).toMatch(
      /^M -?\d+\.\d{3} -?\d+\.\d{3} A 42 42 0 [01] 1 -?\d+\.\d{3} -?\d+\.\d{3}$/,
    );
    const again = arcPath(42, 0.637, 0.363);
    expect(again).toBe(d);
  });

  it("paints the ring, the legend, and the bar mini-ring from one token each", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    for (const token of [
      "--captain-alloc-cash",
      "--captain-alloc-investments",
      "--captain-alloc-bitcoin",
    ]) {
      expect(css).toContain(token);
    }
    expect(css).toContain("stroke: var(--captain-alloc-cash)");
    expect(css).toContain("background: var(--captain-alloc-investments)");
    expect(css).toContain("fill: var(--captain-alloc-bitcoin)");
    const legend = css.slice(
      css.indexOf(".accounts-nw-band__legend {"),
      css.indexOf(".accounts-nw-band__clear {"),
    );
    expect(legend).toContain("grid-template-columns: subgrid");
    expect(legend).toContain("max-content max-content 1rem");
    expect(legend).toContain("grid-column: 2 / 5");
    expect(legend).toContain("justify-self: end");
    expect(legend).toContain("text-align: right");
    const clearAt = css.indexOf(".accounts-nw-band__clear {");
    const clear = css.slice(clearAt, clearAt + 420);
    expect(clear).toContain("grid-column: 5");
    expect(clear).not.toContain("text-decoration");
    expect(css).toContain("stroke: var(--captain-alloc-membership)");
    expect(css).toContain("background: var(--captain-alloc-membership)");
    expect(css).toContain("stroke: var(--captain-alloc-bausparen)");
    expect(css).toContain("background: var(--captain-alloc-bausparen)");
    expect(css).not.toContain(
      "fill: color-mix(in srgb, hsl(217 78% 62%) 58%, transparent)",
    );
  });

  it("resolves the allocation bitcoin sleeve to the Bitcoin orange token", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    const allocations = css.match(/--captain-alloc-bitcoin:\s*[^;]+;/g);
    // Light and dark roots. The Brand Lab force-light copy lives in brand-lab.css.
    expect(allocations).toEqual([
      "--captain-alloc-bitcoin: var(--captain-btc);",
      "--captain-alloc-bitcoin: var(--captain-btc);",
    ]);
    expect(css).not.toMatch(/#8e3010|#ce6218/i);
    expect(css).toContain("color: var(--captain-btc-text)");
    expect(css).not.toContain("stroke: var(--captain-btc-text)");
    expect(css).not.toContain("fill: var(--captain-btc-text)");
  });
});

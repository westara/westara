import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BridgePlanGauge } from "@/components/captain/bridge/bridge-plan-gauge";
import { buildBridgePlanGauge } from "@/lib/captain/bridge/bridge-plan-gauge-shared";

const MIX = [
  { category: "Wohnen", weightPct: 50 },
  { category: "Lebensmittel", weightPct: 30 },
  { category: "Mobilität", weightPct: 20 },
];

function render(
  input: { expenseActual: number; expensePlanned: number },
  props: { masked?: boolean; pace?: number | null } = {},
): string {
  const gauge = buildBridgePlanGauge({ ...input, spendGravity: MIX });
  if (!gauge) throw new Error("expected a gauge");
  return renderToStaticMarkup(
    <BridgePlanGauge
      gauge={gauge}
      figure="91 %"
      roomLabel="285,40 € Luft im Plan"
      masked={props.masked}
      pace={props.pace}
    />,
  );
}

function count(html: string, needle: string): number {
  return html.split(needle).length - 1;
}

describe("BridgePlanGauge", () => {
  it("within plan: gold segments, the free plan in green, the room line beside", () => {
    const html = render({ expenseActual: 2914.6, expensePlanned: 3200 });
    expect(html).toContain('data-bridge-plan-gauge="within"');
    expect(count(html, "bridge-plan-gauge__seg")).toBe(3);
    expect(html).toContain('data-tone="0"');
    expect(count(html, "bridge-plan-gauge__room-arc")).toBe(1);
    expect(html).toContain("285,40 € Luft im Plan");
    expect(html).toContain("captain-status-positive-text");
  });

  it("over plan: categories only, no green arc, no room line", () => {
    const html = render({ expenseActual: 3840, expensePlanned: 3200 });
    expect(html).toContain('data-bridge-plan-gauge="over"');
    expect(count(html, "bridge-plan-gauge__seg")).toBe(3);
    expect(html).not.toContain("bridge-plan-gauge__room-arc");
    expect(html).not.toContain("Luft im Plan");
  });

  it("no spending yet: an all-green ring and the full plan as room", () => {
    const html = render({ expenseActual: 0, expensePlanned: 3200 });
    expect(html).not.toContain("bridge-plan-gauge__seg");
    expect(html).toContain('stroke-dasharray="1 2"');
    expect(html).toContain("Luft im Plan");
  });

  it("privacy mode: neutral track only, no split and no room line", () => {
    const html = render(
      { expenseActual: 2914.6, expensePlanned: 3200 },
      { masked: true, pace: 0.6 },
    );
    expect(html).toContain('data-bridge-plan-gauge="masked"');
    expect(html).toContain("bridge-plan-gauge__track");
    expect(html).not.toContain("bridge-plan-gauge__seg");
    expect(html).not.toContain("bridge-plan-gauge__room");
    expect(html).not.toContain("bridge-plan-gauge__pace");
  });

  it("open month: a pace tick on the ring", () => {
    const html = render(
      { expenseActual: 1000, expensePlanned: 3200 },
      { pace: 0.5 },
    );
    expect(count(html, "bridge-plan-gauge__pace")).toBe(1);
  });

  it("keeps the ring out of the accessibility tree; the figures are text", () => {
    const html = render({ expenseActual: 2914.6, expensePlanned: 3200 });
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain("91 %");
  });
});

describe("plan gauge styles", () => {
  const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");

  it("reads palette roles: chart gold, the dashboard room green", () => {
    expect(css).toContain("--captain-growth: #49df80;");
    // Dashboards paint through roles, so a palette change is one place.
    expect(css).toContain("--dash-room: var(--captain-growth);");
    expect(css).toMatch(
      /\.bridge-plan-gauge__seg \{\n\s+stroke: var\(--captain-gold\);/,
    );
    expect(css).toMatch(
      /\.bridge-plan-gauge__room-arc \{\n\s+stroke: var\(--dash-room\);/,
    );
  });

  it("keeps green scarce: the repaid bar is not green", () => {
    expect(css).toMatch(
      /\.bridge-loan-repaid__fill \{[^}]*background: var\(--dash-accent\);/,
    );
    expect(css.match(/var\(--captain-growth\)/g) ?? []).toHaveLength(1);
  });

  it("draws in only without reduced motion", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\n\s+\.bridge-plan-gauge__ring \{\n\s+animation: bridge-plan-gauge-draw/,
    );
  });
});

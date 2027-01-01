import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = process.cwd();

function source(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

describe("Übersicht eye", () => {
  it("hides every printed figure on the page, not only the wealth total", () => {
    const kpi = source("components/captain/bridge/bridge-kpi-section.tsx");
    expect(kpi).toContain("masked={maskAmounts}");
    expect(kpi).toContain("unsettledMaskedLine");

    const trend = source(
      "components/captain/bridge/bridge-net-worth-trend.tsx",
    );
    expect(trend).toContain("BridgePrivacyDots");
    // The chip's % is not an amount and stays; the scrubbed amount is masked.
    expect(trend).toContain('<span className="bridge-wealth-hero__mask">');

    const charts = [
      source("components/captain/bridge/bridge-charts.tsx"),
      source("components/captain/bridge/bridge-allocation-donut.tsx"),
    ].join("\n");
    expect(charts).toContain("maskProductAmounts");
    expect(charts).toContain("bridge-allocation-center__value");
    expect(charts).toContain("bridge-allocation-legend-pct");

    for (const rel of [
      "components/captain/bridge/bridge-account-card.tsx",
      "components/captain/bridge/bridge-illiquid-loan-sheet.tsx",
      "components/captain/bridge/bridge-recent-activity.tsx",
      "components/captain/bridge/bridge-cashflow-overview.tsx",
      "components/captain/bridge/bridge-cashflow-trend.tsx",
      "components/captain/bridge/family-wealth-household-overview.tsx",
      "components/captain/bridge/family-wealth-live-moment.tsx",
      "components/captain/cfo/cfo-pack-cards.tsx",
      "components/captain/captains-bar.tsx",
    ]) {
      expect(source(rel), rel).toContain("BridgePrivacyDots");
    }

    expect(source("components/captain/captains-bar.tsx")).toContain(
      "isCaptainBridgeRoute(pathname)",
    );
    expect(source("components/captain/cfo/cfo-pack-cards.tsx")).toContain(
      "maskAmounts = false",
    );
  });
});

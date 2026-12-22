import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const globalsCss = readFileSync(
  path.join(process.cwd(), "app/globals.css"),
  "utf8",
);
const exportHost = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/reports/reports-export-host.tsx",
  ),
  "utf8",
);
const accounts = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/accounts-settings-table.tsx",
  ),
  "utf8",
);
const realized = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/reports/realized-summary-panel.tsx",
  ),
  "utf8",
);
const realizedChart = readFileSync(
  path.join(process.cwd(), "components/captain/reports/realized-pnl-chart.tsx"),
  "utf8",
);
const kpiCard = readFileSync(
  path.join(process.cwd(), "components/captain/kpi-card.tsx"),
  "utf8",
);
const dividends = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/reports/dividends-report-panel.tsx",
  ),
  "utf8",
);
const closedCells = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/reports/closed-positions-table-cells.tsx",
  ),
  "utf8",
);

describe("reports phone chrome", () => {
  const block = globalsCss.slice(
    globalsCss.lastIndexOf("reports-phone-chrome"),
  );

  it("keeps the phone bar opaque without a viewport height lock", () => {
    expect(block).toContain("reports-phone-chrome");
    expect(block).toMatch(/\.captain-bar--calm \{[^}]*backdrop-filter:\s*none/);
    expect(block).toMatch(
      /\.captain-bar--calm::before \{[^}]*backdrop-filter:\s*none/,
    );
    expect(block).toMatch(
      /\.captain-bar--calm,\s*\.captain-bar--calm::before\s*\{[^}]*-webkit-backdrop-filter:\s*none/,
    );
    expect(block).toContain(".captain-page.reports-phone-page");
    expect(block).toContain(".captain-page.sachwerte-page");
    expect(block).toContain(".reports-tab__label");
    expect(block).toMatch(
      /\.reports-tab__label\s*\{[^}]*white-space:\s*nowrap/,
    );
    const narrowTabs = block.slice(block.lastIndexOf("max-width: 359px"));
    expect(narrowTabs).toMatch(
      /\.reports-tab__label\s*\{[^}]*white-space:\s*normal/,
    );
    // A long label widens its own column; a row that still does not fit
    // scrolls inside the rail, never the page.
    expect(block).toMatch(
      /\.reports-tabs\s*\{[^}]*minmax\(max-content,\s*1fr\)[^}]*overflow-x:\s*auto/,
    );
    // The scroll box clips vertically too: the rail line and the gold
    // underline stay inside it.
    expect(block).toMatch(
      /\.reports-tabs\s*\{[^}]*overflow-x:\s*auto[^}]*border-bottom:\s*0[^}]*box-shadow:\s*inset 0 -1px 0/,
    );
    expect(block).toMatch(/\.reports-tab\s*\{[^}]*margin-bottom:\s*0/);
    expect(block).not.toContain("overflow-wrap: anywhere");
    expect(block).not.toMatch(/96dvh|100vh/);
    expect(globalsCss).not.toMatch(/--captain-sheet-safe-top\s*:/);
    expect(globalsCss).not.toMatch(/--captain-sheet-safe-bottom\s*:/);
  });

  it("marks report pages and only the Sachwerte surface", () => {
    expect(exportHost).toContain('className="reports-phone-page"');
    expect(accounts).toContain('surfaceView === "illiquid" ? "sachwerte-page"');
  });

  it("shows each realized net once and opens the year from the row", () => {
    expect(realized).toContain("yearLogbookAria");
    expect(realized).not.toContain("openYearSales");
    expect(realized).not.toContain("accent");
    expect(realizedChart).toContain("CHART_CAPTAIN_GOLD");
    expect(realizedChart).toContain("CHART_NET_PNL");
    expect(realizedChart).toContain("useIsMobile");
    expect(realizedChart).toMatch(
      /isMobile \? CHART_CAPTAIN_GOLD : CHART_NET_PNL/,
    );
    expect(realizedChart).toContain("allowEscapeViewBox");
    expect(realizedChart).toContain(
      "allowEscapeViewBox={isMobile ? { x: false, y: false } : undefined}",
    );
    expect(realizedChart).toContain(
      "font-mono text-sm font-semibold capitalize transition-colors md:text-xs",
    );
    expect(kpiCard).toContain('hasLabelChrome && "pr-11 md:pr-9"');
  });

  it("gives the closed view-path control a 44px hit", () => {
    expect(closedCells).toContain(
      "captain-touch col-span-2 mt-1 flex min-h-11",
    );
    expect(closedCells).toContain("copy.closed.chart.viewPath");
  });

  it("keeps the dividend year grid on desktop and a two-line row on the phone", () => {
    expect(dividends).toContain("function DividendYearMobileCard");
    expect(dividends).toContain(
      'REPORTS_SUMMARY_TABLE_SHELL_CLASS,\n          "captain-desktop-only"',
    );
  });
});

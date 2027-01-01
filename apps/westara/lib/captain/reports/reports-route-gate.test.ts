import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const appRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const read = (rel: string) => readFileSync(path.join(appRoot, rel), "utf8");

function expectBefore(source: string, earlier: string, later: string) {
  const earlyAt = source.indexOf(earlier);
  const lateAt = source.indexOf(later);
  expect(earlyAt, earlier).toBeGreaterThan(-1);
  expect(lateAt, later).toBeGreaterThan(earlyAt);
}

describe("reports routes stay behind the plan gate", () => {
  it("opens /reports on Free, but loads no choices and no report", () => {
    const source = read("app/(captain)/reports/(overview)/page.tsx");
    expectBefore(
      source,
      "(await canViewReports(userId))\n    ? await loadReportChoices(",
      "loadReportDownload({",
    );
    expectBefore(source, "canViewReports(userId)", ": NO_CHOICES");
  });

  it("shows the no-reports picture when a report tab is empty", () => {
    const panels = [
      "components/captain/reports/realized-summary-panel.tsx",
      "components/captain/reports/closed-positions-table.tsx",
      "components/captain/reports/dividends-report-panel.tsx",
      "components/captain/reports/year-end-aum-panel.tsx",
    ];
    for (const rel of panels) {
      expect(read(rel)).toContain('name="no-reports"');
    }
  });

  it("loads each report page only after canViewReports", () => {
    const pages: [string, string][] = [
      ["app/(captain)/reports/closed/page.tsx", "getClosedPositionsPageData("],
      ["app/(captain)/reports/dividends/page.tsx", "getDividendsPageData("],
      ["app/(captain)/reports/aum/page.tsx", "getYearEndAumReport("],
      ["app/(captain)/reports/realized/page.tsx", "getRealizedReportData("],
      ["app/(captain)/calculators/fire/page.tsx", "getFireReportData("],
      ["app/(captain)/reports/benchmarks/page.tsx", "getBenchmarkReportData("],
    ];
    for (const [rel, data] of pages) {
      const source = read(rel);
      expectBefore(source, "if (!(await canViewReports(userId)))", data);
      expect(source).toMatch(/<ReportsPlanGate\s/);
    }
  });

  it("renders the loan and investment calculators only after canViewReports", () => {
    const pages: [string, string][] = [
      ["app/(captain)/calculators/loan/page.tsx", "<LoanCalculatorPanel"],
      [
        "app/(captain)/calculators/investment/page.tsx",
        "<InvestmentCalculatorPanel",
      ],
    ];
    for (const [rel, panel] of pages) {
      const source = read(rel);
      expectBefore(source, "if (!(await canViewReports(userId)))", panel);
      expect(source).toMatch(/<ReportsPlanGate\s/);
    }
  });

  it.each([
    "app/(captain)/calculators/fire/page.tsx",
    "app/(captain)/calculators/loan/page.tsx",
    "app/(captain)/calculators/investment/page.tsx",
  ])("labels the %s gate as Rechner, with its own checkout source", (rel) => {
    const page = read(rel);
    expect(page).toContain('eyebrow={gateT("eyebrow")}');
    expect(page).toContain('source="calculators_gate"');
  });

  it("points the shared gate at the calculators checkout source", () => {
    const gate = read("components/captain/reports/reports-plan-gate.tsx");
    expect(gate).toContain('eyebrow ?? nav("groups.reports")');
    expect(gate).toContain('source = "reports_gate"');
    expect(gate).toContain(
      'buildHouseholdUsageUpgradeHref("saas_pro", source)',
    );
  });

  it("locks report APIs before they read a stored report", () => {
    const yearEnd = read("app/api/reports/year-end-aum/route.ts");
    expect(yearEnd.match(/reportsLockedResponse\(/g)).toHaveLength(3);
    expectBefore(yearEnd, "reportsLockedResponse(", "getYearEndAumReport(");
    expectBefore(yearEnd, "reportsLockedResponse(", "upsertYearEndAumEntry(");
    expectBefore(yearEnd, "reportsLockedResponse(", "deleteYearEndAumEntry(");

    const preview = read("app/api/reports/year-end-aum/import/route.ts");
    expectBefore(preview, "reportsLockedResponse(", "getYearEndAumReport(");

    const chart = read("app/api/reports/closed/round-chart/route.ts");
    expectBefore(chart, "reportsLockedResponse(", "getSymbolPriceHistory(");

    const commit = read("app/api/reports/year-end-aum/import/commit/route.ts");
    expectBefore(
      commit,
      "if (!(await canViewReports(userId)))",
      "getYearEndAumReport(",
    );
  });

  it("hides stored year-end years from a plan that cannot view reports", () => {
    const source = read("lib/captain/import/import-workbook-service.ts");
    expectBefore(
      source,
      "await canViewReports(actorUserId)",
      "getYearEndAumReport(",
    );
  });
});

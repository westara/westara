import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const globalsCss = readFileSync(
  path.join(process.cwd(), "app/globals.css"),
  "utf8",
);
const logPage = readFileSync(
  path.join(process.cwd(), "app/(captain)/log/page.tsx"),
  "utf8",
);
const mobileList = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/logbook/logbook-table-mobile-list.tsx",
  ),
  "utf8",
);
const tableUi = readFileSync(
  path.join(process.cwd(), "components/captain/logbook/logbook-table-ui.tsx"),
  "utf8",
);
const summaryStrip = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/logbook/logbook-summary-strip.tsx",
  ),
  "utf8",
);

describe("depot phone chrome", () => {
  const block = globalsCss.slice(globalsCss.lastIndexOf("depot-phone-chrome"));

  it("stacks the title above a full-width sync pill on phone", () => {
    expect(block).toContain("depot-phone-chrome");
    expect(block).toContain(".captain-page-header__sync:not(:empty)");
    expect(block).toMatch(
      /grid-template-areas:\s*"titles"\s*"actions"\s*"subline"/,
    );
    expect(block).toContain("flex-wrap: nowrap");
    expect(block).toContain("max-width: none");
    expect(block).not.toMatch(/96dvh|100vh/);
  });

  it("tightens only the logbook page on phone", () => {
    expect(logPage).toContain('className="logbook-page"');
    expect(block).toContain(".captain-page.logbook-page");
    expect(block).toMatch(/@media \(max-width: 767px\)/);
  });

  it("keeps the centered mark and parks phone refresh in the overflow", () => {
    expect(block).not.toMatch(
      /\.captain-bar__brand-mobile\s*\{[^}]*display:\s*none/,
    );
    expect(block).toMatch(
      /@media \(max-width: 639px\)\s*\{\s*\.captain-bar-refresh\s*\{[^}]*display:\s*none/,
    );
    expect(block).toMatch(
      /@media \(min-width: 640px\)\s*\{\s*\.captain-bar-overflow-refresh\s*\{[^}]*display:\s*none/,
    );
    expect(block).toMatch(
      /\.captain-bar-refresh \.captain-bar-action-btn\s*\{[^}]*min-height:\s*2\.75rem/,
    );
  });

  it("puts realized P&L back on exit rows and gives the account glyph a 44px box", () => {
    expect(mobileList).toContain("logbookRowShowsRealizedPnl");
    expect(mobileList).toContain("logbookMobileRealizedClass");
    expect(mobileList).toContain("pnlClass");
    expect(tableUi).toContain(
      "captain-touch size-11 min-h-11 min-w-11 max-w-none shrink-0 justify-center gap-0 p-0",
    );
  });

  it("stacks summary figures under 360px so they cannot overlap", () => {
    expect(summaryStrip).toContain("logbook-summary-figures");
    expect(summaryStrip).toContain("whitespace-nowrap");
    expect(globalsCss).toMatch(
      /@media \(max-width: 359px\)\s*\{\s*\.logbook-summary-figures\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/,
    );
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

function read(rel: string): string {
  return readFileSync(join(__dirname, "../../..", rel), "utf8");
}

const overview = read("app/(captain)/bridge/page.tsx");
const wealth = read("app/(captain)/bridge/wealth/page.tsx");
const household = read("app/(captain)/bridge/household/page.tsx");

describe("Bargeld on Übersicht and its dashboards (2026-12-20)", () => {
  it("puts the Portemonnaie route on the Konten row inside the wealth chapter", () => {
    const chapterStart = wealth.indexOf(
      'className="bridge-chapter bridge-chapter--wealth"',
    );
    const lower = wealth.indexOf('className="bridge-overview-lower"');
    const chapter = wealth.slice(chapterStart, lower);
    expect(chapterStart).toBeGreaterThan(-1);
    expect(chapter).toContain("cashRow=");
    expect(chapter).not.toContain("<BridgeCashCard");
  });

  it("moves the leather card to the Haushalt dashboard (chosen layout)", () => {
    expect(overview).not.toContain("<BridgeCashCard");
    expect(household).toMatch(
      /m\.showCashSection \? \(\s*<div className="bridge-dashboard-card bridge-hh-cash">\s*<BridgeCashCard/,
    );
    // Mockup E (2026-12-21): beside Letzte Buchungen, so both end level.
    expect(household).toMatch(
      /<div className="bridge-household-bottom__side">[\s\S]*\{bottomCash\}/,
    );
    // Before the first booking: beside the drawing of Letzte Buchungen.
    expect(household).toContain("cash: cashAmongPreviews ? cash : null");
  });

  it("keeps wallets on Vermögen in portfolio focus only when Konten is absent", () => {
    expect(wealth).toMatch(
      /!showHouseholdChrome &&\s*!m\.cashInWealthChapter &&\s*m\.showCashSection \? \(\s*<div className="bridge-dashboard-card">\s*<BridgeCashCard/,
    );
  });
});

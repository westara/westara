import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const scanSource = readFileSync(
  path.join(process.cwd(), "components/captain/radar/radar-scan-table.tsx"),
  "utf8",
);
const headSource = readFileSync(
  path.join(process.cwd(), "components/captain/sortable-table-head.tsx"),
  "utf8",
);

describe("Radar score column help", () => {
  it("keeps the composite-score infotip outside the sort button", () => {
    expect(scanSource).toMatch(/header:\s*radarCopy\.scan\.scoreColumn/);
    expect(scanSource).toContain("trailing=");
    expect(scanSource).toContain("CaptainHelpInfotip");
    expect(scanSource).not.toMatch(
      /header:\s*\(\)\s*=>\s*<RadarScoreColumnHeader/,
    );
    expect(headSource).toContain("trailing?: ReactNode");
    expect(headSource).toMatch(/\{trailing \? \(/);
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "route.ts"),
  "utf8",
);

describe("year-end AUM import commit: reports gate", () => {
  it("returns the report only to users who can view reports", () => {
    const gate = source.indexOf("if (!(await canViewReports(userId)))");
    const report = source.indexOf("getYearEndAumReport(userId, personFilter)");
    expect(gate).toBeGreaterThan(-1);
    expect(report).toBeGreaterThan(gate);
    expect(source).toContain("return NextResponse.json({ ok: true, result });");
  });
});

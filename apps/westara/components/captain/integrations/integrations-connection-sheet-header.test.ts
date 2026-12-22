import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CAPTAIN_CONNECTION_SHEET_HEADER } from "@/lib/captain/core/ui-classes-shared";

function source(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("integration connection sheet headers", () => {
  it("keeps the phone close well clear of the title", () => {
    expect(CAPTAIN_CONNECTION_SHEET_HEADER).toContain("pr-[4.75rem]");
    expect(CAPTAIN_CONNECTION_SHEET_HEADER).toContain("md:pr-16");
  });

  it("puts the status on its own row under a wrapping title", () => {
    const bank = source(
      "components/captain/bank-ais/bank-ais-integrations-bank-sheet.tsx",
    );
    const depot = source(
      "components/captain/integrations/integrations-depot-rows.tsx",
    );
    for (const sheet of [bank, depot]) {
      expect(sheet).toContain("CAPTAIN_CONNECTION_SHEET_HEADER");
      expect(sheet).toContain("CAPTAIN_STATUS_PILL_SHEET");
      expect(sheet).toContain("text-pretty");
      const header = sheet.slice(
        sheet.indexOf("CAPTAIN_CONNECTION_SHEET_HEADER"),
        sheet.indexOf("</SheetHeader>"),
      );
      expect(header).not.toContain("truncate");
      expect(header).not.toContain("justify-between");
      expect(header).not.toContain("compact");
    }
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function source(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("logbook phone sheets", () => {
  const bulk = source(
    "components/captain/logbook/logbook-bulk-identifier-sheet.tsx",
  );
  const trade = source(
    "components/captain/logbook/logbook-transaction-form-sheet.tsx",
  );
  const fields = source(
    "components/captain/logbook/logbook-transaction-form-fields.tsx",
  );
  const typeMenu = source(
    "components/captain/logbook/logbook-edit-type-menu.tsx",
  );

  it("lets the bulk scope hint wrap inside the card", () => {
    expect(bulk).toContain("whitespace-normal");
    expect(bulk).toContain("min-w-0");
    expect(bulk).not.toContain("font-mono tabular-nums");
    expect(bulk).toContain("min-h-11");
    expect(bulk).toContain("LOGBOOK_FORM_INPUT_CLS");
  });

  it("keeps the trade sheet header clear of the grabber and the close", () => {
    expect(trade).toContain("pt-7");
    expect(trade).toContain("size-11");
    expect(trade).not.toContain('size="icon-sm"');
    expect(trade).not.toContain("backdrop-blur");
    expect(trade).toContain("captain-touch h-11 min-h-11 w-full");
  });

  it("uses the touch type menu once a lens would stack letters", () => {
    expect(fields).toContain("LogbookTypeControl");
    expect(fields).not.toContain("SegmentedControl");
    expect(typeMenu).toContain("LOGBOOK_TYPE_LENS_MAX = 3");
    expect(typeMenu).toContain('density="touch"');
    expect(typeMenu).toContain('type="button"');
  });
});

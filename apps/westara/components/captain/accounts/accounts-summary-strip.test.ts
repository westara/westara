import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/accounts-summary-strip.tsx",
  ),
  "utf8",
);

describe("Konten phone inventory glance", () => {
  it("keeps the source whisper and does not paint a sleeve bar", () => {
    const start = source.indexOf("export function AccountsInventoryGlance");
    expect(start).toBeGreaterThan(-1);
    const glance = source.slice(start);
    expect(glance).toContain("sourceSplitHint");
    expect(glance).not.toContain("accounts-chapter-bar");
    expect(glance).not.toContain("inventoryBarSegments");
    expect(glance).not.toContain("AccountTreasuryBreakdown");
  });

  it("does not render the old counts card on the Konten page", () => {
    const page = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/accounts/accounts-settings-table.tsx",
      ),
      "utf8",
    );
    expect(page).not.toContain("AccountsSummaryStrip");
    expect(page).not.toContain("AccountsInventoryGlance");
    expect(page).toContain("inventory={{");
  });
});

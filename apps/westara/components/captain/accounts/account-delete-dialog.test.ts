import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/account-delete-dialog.tsx",
  ),
  "utf8",
);

describe("account delete dialog", () => {
  it("offers wipe or reassign when the shell still has bookings", () => {
    expect(source).toContain('data-testid="account-delete-wipe"');
    expect(source).toContain('data-testid="account-delete-reassign"');
    expect(source).toContain('data-testid="account-delete-reassign-select"');
    expect(source).toContain("accountDeleteReassignCandidates");
    expect(source).toContain("accountLinkedInventoryHasBookings");
    expect(source).toContain("reassignToAccountId");
    expect(source).toContain("deleteLinked: true");
  });

  it("does not default the confirm to wipe", () => {
    expect(source).toContain('disposition !== "wipe" && !reassignReady');
    expect(source).toContain("useState<DeleteDisposition | null>(");
    expect(source).toMatch(/useState<DeleteDisposition \| null>\(\s*null,/);
    expect(source).not.toContain('canReassign ? null : "wipe"');
  });
});

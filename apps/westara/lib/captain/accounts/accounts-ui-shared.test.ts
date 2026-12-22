import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { accountTypeStatusMark } from "@/lib/captain/accounts/accounts-ui-shared";

describe("accountTypeStatusMark", () => {
  it("keeps the wallet on a tin and the link on a live connection", () => {
    expect(
      accountTypeStatusMark({
        connectionStatus: "manual",
        portemonnaie: true,
      }),
    ).toBe("wallet");
    expect(
      accountTypeStatusMark({
        connectionStatus: "connected",
        portemonnaie: true,
      }),
    ).toBe("wallet");
    expect(accountTypeStatusMark({ connectionStatus: "connected" })).toBe(
      "link",
    );
    expect(accountTypeStatusMark({ connectionStatus: "error" })).toBe("link");
    expect(accountTypeStatusMark({ connectionStatus: "disconnected" })).toBe(
      "link",
    );
  });

  it("uses the quiet crossed link when the book has no connection", () => {
    expect(accountTypeStatusMark({ connectionStatus: "manual" })).toBe(
      "unlinked",
    );
    expect(accountTypeStatusMark({ connectionStatus: null })).toBe("unlinked");
    expect(accountTypeStatusMark({})).toBe("unlinked");
  });
});

describe("Typ column unlinked mark", () => {
  const cell = readFileSync(
    path.join(
      process.cwd(),
      "components/captain/accounts/account-type-status-cell.tsx",
    ),
    "utf8",
  );
  const badge = readFileSync(
    path.join(
      process.cwd(),
      "components/captain/accounts/account-connection-badge.tsx",
    ),
    "utf8",
  );

  it("draws the quiet crossed link only in the type cell", () => {
    expect(cell).toContain("AccountDisconnectedIconMark");
    expect(cell).toContain("whisper");
    expect(cell).toContain("copy.table.sourceManual");
    expect(badge).toContain("text-muted-foreground/35");
    expect(badge).toContain("bg-muted-foreground/55");
    expect(badge).not.toContain("CaptainStatusDot");
  });
});

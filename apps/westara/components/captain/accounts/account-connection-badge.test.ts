import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/account-connection-badge.tsx",
  ),
  "utf8",
);

describe("Account connection compact mark", () => {
  it("paints the link icon in status tone and does not add a status dot", () => {
    expect(source).toContain("captainStatusIconClass");
    expect(source).toContain("CONNECTION_ICON_CLASS");
    expect(source).not.toContain("CaptainStatusDot");
  });
});

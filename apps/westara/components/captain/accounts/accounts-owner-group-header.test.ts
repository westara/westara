import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const headerSource = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/accounts-owner-group-header.tsx",
  ),
  "utf8",
);
const mobileSource = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/accounts-mobile-cards.tsx",
  ),
  "utf8",
);
const desktopSource = readFileSync(
  path.join(
    process.cwd(),
    "components/captain/accounts/accounts-desktop-table.tsx",
  ),
  "utf8",
);
const markSource = readFileSync(
  path.join(process.cwd(), "components/captain/accounts/account-type-mark.tsx"),
  "utf8",
);

describe("Konten phone owner summary", () => {
  it("keeps the header as a dedicated band, not a wrapping ledger row", () => {
    expect(headerSource).toContain("accounts-owner-group-header");
    expect(headerSource).toContain("flex-nowrap");
    expect(headerSource).not.toMatch(/\bflex-wrap\b/);
    expect(headerSource).toContain("font-medium");
    expect(headerSource).not.toMatch(
      /font-semibold tabular-nums text-foreground/,
    );
  });

  it("does not stack faint divide-y on the phone ledger", () => {
    expect(mobileSource).toContain("accounts-mobile-list");
    expect(mobileSource).not.toContain("divide-y");
  });

  it("strips last-4 from the visible title and keeps it shrink-0 on meta", () => {
    expect(mobileSource).toContain("accountListLast4Meta");
    expect(mobileSource).toContain("name: titleName");
    expect(mobileSource).toContain("shrink-0 font-mono tabular-nums");
  });
});

describe("Konten list type mark alignment", () => {
  it("centers the bank mark with the two-line identity, not the title row only", () => {
    expect(mobileSource).toContain("row-span-2 self-center");
    expect(desktopSource).toContain("row-span-2 self-center");
    expect(markSource).toContain("inline-flex size-8");
    expect(markSource).toContain("bg-contain bg-center bg-no-repeat");
  });

  it("keeps group spacer rows borderless and unifies owner/bank group header surface", () => {
    expect(desktopSource).toContain(
      '<TableRow className="border-0 hover:bg-transparent" aria-hidden>',
    );
    expect(desktopSource).toContain(
      'className="accounts-group-row border-b border-border/30 hover:bg-transparent"',
    );
  });

  it("dims inactive table sort icons until hover or focus", () => {
    const sortHeadSource = readFileSync(
      path.join(process.cwd(), "components/captain/table-sort-head.tsx"),
      "utf8",
    );
    expect(sortHeadSource).toContain("opacity-25 group-hover:opacity-65");
    expect(sortHeadSource).toContain("text-foreground opacity-85");
  });
});

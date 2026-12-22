import { describe, expect, it } from "vitest";

import {
  accountFilterChipClass,
  accountFilterChipCountClass,
} from "@/lib/captain/core/account-filter-chip-shared";

describe("accountFilterChipClass", () => {
  it("marks fleet calm chips for inactive state", () => {
    expect(accountFilterChipClass(false)).toContain("fleet-account-chip");
    expect(accountFilterChipClass(false)).toContain("text-foreground/70");
    expect(accountFilterChipClass(false)).not.toMatch(/text-xs/);
  });

  it("uses gold hairline for active state", () => {
    expect(accountFilterChipClass(true)).toContain("fleet-account-chip");
    expect(accountFilterChipClass(true)).toContain("text-foreground");
  });
});

describe("account filter chip helpers", () => {
  it("dims inactive counts", () => {
    expect(accountFilterChipCountClass(false)).toContain("muted-foreground/70");
    expect(accountFilterChipCountClass(false)).not.toMatch(/text-\[10px\]/);
  });
});

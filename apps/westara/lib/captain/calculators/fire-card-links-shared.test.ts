import { describe, expect, it } from "vitest";

import {
  fireAccountLogbookHref,
  fireCardPageHref,
  fireFeeLogbookHref,
} from "./fire-card-links-shared";

describe("fireFeeLogbookHref", () => {
  const years = [2026, 2025];

  it("opens buys and sells, or fee bookings, in the window's years", () => {
    expect(fireFeeLogbookHref({ kind: "trades" }, years, null)).toBe(
      "/log?types=buy,sell&years=2026,2025",
    );
    expect(fireFeeLogbookHref({ kind: "bookings" }, years, null)).toBe(
      "/log?types=fee&years=2026,2025",
    );
  });

  it("opens one account and keeps the household person filter", () => {
    expect(
      fireFeeLogbookHref(
        { kind: "account", accountId: "0b6f6d3e-6f0e-4c1e-9a43-3f7f1f0f2a11" },
        [2026],
        "me",
      ),
    ).toBe(
      "/log?accounts=0b6f6d3e-6f0e-4c1e-9a43-3f7f1f0f2a11&types=buy,sell,fee&years=2026&person=me",
    );
  });

  it("leaves the years out when there are none", () => {
    expect(fireFeeLogbookHref({ kind: "bookings" }, [], null)).toBe(
      "/log?types=fee",
    );
  });
});

describe("fireCardPageHref / fireAccountLogbookHref", () => {
  it("opens cash or budget, with the person filter when set", () => {
    expect(fireCardPageHref("cash", null)).toBe("/cash");
    expect(fireCardPageHref("budget", "all")).toBe("/budget?person=all");
  });

  it("opens one account's activity", () => {
    expect(fireAccountLogbookHref("acc-1", null)).toBe("/log?accounts=acc-1");
    expect(fireAccountLogbookHref("acc-1", "me")).toBe(
      "/log?accounts=acc-1&person=me",
    );
  });
});

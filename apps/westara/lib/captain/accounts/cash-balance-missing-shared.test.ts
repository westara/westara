import { describe, expect, it } from "vitest";

import { isCashBalanceMissing } from "@/lib/captain/accounts/cash-balance-shared";

const ACCOUNT = { bookingCount: 43, hasLogbook: false, name: "Girokonto" };

describe("isCashBalanceMissing", () => {
  it("bookings alone are not a balance", () => {
    expect(isCashBalanceMissing(ACCOUNT)).toBe(true);
    expect(isCashBalanceMissing({ ...ACCOUNT, name: null })).toBe(true);
  });

  it.each([
    ["an opening or any logbook movement", { hasLogbook: true }],
    ["no bookings", { bookingCount: 0 }],
    ["the Portemonnaie", { isPortemonnaie: true }],
    ["a linked wallet", { isLinkedWallet: true }],
    ["cash on hand by its name", { name: "Bargeld zu Hause" }],
  ])("not missing with %s", (_name, change) => {
    expect(isCashBalanceMissing({ ...ACCOUNT, ...change })).toBe(false);
  });
});

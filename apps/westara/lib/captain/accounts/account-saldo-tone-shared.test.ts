import { describe, expect, it } from "vitest";

import {
  ACCOUNT_SALDO_NEGATIVE_CLASS,
  ACCOUNT_SALDO_POSITIVE_CLASS,
  ACCOUNT_SALDO_ZERO_CLASS,
  accountSaldoToneClass,
} from "@/lib/captain/accounts/account-saldo-tone-shared";

describe("accountSaldoToneClass", () => {
  it("paints overdrawn saldo crimson", () => {
    expect(accountSaldoToneClass(-0.01)).toBe(ACCOUNT_SALDO_NEGATIVE_CLASS);
    expect(accountSaldoToneClass(-1200)).toBe(ACCOUNT_SALDO_NEGATIVE_CLASS);
  });

  it("keeps a zero or empty saldo muted", () => {
    expect(accountSaldoToneClass(0)).toBe(ACCOUNT_SALDO_ZERO_CLASS);
    expect(accountSaldoToneClass(Number.NaN)).toBe(ACCOUNT_SALDO_ZERO_CLASS);
  });

  it("does not gold a positive stock saldo", () => {
    expect(accountSaldoToneClass(12.39)).toBe(ACCOUNT_SALDO_POSITIVE_CLASS);
  });
});

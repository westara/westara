import { describe, expect, it } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  assertPortemonnaieBalance,
  portemonnaieBalanceIsNegative,
  portemonnaieFloorApplies,
} from "@/lib/captain/budget/budget-cash-floor";

const manualEurWallet = {
  id: "wallet",
  name: "Portemonnaie Max Beispiel",
  accountType: "bank_cash" as const,
  isActive: true,
  connectionStatus: "manual",
  nativeCurrency: "EUR",
  hasBankLink: false,
};

describe("portemonnaie balance floor", () => {
  it("treats a cent below zero as negative and zero as allowed", () => {
    expect(portemonnaieBalanceIsNegative(-0.01)).toBe(true);
    expect(portemonnaieBalanceIsNegative(-0.004)).toBe(false);
    expect(portemonnaieBalanceIsNegative(0)).toBe(false);
    expect(portemonnaieBalanceIsNegative(12.5)).toBe(false);
    expect(portemonnaieBalanceIsNegative(Number.NaN)).toBe(true);
  });

  it("refuses a negative balance without changing the number", () => {
    expect(() => assertPortemonnaieBalance(-1)).toThrow(DomainError);
    try {
      assertPortemonnaieBalance(-20);
    } catch (err) {
      expect(err).toMatchObject({
        code: "PORTEMONNAIE_NON_NEGATIVE",
        httpStatus: 409,
      });
      expect(err).toBeInstanceOf(DomainError);
      if (err instanceof DomainError) {
        expect(err.message).toContain("cannot go below zero");
      }
    }
    expect(() => assertPortemonnaieBalance(0)).not.toThrow();
  });

  it("covers a linked manual EUR wallet when the flag is off", () => {
    expect(
      portemonnaieFloorApplies(
        { ...manualEurWallet, isPortemonnaie: false },
        true,
      ),
    ).toBe(true);
    expect(
      portemonnaieFloorApplies(
        { ...manualEurWallet, isPortemonnaie: true },
        false,
      ),
    ).toBe(true);
  });

  it("skips an unlinked book, a Giro, open banking, and a non-EUR wallet", () => {
    expect(
      portemonnaieFloorApplies(
        { ...manualEurWallet, isPortemonnaie: false },
        false,
      ),
    ).toBe(false);
    expect(
      portemonnaieFloorApplies(
        {
          ...manualEurWallet,
          name: "Kontokorrent · MG 6621",
          isPortemonnaie: false,
        },
        true,
      ),
    ).toBe(false);
    expect(
      portemonnaieFloorApplies(
        {
          ...manualEurWallet,
          connectionStatus: "connected",
          isPortemonnaie: true,
        },
        true,
      ),
    ).toBe(false);
    expect(
      portemonnaieFloorApplies(
        { ...manualEurWallet, hasBankLink: true, isPortemonnaie: true },
        true,
      ),
    ).toBe(false);
    expect(
      portemonnaieFloorApplies(
        { ...manualEurWallet, nativeCurrency: "CHF", isPortemonnaie: true },
        true,
      ),
    ).toBe(false);
    expect(
      portemonnaieFloorApplies(
        { ...manualEurWallet, isActive: false, isPortemonnaie: true },
        false,
      ),
    ).toBe(false);
    expect(
      portemonnaieFloorApplies(
        { ...manualEurWallet, accountType: "brokerage", isPortemonnaie: true },
        true,
      ),
    ).toBe(false);
  });
});

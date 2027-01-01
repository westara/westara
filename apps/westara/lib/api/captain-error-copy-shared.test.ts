import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  captainErrorApiKeys,
  captainErrorCopyKey,
} from "@/lib/api/captain-error-copy-shared";
import {
  ACCOUNTS_DOMAIN_ERROR_MAP,
  BUDGET_DOMAIN_ERROR_MAP,
  CONTRACTS_DOMAIN_ERROR_MAP,
  EMAIL_DOMAIN_ERROR_MAP,
  INSTRUMENTS_DOMAIN_ERROR_MAP,
  LOGBOOK_DOMAIN_ERROR_MAP,
  PASSWORD_DOMAIN_ERROR_MAP,
  PROFILE_DOMAIN_ERROR_MAP,
  TWO_FACTOR_DOMAIN_ERROR_MAP,
} from "@/lib/api/domain-error-catalog-shared";

describe("captainErrorCopyKey", () => {
  it("maps the paused bank sync sentence", () => {
    expect(
      captainErrorCopyKey({
        message: "Bank sync is paused right now. Existing bookings stay.",
        code: "SYNC_PAUSED",
      }),
    ).toBe("syncPaused");
  });

  it("maps the monthly AI credits sentence (and the older KI wording)", () => {
    for (const message of [
      "You've used up this month's AI credits. They reset on October 1, 2026.",
      "Your household has used up this month's KI credits.",
    ]) {
      expect(captainErrorCopyKey({ message })).toBe("aiCreditsUsed");
    }
  });

  it("maps a raw finAPI 403 to renew copy", () => {
    expect(captainErrorCopyKey({ message: "FINAPI_HTTP_403" })).toBe(
      "accessRefused",
    );
  });

  it("maps a finAPI 503 to the bank being unavailable", () => {
    expect(captainErrorCopyKey({ message: "FINAPI_HTTP_503" })).toBe(
      "vendorUnavailable",
    );
  });

  it("maps BANKSapi HTTP 402 / VENDOR_PAYMENT_REQUIRED to vendor payment copy", () => {
    expect(captainErrorCopyKey({ message: "BANKSAPI_HTTP_402" })).toBe(
      "vendorPaymentRequired",
    );
    expect(
      captainErrorCopyKey({
        message:
          "Bank sync is temporarily unavailable on our side. Your data is safe — import CSV or CAMT if you need transactions now.",
        code: "VENDOR_PAYMENT_REQUIRED",
      }),
    ).toBe("vendorPaymentRequired");
    expect(
      captainErrorCopyKey({
        message: "VENDOR_PAYMENT_REQUIRED",
        code: "VENDOR_PAYMENT_REQUIRED",
      }),
    ).toBe("vendorPaymentRequired");
  });

  it("keeps the bank's currency apart from a refused move", () => {
    expect(
      captainErrorCopyKey({
        message: "The account at the bank is in another currency.",
        code: "BANK_ACCOUNT_CURRENCY_MISMATCH",
      }),
    ).toBe("bankAccountCurrency");
    expect(
      captainErrorCopyKey({
        message: "The target account has another currency. Nothing was moved.",
        code: "ACCOUNT_CURRENCY_MISMATCH",
      }),
    ).toBe("accountCurrencyMismatch");
  });

  it("maps an unknown machine token", () => {
    expect(captainErrorCopyKey({ message: "INTERNAL_BOOM" })).toBe(
      "unexpected",
    );
  });

  it("keeps an unknown sentence", () => {
    expect(captainErrorCopyKey({ message: "The crane flew away." })).toBeNull();
  });

  it("maps a generic could-not fallback", () => {
    expect(
      captainErrorCopyKey({ message: "Could not save transaction." }),
    ).toBe("couldNot");
  });

  it("prefers a specific validation sentence", () => {
    expect(
      captainErrorCopyKey({
        message: "Choose a category from the household list.",
      }),
    ).toBe("chooseCategory");
  });

  it("maps split-amount sentences and their codes", () => {
    expect(
      captainErrorCopyKey({
        message: "That amount stays on this contract.",
        code: "CONTRACT_AMOUNT_STAYS",
      }),
    ).toBe("amountStaysOnContract");
    expect(
      captainErrorCopyKey({
        message: "Name is required.",
        code: "CONTRACT_NAME_REQUIRED",
      }),
    ).toBe("nameRequired");
    expect(
      captainErrorCopyKey({
        message: "Those bookings could not be moved.",
        code: "CONTRACT_BOOKINGS_UNMOVED",
      }),
    ).toBe("bookingsNotMoved");
    expect(
      captainErrorCopyKey({
        message: "INVALID_STATUS",
        code: "INVALID_STATUS",
      }),
    ).toBe("contractStatus");
    expect(
      captainErrorCopyKey({
        message: "Contract not found.",
        code: "NOT_FOUND",
      }),
    ).toBe("contractNotFound");
  });

  it("maps the wallet floor sentence and its codes", () => {
    const message = "A wallet is cash in hand and cannot go below zero.";
    expect(captainErrorCopyKey({ message })).toBe("walletBelowZero");
    expect(
      captainErrorCopyKey({
        message,
        code: "PORTEMONNAIE_NON_NEGATIVE",
      }),
    ).toBe("walletBelowZero");
    expect(
      captainErrorCopyKey({
        message: "PORTEMONNAIE_NON_NEGATIVE",
        code: "PORTEMONNAIE_NON_NEGATIVE",
      }),
    ).toBe("walletBelowZero");
    expect(
      captainErrorCopyKey({
        message: "CASH_DEPOSIT_OVERSPEND",
        code: "CASH_DEPOSIT_OVERSPEND",
      }),
    ).toBe("walletBelowZero");
  });

  it("maps every public domain error sentence", () => {
    const maps = [
      BUDGET_DOMAIN_ERROR_MAP,
      ACCOUNTS_DOMAIN_ERROR_MAP,
      LOGBOOK_DOMAIN_ERROR_MAP,
      CONTRACTS_DOMAIN_ERROR_MAP,
      PROFILE_DOMAIN_ERROR_MAP,
      PASSWORD_DOMAIN_ERROR_MAP,
      TWO_FACTOR_DOMAIN_ERROR_MAP,
      EMAIL_DOMAIN_ERROR_MAP,
      INSTRUMENTS_DOMAIN_ERROR_MAP,
    ];
    for (const map of maps) {
      for (const [code, row] of Object.entries(map)) {
        expect(
          captainErrorCopyKey({ message: row.message, code }),
          `${code}: ${row.message}`,
        ).toEqual(expect.any(String));
      }
    }
  });

  it("maps the breached-password sentence and code", () => {
    expect(
      captainErrorCopyKey({
        message:
          "This password has appeared in a known data breach. Choose a different password.",
        code: "BREACHED_PASSWORD",
      }),
    ).toBe("breachedPassword");
    expect(captainErrorCopyKey({ code: "BREACHED_PASSWORD" })).toBe(
      "breachedPassword",
    );
  });

  it("keeps a specific account sentence over the account-not-found code", () => {
    expect(
      captainErrorCopyKey({
        message: "That Westara account cannot receive this bank fetch.",
        code: "ACCOUNT_NOT_FOUND",
      }),
    ).toBe("cannotReceive");
  });

  it("maps the household invite email failures", () => {
    expect(
      captainErrorCopyKey({
        message:
          "Invites need email, and email isn't set up on this server yet.",
        code: "INVITE_EMAIL_NOT_CONFIGURED",
      }),
    ).toBe("inviteEmailOff");
    expect(
      captainErrorCopyKey({
        message:
          "The invite email could not be sent, so no invite was saved. Try again in a moment.",
        code: "INVITE_EMAIL_FAILED",
      }),
    ).toBe("inviteEmailFailed");
    expect(
      captainErrorCopyKey({
        message:
          "The invite email could not be sent. Revoke the pending invite in Settings → Household, then try again.",
        code: "INVITE_EMAIL_FAILED",
      }),
    ).toBe("inviteEmailFailedPending");
  });

  it("lists every catalog key in the English snippet", () => {
    const raw = readFileSync(
      new URL(
        "../i18n/namespace-snippets/pages-common-en.json",
        import.meta.url,
      ),
      "utf8",
    );
    const api = (
      JSON.parse(raw) as {
        common: { error: { api?: Record<string, string> } };
      }
    ).common.error.api;
    expect(api).toBeTruthy();
    for (const key of captainErrorApiKeys()) {
      expect(api?.[key], key).toEqual(expect.any(String));
      expect(api?.[key]?.trim().length).toBeGreaterThan(0);
    }
  });
});

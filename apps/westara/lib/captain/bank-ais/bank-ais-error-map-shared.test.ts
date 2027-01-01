import { describe, expect, it } from "vitest";
import { DomainError } from "@/lib/api/domain-error-shared";
import {
  isBankAisAvailabilityCode,
  mapBankAisError,
} from "@/lib/captain/bank-ais/bank-ais-error-map-shared";
import { BankAisAlreadyLinkedError } from "@/lib/captain/bank-ais/bank-ais-shared";
import { EntitlementError } from "@/lib/entitlements/access";

describe("mapBankAisError", () => {
  it("maps entitlement failures to 403", () => {
    const err = new EntitlementError("FEATURE_LOCKED", "nope", {
      feature: "bank_open_banking",
    });
    const mapped = mapBankAisError(err);
    expect(mapped.status).toBe(403);
    expect(mapped.body.code).toBe("FEATURE_LOCKED");
  });

  it("maps known domain errors", () => {
    expect(mapBankAisError(new Error("FINAPI_HTTP_503")).status).toBe(409);
    expect(mapBankAisError(new Error("FINAPI_HTTP_503")).body.code).toBe(
      "VENDOR_UNAVAILABLE",
    );
    expect(mapBankAisError(new Error("CONNECTION_NOT_FOUND")).status).toBe(404);
    expect(
      mapBankAisError(new Error("DISCONNECT_UNDO_EXPIRED")).body.code,
    ).toBe("DISCONNECT_UNDO_EXPIRED");
    expect(mapBankAisError(new Error("DISCONNECT_PENDING")).body.code).toBe(
      "DISCONNECT_PENDING",
    );
    expect(
      mapBankAisError(new Error("AIS_ACCOUNT_CURRENCY_MISMATCH")).body.code,
    ).toBe("BANK_ACCOUNT_CURRENCY_MISMATCH");
    expect(mapBankAisError(new Error("WIPE_CONFIRM_MISMATCH")).status).toBe(
      400,
    );
    expect(mapBankAisError(new Error("NOTHING_TO_WIPE")).status).toBe(409);
    expect(mapBankAisError(new Error("WIPE_STILL_CONNECTED")).body.code).toBe(
      "WIPE_STILL_CONNECTED",
    );
    expect(mapBankAisError(new Error("BANK_AIS_CONSENT_EXPIRED")).status).toBe(
      409,
    );
    expect(mapBankAisError(new Error("BANK_AIS_NOT_LINKED")).status).toBe(409);
    expect(
      mapBankAisError(new Error("BANK_AIS_ACCOUNT_NOT_LINKED")).status,
    ).toBe(409);
    expect(mapBankAisError(new Error("FINAPI_HTTP_503")).status).toBe(409);
    expect(mapBankAisError(new Error("BANK_AIS_HOST_MISMATCH"))).toEqual({
      status: 409,
      body: {
        error:
          "This bank account is mapped onto a depot. Reassign it to a cash account to load Istwerte.",
        code: "HOST_MISMATCH",
      },
    });
    expect(mapBankAisError(new DomainError("ACCOUNT_NOT_FOUND")).status).toBe(
      409,
    );
    expect(
      mapBankAisError(new Error("ACCOUNT_AGGREGATION_NOT_CONFIGURED")).status,
    ).toBe(503);
    expect(
      mapBankAisError(new Error("ACCOUNT_AGGREGATION_CONNECTS_PAUSED")),
    ).toMatchObject({
      status: 503,
      body: { code: "CONNECTS_PAUSED" },
    });
    expect(
      mapBankAisError(new Error("ACCOUNT_AGGREGATION_SYNC_PAUSED")),
    ).toMatchObject({
      status: 503,
      body: { code: "SYNC_PAUSED" },
    });
    expect(mapBankAisError(new Error("CAPTAIN_ACCOUNT_NOT_FOUND")).status).toBe(
      404,
    );
    expect(mapBankAisError(new DomainError("ACCOUNT_REQUIRED"))).toEqual({
      status: 400,
      body: {
        error: "Link this bank to a Captain account first.",
        code: "ACCOUNT_REQUIRED",
      },
    });
    expect(
      mapBankAisError(
        new DomainError("ACCOUNT_REQUIRED", {
          message: "Link this bank to a Captain account first.",
        }),
      ).status,
    ).toBe(400);
    expect(mapBankAisError(new Error("ACCOUNT_REQUIRED")).status).toBe(400);
    expect(mapBankAisError(new Error("AIS_MERGE_SAME_ACCOUNT"))).toEqual({
      status: 400,
      body: {
        error: "Choose two different cash accounts to combine.",
        code: "MERGE_SAME_ACCOUNT",
      },
    });
    expect(mapBankAisError(new Error("AIS_MERGE_IBAN_MISMATCH"))).toEqual({
      status: 409,
      body: {
        error: "These cash accounts are not the same IBAN.",
        code: "MERGE_IBAN_MISMATCH",
      },
    });
    expect(mapBankAisError(new Error("AIS_MERGE_CURRENCY_MISMATCH"))).toEqual({
      status: 409,
      body: {
        error: "These cash accounts use different currencies.",
        code: "MERGE_CURRENCY_MISMATCH",
      },
    });
  });

  it("maps finAPI rate limits to 429 instead of a generic 500", () => {
    expect(mapBankAisError(new Error("FINAPI_RATE_LIMITED"))).toMatchObject({
      status: 429,
      body: { code: "RATE_LIMITED" },
    });
  });

  it("maps vendor add-scope failures to 409", () => {
    expect(mapBankAisError(new Error("FINAPI_HTTP_400"))).toEqual({
      status: 409,
      body: {
        error:
          "The bank did not start that product type. Try another type or renew access first.",
        code: "VENDOR_REJECTED",
      },
    });
    expect(
      mapBankAisError(new Error("BANK_AIS_ADD_SCOPE_NO_FORM")).status,
    ).toBe(409);
    expect(mapBankAisError(new Error("FINAPI_WEBFORM_FAILED")).body.code).toBe(
      "VENDOR_REJECTED",
    );
    expect(mapBankAisError(new Error("BANKSAPI_HTTP_401"))).toMatchObject({
      status: 503,
      body: { code: "VENDOR_AUTH" },
    });
  });

  it("maps BANKSapi HTTP 402 to a graceful availability error", () => {
    const mapped = mapBankAisError(new Error("BANKSAPI_HTTP_402"));
    expect(mapped.status).toBe(503);
    expect(mapped.body.code).toBe("VENDOR_PAYMENT_REQUIRED");
    expect(String(mapped.body.error)).toMatch(/CSV or CAMT/i);
    expect(
      typeof mapped.body.code === "string" &&
        isBankAisAvailabilityCode(mapped.body.code),
    ).toBe(true);
  });

  it("maps an already-linked bank login without treating it as a vendor miss", () => {
    expect(
      mapBankAisError(new Error("FINAPI_BANK_CONNECTION_EXISTS")),
    ).toMatchObject({
      status: 409,
      body: { code: "BANK_ALREADY_LINKED" },
    });
    expect(
      mapBankAisError(new BankAisAlreadyLinkedError("conn-1", ["depot"])),
    ).toMatchObject({
      status: 409,
      body: {
        code: "SCOPE_ALREADY_LINKED",
        connectionId: "conn-1",
        missingScopes: ["depot"],
      },
    });
  });

  it("names catalogued availability codes", () => {
    expect(isBankAisAvailabilityCode("SYNC_PAUSED")).toBe(true);
    expect(isBankAisAvailabilityCode("CONNECTS_PAUSED")).toBe(true);
    expect(isBankAisAvailabilityCode("NOT_CONFIGURED")).toBe(true);
    expect(isBankAisAvailabilityCode("VENDOR_AUTH")).toBe(true);
    expect(isBankAisAvailabilityCode("VENDOR_PAYMENT_REQUIRED")).toBe(true);
    expect(isBankAisAvailabilityCode("INTERNAL")).toBe(false);
  });

  it("falls back to 500 with a fixed public message", () => {
    const mapped = mapBankAisError(new Error("internal-detail-sentinel"));
    expect(mapped.status).toBe(500);
    expect(mapped.body.code).toBe("STATUS_UNAVAILABLE");
    expect(String(mapped.body.error)).toMatch(/CSV or CAMT/i);
    expect(String(mapped.body.error)).not.toContain("internal-detail-sentinel");
  });
});

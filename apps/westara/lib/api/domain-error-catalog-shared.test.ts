import { describe, expect, it } from "vitest";

import {
  BUDGET_DOMAIN_ERROR_MAP,
  CONTRACTS_DOMAIN_ERROR_MAP,
  EMAIL_DOMAIN_ERROR_MAP,
  INSTRUMENTS_DOMAIN_ERROR_MAP,
  LOGBOOK_DOMAIN_ERROR_MAP,
  PASSWORD_DOMAIN_ERROR_MAP,
  PROFILE_DOMAIN_ERROR_MAP,
  TWO_FACTOR_DOMAIN_ERROR_MAP,
} from "@/lib/api/domain-error-catalog-shared";

function assertCatalog(
  map: Record<string, { status: number; message: string }>,
) {
  for (const [code, entry] of Object.entries(map)) {
    expect(code.length).toBeGreaterThan(2);
    expect(entry.status).toBeGreaterThanOrEqual(400);
    expect(entry.status).toBeLessThan(600);
    expect(entry.message.trim().length).toBeGreaterThan(3);
  }
}

describe("domain error catalogs", () => {
  it("maps budget domain codes to public 4xx/5xx messages", () => {
    assertCatalog(BUDGET_DOMAIN_ERROR_MAP);
    expect(BUDGET_DOMAIN_ERROR_MAP.DUPLICATE_IMPORT.status).toBe(409);
    expect(BUDGET_DOMAIN_ERROR_MAP.INVALID_AMOUNT.status).toBe(400);
    expect(BUDGET_DOMAIN_ERROR_MAP.SPLIT_DISABLED.status).toBe(409);
    expect(BUDGET_DOMAIN_ERROR_MAP.SPLIT_INVALID.status).toBe(400);
    expect(BUDGET_DOMAIN_ERROR_MAP.SPLIT_FROZEN.status).toBe(409);
    expect(BUDGET_DOMAIN_ERROR_MAP.RECEIPT_NO_MATCH.status).toBe(409);
  });

  it("maps logbook domain codes including feed setup failures", () => {
    assertCatalog(LOGBOOK_DOMAIN_ERROR_MAP);
    expect(LOGBOOK_DOMAIN_ERROR_MAP.NOT_FOUND.status).toBe(404);
    expect(LOGBOOK_DOMAIN_ERROR_MAP.INSTRUMENT_REQUIRED.status).toBe(400);
    expect(LOGBOOK_DOMAIN_ERROR_MAP.QUOTE_TEST_FAILED.status).toBe(422);
  });

  it("maps profile, password, email, and instruments catalogs", () => {
    assertCatalog(PROFILE_DOMAIN_ERROR_MAP);
    assertCatalog(PASSWORD_DOMAIN_ERROR_MAP);
    assertCatalog(TWO_FACTOR_DOMAIN_ERROR_MAP);
    assertCatalog(EMAIL_DOMAIN_ERROR_MAP);
    assertCatalog(INSTRUMENTS_DOMAIN_ERROR_MAP);
    assertCatalog(CONTRACTS_DOMAIN_ERROR_MAP);
    expect(PROFILE_DOMAIN_ERROR_MAP.PROFILE_NOT_FOUND.status).toBe(404);
    expect(CONTRACTS_DOMAIN_ERROR_MAP.NOT_FOUND.status).toBe(404);
    expect(CONTRACTS_DOMAIN_ERROR_MAP.INVALID_STATUS.status).toBe(409);
    expect(CONTRACTS_DOMAIN_ERROR_MAP.CONTRACT_AMOUNT_STAYS.message).toBe(
      "That amount stays on this contract.",
    );
    expect(CONTRACTS_DOMAIN_ERROR_MAP.CONTRACT_NAME_REQUIRED.message).toBe(
      "Name is required.",
    );
    expect(CONTRACTS_DOMAIN_ERROR_MAP.CONTRACT_BOOKINGS_UNMOVED.status).toBe(
      409,
    );
    expect(PASSWORD_DOMAIN_ERROR_MAP.WEAK_PASSWORD.status).toBe(400);
    expect(EMAIL_DOMAIN_ERROR_MAP.EMAIL_EXISTS.status).toBe(409);
    expect(INSTRUMENTS_DOMAIN_ERROR_MAP.UPSERT_FAILED.status).toBe(500);
  });

  it("keeps messages calm (no stack traces / SQL)", () => {
    for (const map of [
      BUDGET_DOMAIN_ERROR_MAP,
      LOGBOOK_DOMAIN_ERROR_MAP,
      PROFILE_DOMAIN_ERROR_MAP,
      PASSWORD_DOMAIN_ERROR_MAP,
      TWO_FACTOR_DOMAIN_ERROR_MAP,
      EMAIL_DOMAIN_ERROR_MAP,
      INSTRUMENTS_DOMAIN_ERROR_MAP,
      CONTRACTS_DOMAIN_ERROR_MAP,
    ]) {
      for (const entry of Object.values(map)) {
        expect(entry.message).not.toMatch(/\bError:|\bSELECT\b|\.ts:\d+/i);
      }
    }
  });
});

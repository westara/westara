import { describe, expect, it } from "vitest";

import {
  ibanLast4,
  isValidIbanFormat,
  maskIban,
  normalizeIban,
  normalizeInstitutionName,
  parseIbanForStorage,
  storedAccountIbanLast4,
} from "@/lib/captain/accounts/account-iban-shared";
import { BOOK_FIELD_PREFIX } from "@/lib/crypto/book-envelope-core";

describe("normalizeIban", () => {
  it("strips spaces and uppercases", () => {
    expect(normalizeIban("de89 3704 0044 0532 0130 00")).toBe(
      "DE89370400440532013000",
    );
  });

  it("returns null for empty", () => {
    expect(normalizeIban("  ")).toBeNull();
    expect(normalizeIban(null)).toBeNull();
  });
});

describe("isValidIbanFormat", () => {
  it("accepts a known valid DE IBAN", () => {
    expect(isValidIbanFormat("DE89 3704 0044 0532 0130 00")).toBe(true);
  });

  it("rejects wrong check digits", () => {
    expect(isValidIbanFormat("DE00370400440532013000")).toBe(false);
  });

  it("rejects short garbage", () => {
    expect(isValidIbanFormat("DE12")).toBe(false);
    expect(isValidIbanFormat("123456789012345")).toBe(false);
  });
});

describe("maskIban / last4", () => {
  it("masks calmly", () => {
    expect(maskIban("DE89370400440532013000")).toBe("DE89 ···· 3000");
    expect(ibanLast4("DE89370400440532013000")).toBe("3000");
  });

  it("prefers a stored last-4 and otherwise uses the IBAN tail", () => {
    expect(
      storedAccountIbanLast4({
        ibanLast4: "3000",
        iban: "DE89370400440532013000",
      }),
    ).toBe("3000");
    expect(
      storedAccountIbanLast4({
        ibanLast4: null,
        iban: "DE89370400440532013000",
      }),
    ).toBe("3000");
    expect(storedAccountIbanLast4({ ibanLast4: "  ", iban: null })).toBeNull();
  });

  it("never returns the tail of a sealed book value", () => {
    const sealed = `${BOOK_FIELD_PREFIX}AbCdEfGhIjKlMnOpQrStUvWxYz0123456789wxyz`;
    expect(
      storedAccountIbanLast4({ ibanLast4: null, iban: sealed }),
    ).toBeNull();
    expect(storedAccountIbanLast4({ ibanLast4: "3000", iban: sealed })).toBe(
      "3000",
    );
  });

  it("derives the tail of a synthetic plaintext IBAN without mod-97 (S2-11)", () => {
    expect(
      storedAccountIbanLast4({
        ibanLast4: null,
        iban: "DE00000000000000000071",
      }),
    ).toBe("0071");
  });

  it("rejects empty and non-IBAN-shaped values", () => {
    expect(storedAccountIbanLast4({ ibanLast4: null, iban: "" })).toBeNull();
    expect(
      storedAccountIbanLast4({ ibanLast4: null, iban: "not-an-iban" }),
    ).toBeNull();
  });
});

describe("parseIbanForStorage", () => {
  it("stores null for empty", () => {
    expect(parseIbanForStorage("")).toEqual({ iban: null, ibanLast4: null });
  });

  it("stores last4 only, never the compact IBAN", () => {
    expect(parseIbanForStorage("de89 3704 0044 0532 0130 00")).toEqual({
      iban: null,
      ibanLast4: "3000",
    });
  });

  it("throws on invalid", () => {
    expect(() => parseIbanForStorage("DE00INVALID")).toThrow("INVALID_IBAN");
  });
});

describe("normalizeInstitutionName", () => {
  it("trims and clamps", () => {
    expect(normalizeInstitutionName("  Musterbank AG  ")).toBe("Musterbank AG");
    expect(normalizeInstitutionName("x".repeat(200))?.length).toBe(120);
  });

  it("repairs latin-1 ü stored as a replacement character", () => {
    expect(normalizeInstitutionName("Musterbank M\uFFFDnchen eG")).toBe(
      "Musterbank München eG",
    );
  });
});

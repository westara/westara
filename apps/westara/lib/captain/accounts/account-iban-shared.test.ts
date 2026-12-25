import { describe, expect, it } from "vitest";

import {
  bankImportFullIbanMatches,
  fullIbanMatchAccountIds,
  ibanLast4,
  isValidIbanFormat,
  maskIban,
  normalizeIban,
  normalizeInstitutionName,
  parseIbanForStorage,
  parseManualIbanInput,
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

  it("stores null for null, undefined and blanks (clear path)", () => {
    for (const raw of [null, undefined, "   "]) {
      expect(parseIbanForStorage(raw)).toEqual({ iban: null, ibanLast4: null });
    }
  });

  it("returns the normalized full IBAN (the server seals it when the book envelope is configured) and its last4", () => {
    expect(parseIbanForStorage("de89 3704 0044 0532 0130 00")).toEqual({
      iban: "DE89370400440532013000",
      ibanLast4: "3000",
    });
  });

  it("throws on invalid", () => {
    expect(() => parseIbanForStorage("DE00INVALID")).toThrow("INVALID_IBAN");
    // Right shape, wrong check digits.
    expect(() => parseIbanForStorage("DE00370400440532013000")).toThrow(
      "INVALID_IBAN",
    );
  });

  it("a manually typed IBAN matches the same CAMT file IBAN; last4-only rows do not", () => {
    const typed = parseIbanForStorage("  de89 3704-0044 0532 0130 00 ");
    const fileIban = "DE89 3704 0044 0532 0130 00";
    expect(bankImportFullIbanMatches(fileIban, typed.iban)).toBe(true);
    expect(
      fullIbanMatchAccountIds(fileIban, [
        { id: "typed", iban: typed.iban },
        { id: "last4-only", iban: null },
        {
          id: "other",
          iban: parseIbanForStorage("DE02120300000000202051").iban,
        },
      ]),
    ).toEqual(["typed"]);
  });

  it("stays strict: last-4-only input is refused (provider paths retry without it)", () => {
    expect(() => parseIbanForStorage("8862")).toThrow("INVALID_IBAN");
  });
});

/**
 * Account form opt-out: "enter only the last four digits, and no full IBAN is
 * stored". Before this helper, "8862" threw INVALID_IBAN on save.
 */
describe("parseManualIbanInput", () => {
  it("last four digits keep last4 only, no full IBAN", () => {
    expect(parseManualIbanInput("8862")).toEqual({
      iban: null,
      ibanLast4: "8862",
    });
  });

  it("one to four letters or digits are accepted, uppercased, spaces ignored", () => {
    expect(parseManualIbanInput("88")).toEqual({ iban: null, ibanLast4: "88" });
    expect(parseManualIbanInput(" 88 62 ")).toEqual({
      iban: null,
      ibanLast4: "8862",
    });
    expect(parseManualIbanInput("30a0")).toEqual({
      iban: null,
      ibanLast4: "30A0",
    });
  });

  it("a valid full IBAN is unchanged from parseIbanForStorage", () => {
    expect(parseManualIbanInput("de89 3704 0044 0532 0130 00")).toEqual({
      iban: "DE89370400440532013000",
      ibanLast4: "3000",
    });
  });

  it("other non-empty input is still INVALID_IBAN", () => {
    for (const raw of [
      "DE00INVALID",
      "12-3",
      "88620",
      "12.3",
      "DE00370400440532013000",
    ]) {
      expect(() => parseManualIbanInput(raw), raw).toThrow("INVALID_IBAN");
    }
  });

  it("empty, blank and null clear both fields", () => {
    for (const raw of ["", "   ", null, undefined]) {
      expect(parseManualIbanInput(raw)).toEqual({
        iban: null,
        ibanLast4: null,
      });
    }
  });

  it("a last4-only row never matches a CAMT file IBAN", () => {
    const fileIban = "DE89 3704 0044 0532 0130 00";
    const last4Only = parseManualIbanInput("3000");
    expect(
      fullIbanMatchAccountIds(fileIban, [{ id: "a", ...last4Only }]),
    ).toEqual([]);
    expect(
      fullIbanMatchAccountIds(fileIban, [{ id: "a", iban: null }]),
    ).toEqual([]);
  });
});

describe("Remove IBAN (iban -> null, last4 kept)", () => {
  it("a row that held the full IBAN matches before removal and not after", () => {
    const fileIban = "DE89 3704 0044 0532 0130 00";
    const stored = parseManualIbanInput("DE89370400440532013000");
    const before = { id: "giro", ...stored };
    expect(fullIbanMatchAccountIds(fileIban, [before])).toEqual(["giro"]);

    const after = { ...before, iban: null };
    expect(after.ibanLast4).toBe("3000");
    expect(fullIbanMatchAccountIds(fileIban, [after])).toEqual([]);
    expect(storedAccountIbanLast4(after)).toBe("3000");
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

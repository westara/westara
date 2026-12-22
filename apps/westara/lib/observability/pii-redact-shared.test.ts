import { describe, expect, it } from "vitest";

import {
  isBookingPiiKey,
  redactIbanLikeTokens,
  redactIbansForAi,
  redactOpsAuditMetadata,
} from "@/lib/observability/pii-redact-shared";

const COMPACT = "DE89370400440532013000";
const SPACED = "DE89 3704 0044 0532 0130 00";

describe("isBookingPiiKey", () => {
  it("matches IBAN and remittance keys, not last4 / masked", () => {
    expect(isBookingPiiKey("iban")).toBe(true);
    expect(isBookingPiiKey("ibanFull")).toBe(true);
    expect(isBookingPiiKey("payee")).toBe(true);
    expect(isBookingPiiKey("remittance")).toBe(true);
    expect(isBookingPiiKey("ibanLast4")).toBe(false);
    expect(isBookingPiiKey("ibanMasked")).toBe(false);
    expect(isBookingPiiKey("accountLast4")).toBe(false);
  });
});

describe("redactIbanLikeTokens", () => {
  it("replaces compact and spaced German IBANs", () => {
    expect(redactIbanLikeTokens(`REWE ${SPACED}`)).toBe("REWE [account]");
    expect(redactIbanLikeTokens(`Salary ${COMPACT}`)).toBe("Salary [account]");
    expect(redactIbanLikeTokens(`vendor ${COMPACT} timeout`)).toBe(
      "vendor [account] timeout",
    );
  });

  it("keeps last-4 display", () => {
    expect(redactIbanLikeTokens("Giro · 4321")).toBe("Giro · 4321");
  });
});

describe("redactOpsAuditMetadata", () => {
  it("keeps holdings.reconcile users[] and redacts payee / IBAN", () => {
    const users = [
      { userId: "u1", mismatchCount: 2, healed: 1 },
      { userId: "u2", mismatchCount: 0, healed: 0 },
    ];
    const safe = redactOpsAuditMetadata({
      usersScanned: 2,
      mismatchesFound: 2,
      healed: 1,
      users,
      payee: "REWE",
      note: `Salary ${COMPACT}`,
    });
    expect(safe.users).toEqual(users);
    expect(safe.usersScanned).toBe(2);
    expect(safe.payee).toBe("[redacted]");
    expect(safe.note).toBe("Salary [account]");
  });
});

describe("redactIbanLikeTokens (logs/Sentry): strict + loose", () => {
  it("logs/Sentry: a wrong-checksum IBAN is still redacted (loose layer)", () => {
    expect(redactIbanLikeTokens("x DE00 1234 5678 9012 3456 78 y")).toBe(
      "x [account] y",
    );
    expect(redactIbanLikeTokens("x DE00123456789012345678 y")).toBe(
      "x [account] y",
    );
  });

  it.each([
    ["trailing word survives", `${SPACED} bezahlt`, "[account] bezahlt"],
    ["line break", "DE89 3704 0044\n0532 0130 00", "[account]"],
    ["NBSP", SPACED.replace(/ /g, "\u00a0"), "[account]"],
    ["narrow NBSP", SPACED.replace(/ /g, "\u202f"), "[account]"],
    [
      "dotted",
      "Rent DE89.3704.0044.0532.0130.00 today",
      "Rent [account] today",
    ],
    ["glued label", `IBAN${COMPACT}`, "IBAN[account]"],
    ["lowercase", COMPACT.toLowerCase(), "[account]"],
    ["French", "FR14 2004 1010 0505 0001 3M02 606 ok", "[account] ok"],
    ["IBAN inside a failed candidate", `KW42 ${SPACED} x`, "KW42 [account] x"],
  ])("redacts %s", (_label, text, expected) => {
    expect(redactIbanLikeTokens(text)).toBe(expected);
  });
});

describe("IBAN redaction edge cases (AI vs logs)", () => {
  const ai = (text: string) => redactIbansForAi(text, "[account]");

  function expectBoth(text: string, expected: string) {
    expect(ai(text)).toBe(expected);
    expect(redactIbanLikeTokens(text)).toBe(expected);
  }

  it("redacts a grouped IBAN after a newline and three or four indent spaces", () => {
    const three = "DE89 3704 0044\n   0532 0130 00";
    const four = "DE89 3704 0044\n    0532 0130 00";
    expectBoth(three, "[account]");
    expectBoth(four, "[account]");
  });

  it("does not join an IBAN across two newlines, even with indent spaces", () => {
    expectBoth(
      "DE89 3704 0044\n\n0532 0130 00",
      "DE89 3704 0044\n\n0532 0130 00",
    );
    expectBoth(
      "DE89 3704 0044\n   \n0532 0130 00",
      "DE89 3704 0044\n   \n0532 0130 00",
    );
  });

  it("treats a soft hyphen as a separator, including a mistyped wrap", () => {
    expectBoth(
      "DE89\u00ad3704\u00ad0044\u00ad0532\u00ad0130\u00ad00",
      "[account]",
    );
    expectBoth(
      "DE89\u00ad3704\u00ad0044\u00ad0532\u00ad0131\u00ad00",
      "[account]",
    );
    const mixed = "pay DE89\u00ad3704 0044 0532 0131 00 now";
    expectBoth(mixed, mixed);
  });

  it("redacts iban and Iban glued to a compact IBAN, not other words", () => {
    expectBoth(`iban${COMPACT}`, "iban[account]");
    expectBoth(`Iban${COMPACT}`, "Iban[account]");
    expectBoth(`iban ${COMPACT}`, "iban [account]");
    expectBoth(`ref${COMPACT}`, `ref${COMPACT}`);
  });

  it("keeps a grouped ASML ISIN and still redacts a near-NL IBAN", () => {
    const isin = "NL00 1179 4037 1234 56";
    expectBoth(isin, isin);
    expectBoth("pay NL91 ABNA 0417 1643 01 now", "pay [account] now");
    expectBoth("pay NL91 ABN 0417 1643 00 now", "pay [account] now");
  });

  it("redacts a slash-only typo without joining a slash date", () => {
    expectBoth("pay DE89/3704/0044/0532/0131/00 now", "pay [account] now");
    expectBoth("due 2026/10/18", "due 2026/10/18");
    expectBoth(
      "DE89/3704/0044/0532/0131/00/2026/10/18",
      "[account]/2026/10/18",
    );
    const mixed = "pay DE89 3704/0044/0532/0131/00 now";
    expectBoth(mixed, mixed);
  });

  it.each([
    ["spaced date groups", "DE12 3456 7890 2026 10 18"],
    ["NL ISIN and ticker", "NL00 1179 4037 ASML"],
    ["word inside print groups", "DE00 0514 0008 Ref 1234 5678 90"],
  ])("keeps %s on the AI layer and on logs", (_label, text) => {
    expectBoth(text, text);
  });
});

describe("IBAN registry consistency", () => {
  it("every BBAN structure sums to the country length minus 4", async () => {
    const { ibanRegistryForTest } = await import(
      "@/lib/observability/pii-redact-shared"
    );
    const { length, bban } = ibanRegistryForTest();
    for (const [country, spec] of Object.entries(bban)) {
      const sum = [...spec.matchAll(/(\d+)[nac]/g)].reduce(
        (n, m) => n + Number(m[1]),
        0,
      );
      expect(sum, country).toBe((length[country] ?? 0) - 4);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  bankImportFullIbanMatches,
  fullIbanMatchAccountIds,
  parseIbanForStorage,
} from "@/lib/captain/accounts/account-iban-shared";
import {
  fetchAccountHoldingBreakdowns,
  toSettingsRow,
} from "@/lib/captain/accounts/accounts-settings-map";
import {
  BOOK_FIELD_PREFIX,
  encryptBookField,
  mintBookDek,
  revealBookField,
} from "@/lib/crypto/book-envelope-core";
import type { CaptainDb } from "@/lib/db/with-user";

const baseRow = {
  id: "acc-1",
  name: "Giro",
  slug: "giro",
  accountType: "bank_cash",
  ownerLabel: null,
  attribution: "personal",
  color: null,
  connectionStatus: "manual",
  isActive: true,
};

function fakeDb(rows: unknown[]): CaptainDb {
  const chain = {
    select: () => chain,
    from: () => chain,
    innerJoin: () => chain,
    where: async () => rows,
  };
  return chain as unknown as CaptainDb;
}

describe("settings IBAN", () => {
  const fullIban = "DE89370400440532013000";

  it("drops a legacy full IBAN and keeps its last four", () => {
    const row = toSettingsRow({
      ...baseRow,
      iban: fullIban,
      ibanLast4: null,
    });
    expect(row.iban).toBeNull();
    expect(row.ibanLast4).toBe("3000");
    expect(JSON.stringify(row)).not.toContain(fullIban);
  });

  it("derives the last four like the server accept: a blank stored value falls back to the IBAN (S2-11)", () => {
    const row = toSettingsRow({
      ...baseRow,
      iban: fullIban,
      ibanLast4: "  ",
    });
    expect(row.ibanLast4).toBe("3000");
  });

  it("keeps a stored last four and still returns no IBAN", () => {
    const row = toSettingsRow({
      ...baseRow,
      iban: fullIban,
      ibanLast4: "3000",
    });
    expect(row.iban).toBeNull();
    expect(row.ibanLast4).toBe("3000");
    expect(JSON.stringify(row)).not.toContain(fullIban);
  });
});

describe("hasStoredFullIban (Remove IBAN flag)", () => {
  const HOUSEHOLD = "11111111-1111-4111-8111-111111111111";
  const fullIban = "DE89370400440532013000";
  const sealed = encryptBookField(fullIban, mintBookDek(), HOUSEHOLD);

  it.each([
    ["plaintext (legacy or no book envelope)", fullIban, true],
    ["sealed, unrevealed", sealed, true],
    ["null (last4 only or removed)", null, false],
    ["blank", "  ", false],
  ] as const)(
    "%s -> %s, and never the IBAN or ciphertext",
    (_label, iban, expected) => {
      const row = toSettingsRow({ ...baseRow, iban, ibanLast4: "3000" });
      expect(row.hasStoredFullIban).toBe(expected);
      expect(row.iban).toBeNull();
      expect(row.ibanLast4).toBe("3000");
      const json = JSON.stringify(row);
      expect(json).not.toContain(fullIban);
      expect(json).not.toContain(BOOK_FIELD_PREFIX);
    },
  );
});

describe("manually typed full IBAN (sealed household book field)", () => {
  const HOUSEHOLD = "11111111-1111-4111-8111-111111111111";
  const typed = "de89 3704 0044 0532 0130 00";
  const fileIban = "DE89370400440532013000";

  it("never sends a typed full IBAN to the client, plain or sealed", () => {
    const stored = parseIbanForStorage(typed);
    const sealed = encryptBookField(
      stored.iban ?? "",
      mintBookDek(),
      HOUSEHOLD,
    );
    for (const iban of [stored.iban, sealed]) {
      const row = toSettingsRow({
        ...baseRow,
        iban,
        ibanLast4: stored.ibanLast4,
      });
      expect(row.iban).toBeNull();
      expect(row.ibanLast4).toBe("3000");
      const json = JSON.stringify(row);
      expect(json).not.toContain(fileIban);
      expect(json).not.toContain(BOOK_FIELD_PREFIX);
    }
  });

  it("round-trips seal -> reveal and then matches the CAMT file IBAN", () => {
    const dek = mintBookDek();
    const stored = parseIbanForStorage(typed);
    const sealed = encryptBookField(stored.iban ?? "", dek, HOUSEHOLD);
    expect(sealed.startsWith(BOOK_FIELD_PREFIX)).toBe(true);
    expect(sealed).not.toContain(fileIban);
    // Unrevealed ciphertext never matches.
    expect(bankImportFullIbanMatches(fileIban, sealed)).toBe(false);

    const revealed = revealBookField(sealed, dek, HOUSEHOLD);
    expect(revealed).toBe(fileIban);
    expect(
      fullIbanMatchAccountIds(fileIban, [
        { id: "typed", iban: revealed },
        { id: "last4-only", iban: null },
      ]),
    ).toEqual(["typed"]);
    // Wrong household (AAD) reveals nothing, so nothing matches.
    expect(
      revealBookField(sealed, dek, "22222222-2222-4222-8222-222222222222"),
    ).toBeNull();
  });
});

describe("Konto native cash saldo", () => {
  it("sums cash quantity per symbol in its own currency", async () => {
    const breakdowns = await fetchAccountHoldingBreakdowns(
      fakeDb([
        {
          accountId: "acc-1",
          symbol: "EUR",
          assetClass: "cash",
          accountType: "bank_cash",
          marketValue: "1085.00",
          quantity: "1000",
        },
        {
          accountId: "acc-1",
          symbol: "usd",
          assetClass: "cash",
          accountType: "bank_cash",
          marketValue: "50.00",
          quantity: "50",
        },
        {
          accountId: "acc-1",
          symbol: "VWCE",
          assetClass: "etf",
          accountType: "broker",
          marketValue: "200.00",
          quantity: "2",
        },
      ]),
      ["user-1"],
    );
    expect(breakdowns.get("acc-1")?.cashQuantityBySymbol).toEqual({
      EUR: 1000,
      USD: 50,
    });
  });

  it("keeps a EUR Giro on a USD home in EUR beside the USD hero", () => {
    const row = toSettingsRow(
      { ...baseRow, nativeCurrency: "eur" },
      {
        positionCount: 1,
        totalValue: 1085,
        cashValue: 1085,
        cashQuantityBySymbol: { EUR: 1000 },
      },
    );
    expect(row.nativeCurrency).toBe("EUR");
    expect(row.totalValue).toBe(1085);
    expect(row.nativeCashBalance).toBe(1000);
  });

  it("has no native saldo when the account holds no cash in its currency", () => {
    const row = toSettingsRow(
      { ...baseRow, nativeCurrency: "CHF" },
      {
        positionCount: 1,
        totalValue: 50,
        cashQuantityBySymbol: { USD: 50 },
      },
    );
    expect(row.nativeCashBalance).toBeNull();
  });
});

describe("card holdings are debt, not cash (1000 / 5000 / -686.95)", () => {
  it("routes card EUR out of cashValue and cashQuantityBySymbol", async () => {
    const breakdowns = await fetchAccountHoldingBreakdowns(
      fakeDb([
        {
          accountId: "bank-1",
          symbol: "EUR",
          assetClass: "cash",
          accountType: "bank_cash",
          marketValue: 1000,
          quantity: 1000,
        },
        {
          accountId: "broker-1",
          symbol: "XAU",
          assetClass: "commodity",
          accountType: "broker",
          marketValue: 5000,
          quantity: 1,
        },
        {
          accountId: "card-1",
          symbol: "EUR",
          assetClass: "cash",
          accountType: "credit_card",
          marketValue: -686.95,
          quantity: -686.95,
        },
      ]),
      ["user-1"],
    );

    expect(breakdowns.get("bank-1")).toMatchObject({
      cashValue: 1000,
      debtValue: 0,
      equitiesValue: 0,
      cashQuantityBySymbol: { EUR: 1000 },
    });
    expect(breakdowns.get("broker-1")).toMatchObject({
      cashValue: 0,
      equitiesValue: 5000,
      cashQuantityBySymbol: {},
    });
    expect(breakdowns.get("card-1")).toMatchObject({
      cashValue: 0,
      debtValue: -686.95,
      equitiesValue: 0,
      cashQuantityBySymbol: {},
    });
  });
});

import type { useTranslations } from "next-intl";
import { describe, expect, it } from "vitest";

import {
  buildAccountTreasuryBreakdown,
  formatAccountCompositionLine,
} from "@/hooks/accounts-treasury-copy";

type AccountsTranslator = ReturnType<typeof useTranslations<"accounts">>;

const MESSAGES: Record<string, string> = {
  "composition.cash": "{amount} cash",
  "composition.btc": "{amount} BTC",
  "composition.equities": "{amount} equities",
  "composition.xbt": "{amount} Bitcoin XBT",
  "treasury.equities": "Equities",
  "treasury.cash": "Cash",
  "treasury.btc": "Bitcoin BTC",
  "treasury.xbt": "Bitcoin XBT",
};

function accountsT(): AccountsTranslator {
  const t = (key: string) => MESSAGES[key] ?? key;
  return Object.assign(t, {
    raw: (key: string) => MESSAGES[key] ?? key,
  }) as AccountsTranslator;
}

const money = (value: number) => String(value);

describe("account treasury copy", () => {
  it("keeps a Bitcoin BTC row off the Bitcoin XBT line", () => {
    expect(
      formatAccountCompositionLine(
        { cashValue: 0, btcValue: 80, equitiesValue: 0, xbtValue: 0 },
        accountsT(),
        money,
      ),
    ).toBe("80 BTC");
  });

  it("adds Bitcoin XBT only when that sleeve has value", () => {
    expect(
      formatAccountCompositionLine(
        { cashValue: 10, btcValue: 80, equitiesValue: 20, xbtValue: 3 },
        accountsT(),
        money,
      ),
    ).toBe("10 cash · 80 BTC · 20 equities · 3 Bitcoin XBT");
  });

  it("draws no Bitcoin XBT meter row at zero weight", () => {
    const rows = buildAccountTreasuryBreakdown(
      {
        equitiesValue: 70,
        cashValue: 20,
        btcValue: 10,
        xbtValue: 0,
        totalValue: 100,
      },
      accountsT(),
    );
    expect(rows.map((row) => row.sleeve)).toEqual(["equities", "cash", "btc"]);
  });

  it("keeps BTCB2 on its own meter and out of Bitcoin", () => {
    const rows = buildAccountTreasuryBreakdown(
      {
        equitiesValue: 0,
        cashValue: 0,
        btcValue: 80,
        xbtValue: 20,
        totalValue: 100,
        cashCurrencies: ["EUR"],
      },
      accountsT(),
    );
    expect(rows.map((row) => row.label)).toEqual([
      "Equities",
      "EUR",
      "Bitcoin BTC",
      "Bitcoin XBT",
    ]);
    expect(rows.find((row) => row.sleeve === "btc")).toMatchObject({
      value: 80,
      meterVariant: "btc",
    });
    expect(rows.find((row) => row.sleeve === "xbt")).toMatchObject({
      value: 20,
      pct: 20,
      meterVariant: "xbt",
    });
  });
});

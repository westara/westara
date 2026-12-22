import type { useTranslations } from "next-intl";

import type { TreasuryBreakdownRow } from "@/components/captain/accounts/account-treasury-breakdown";
import { formatCashTreasuryLabel } from "@/lib/captain/bridge/treasury-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type AccountsTranslator = ReturnType<typeof useTranslations<"accounts">>;

export type AccountCompositionValues = {
  cashValue: number;
  btcValue: number;
  equitiesValue: number;
  xbtValue?: number;
};

/** Joined sleeve line for an account row. Bitcoin XBT appears only when it has value. */
export function formatAccountCompositionLine(
  row: AccountCompositionValues,
  t: AccountsTranslator,
  money: (value: number) => string,
): string | null {
  const parts: string[] = [];
  if (row.cashValue > 0) {
    parts.push(
      formatMessage(t.raw("composition.cash"), {
        amount: money(row.cashValue),
      }),
    );
  }
  if (row.btcValue > 0) {
    parts.push(
      formatMessage(t.raw("composition.btc"), {
        amount: money(row.btcValue),
      }),
    );
  }
  if (row.equitiesValue > 0) {
    parts.push(
      formatMessage(t.raw("composition.equities"), {
        amount: money(row.equitiesValue),
      }),
    );
  }
  if ((row.xbtValue ?? 0) > 0) {
    parts.push(
      formatMessage(t.raw("composition.xbt"), {
        amount: money(row.xbtValue ?? 0),
      }),
    );
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export type AccountTreasuryRowInput = {
  equitiesValue: number;
  cashValue: number;
  btcValue: number;
  xbtValue?: number;
  totalValue: number;
  /** Distinct cash ISO codes for smart Cash / EUR labels. */
  cashCurrencies?: string[];
};

/** Sleeve rows for the account meter. A zero Bitcoin XBT weight draws no row. */
export function buildAccountTreasuryBreakdown(
  input: AccountTreasuryRowInput,
  t: AccountsTranslator,
): TreasuryBreakdownRow[] {
  const xbtValue = input.xbtValue ?? 0;
  const total =
    input.cashValue + input.btcValue + input.equitiesValue + xbtValue ||
    input.totalValue;
  if (total <= 0) return [];

  return [
    {
      sleeve: "equities",
      label: t("treasury.equities"),
      value: input.equitiesValue,
      pct: (input.equitiesValue / total) * 100,
    },
    {
      sleeve: "cash",
      label: formatCashTreasuryLabel(
        input.cashCurrencies ?? [],
        t("treasury.cash"),
      ),
      value: input.cashValue,
      pct: (input.cashValue / total) * 100,
    },
    {
      sleeve: "btc",
      label: t("treasury.btc"),
      value: input.btcValue,
      pct: (input.btcValue / total) * 100,
      meterVariant: "btc",
    },
    ...(xbtValue > 0
      ? [
          {
            sleeve: "xbt" as const,
            label: t("treasury.xbt"),
            value: xbtValue,
            pct: (xbtValue / total) * 100,
            meterVariant: "xbt" as const,
          },
        ]
      : []),
  ];
}

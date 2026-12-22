/**
 * Books behind Vermögen from one holdings load. Pure.
 * Tag and the treasury percents stay on the quoted book. Report funds and
 * Strategien count in wealth and in Anlagen. Positionen divide by the
 * holdings they list, so their shares add up to 100 % (2026-12-21).
 */

import type {
  AccountsNetWorthMarketBook,
  AccountsNetWorthMarketMark,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import { bridgeInvestedHoldingsAum } from "@/lib/captain/bridge/family-wealth-scope-shared";
import {
  computeTreasuryBreakdown,
  type TreasuryBreakdown,
  type TreasuryHoldingRow,
} from "@/lib/captain/bridge/treasury-shared";
import {
  quotedBookValue,
  statementFundValue,
} from "@/lib/captain/statements/statement-shared";

export type BridgeHoldingsBook = {
  /** Holdings without report funds. Tag and the treasury percents use it. */
  quotedAum: number;
  /** Report funds plus Strategien. In wealth, not in Tag. */
  statementNet: number;
  /** Quoted treasury. Report funds and Strategien ride along for Anlagen. */
  treasury: TreasuryBreakdown;
  /** Positionen on Alles: every holding, report funds included. */
  positionsAum: number;
  /** Positionen on Anlagen: the same holdings without cash. */
  investedPositionsAum: number;
};

export function bridgeHoldingsBook(input: {
  /**
   * FX-marked rows, the ones `holdingsAum` sums. Report funds carry
   * `quoteMode: "statement"`. Raw rows hold the stamped value, which drifts
   * from the live mark when FX moves and stays set when the rate is missing.
   */
  markedRows: (TreasuryHoldingRow & { quoteMode?: string | null })[];
  /** Every holding in base, report funds included. */
  holdingsAum: number;
  /** Included Strategien Endwert in base. */
  sleeveNet: number;
  baseCurrency?: string;
}): BridgeHoldingsBook {
  const holdingsAum = Number.isFinite(input.holdingsAum)
    ? input.holdingsAum
    : 0;
  const sleeveNet = Number.isFinite(input.sleeveNet) ? input.sleeveNet : 0;
  const quotedAum = quotedBookValue(input.markedRows, holdingsAum);
  const fundValue = statementFundValue(input.markedRows);
  const treasury: TreasuryBreakdown = {
    ...computeTreasuryBreakdown(input.markedRows, quotedAum, {
      baseCurrency: input.baseCurrency,
    }),
    statementFundValue: fundValue,
    statementSleeveValue: sleeveNet,
  };
  return {
    quotedAum,
    statementNet: fundValue + sleeveNet,
    treasury,
    positionsAum: holdingsAum,
    investedPositionsAum: bridgeInvestedHoldingsAum(treasury),
  };
}

/**
 * Depots that hold a Strategie counted in wealth. Same filter as
 * `statementSleeveWealth`, so the Konten card counts each Depot once.
 */
export function includedStatementSleeveAccountIds(
  views: readonly {
    accountId: string;
    includeInTotal: boolean;
    fxMissing: boolean;
    valueBase: number | null;
  }[],
): string[] {
  const ids = new Set<string>();
  for (const view of views) {
    if (!view.includeInTotal || view.fxMissing || view.valueBase == null) {
      continue;
    }
    if (!(view.valueBase > 0)) continue;
    ids.add(view.accountId);
  }
  return [...ids];
}

type StatementSleeveValueView = {
  accountId: string;
  includeInTotal: boolean;
  fxMissing: boolean;
  valueBase: number | null;
};

/** Included Strategien Endwert per Depot, same filter as above. */
export function includedStatementSleeveValueByAccount(
  views: readonly StatementSleeveValueView[],
): Map<string, number> {
  const byAccount = new Map<string, number>();
  for (const view of views) {
    if (!view.includeInTotal || view.fxMissing || view.valueBase == null) {
      continue;
    }
    if (!(view.valueBase > 0)) continue;
    byAccount.set(
      view.accountId,
      (byAccount.get(view.accountId) ?? 0) + view.valueBase,
    );
  }
  return byAccount;
}

/**
 * The Konten ring's market book with Strategien in it (2026-12-22). Konten
 * rows already carried each Depot's Strategie, but the headline, the ring
 * and MCP left them out, so Konten sat below Vermögen by their Endwert.
 * They count as invested, on their Depot's mark.
 */
export function withStatementSleevesInRingBook(
  book: AccountsNetWorthMarketBook,
  views: readonly StatementSleeveValueView[],
): AccountsNetWorthMarketBook {
  const byAccount = includedStatementSleeveValueByAccount(views);
  if (byAccount.size === 0) return book;
  const marks: Record<string, AccountsNetWorthMarketMark> = {
    ...book.marks,
  };
  let net = 0;
  for (const [accountId, value] of byAccount) {
    net += value;
    const mark = marks[accountId];
    marks[accountId] = mark
      ? { ...mark, value: mark.value + value, invested: mark.invested + value }
      : { value, cash: 0, invested: value, btc: 0, xbt: 0 };
  }
  return {
    ...book,
    marketAum: book.marketAum + net,
    investedAum: book.investedAum + net,
    marks,
  };
}

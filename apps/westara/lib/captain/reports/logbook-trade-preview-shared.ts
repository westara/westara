/**
 * Pure trade impact preview numbers for the logbook form sheet.
 */

import type { TransactionType } from "@/lib/captain/core/types";
import { formatStockSplitRatioLabel } from "@/lib/captain/ledger/stock-split-shared";
import { estimateLogbookCashImpact } from "@/lib/captain/reports/logbook-form-shared";

export type LogbookTradePreview = {
  qty: number | null;
  price: number | null;
  estAmount: number | null;
  fee: number;
  tax: number;
  cashImpact: number | null;
  splitFrom: number | null;
  splitTo: number | null;
  splitLabel: string | null;
};

export type LogbookTradePreviewInput = {
  transactionType: TransactionType | string;
  isStockSplit: boolean;
  quantity: number | null;
  price: number | null;
  amount: number | null;
  fee: number;
  tax: number;
  splitFromQty: number | null;
  splitToQty: number | null;
};

/** Build signed cash impact + display amounts for the impact preview rail. */
export function buildLogbookTradePreview(
  input: LogbookTradePreviewInput,
): LogbookTradePreview {
  const qty = input.isStockSplit ? input.splitToQty : input.quantity;
  const fee = input.fee;
  const tax = input.tax;
  const estAmountRaw =
    input.amount ??
    (qty != null && input.price != null ? qty * input.price : null);
  const estAmount =
    estAmountRaw != null && Number.isFinite(estAmountRaw)
      ? Math.abs(estAmountRaw)
      : null;
  // Stock splits are non-cash; pass 0 so estimate is defined without an amount.
  const cashImpact = estimateLogbookCashImpact(
    input.transactionType as TransactionType,
    input.isStockSplit ? (estAmount ?? 0) : estAmount,
    fee,
    tax,
  );
  const splitFrom = input.splitFromQty;
  const splitTo = input.splitToQty;
  const splitLabel =
    splitFrom != null &&
    splitTo != null &&
    splitFrom > 0 &&
    splitTo > 0 &&
    splitFrom !== splitTo
      ? formatStockSplitRatioLabel(splitFrom, splitTo)
      : null;

  return {
    qty,
    price: input.price,
    estAmount,
    fee,
    tax,
    cashImpact,
    splitFrom,
    splitTo,
    splitLabel,
  };
}

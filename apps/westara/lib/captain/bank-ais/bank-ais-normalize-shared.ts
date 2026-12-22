/**
 * Normalize aggregator / PSD2 transaction payloads → Captain bank rows.
 * Same shape as CAMT/CSV for integrity + budget_transactions pipeline.
 */

import type {
  RemoteBalance,
  RemoteTransaction,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { generateImportHash } from "@/lib/captain/ai/bank-csv-shared";
import { generateBankAisImportHash } from "@/lib/captain/bank-ais/bank-ais-shared";
import { resolveBankBookingDisplay } from "@/lib/captain/budget/bank-booking-identity-shared";
import type { StatementIntegrityInputTx } from "@/lib/captain/budget/budget-statement-integrity-shared";
import { deriveCardMerchant } from "@/lib/captain/budget/derive-card-merchant-shared";

export type AisMoneyAmount = {
  amount?: string | number;
  currency?: string;
};

/** Berlin Group XS2A booked fields we accept from an aggregator. */
export type BerlinGroupBookedTransaction = {
  transactionId?: string;
  internalTransactionId?: string;
  bookingDate?: string;
  valueDate?: string;
  bookingDateTime?: string;
  remittanceInformationUnstructured?: string;
  remittanceInformationUnstructuredArray?: string[];
  creditorName?: string;
  debtorName?: string;
  additionalInformation?: string;
  transactionAmount?: AisMoneyAmount;
};

export type NormalizedBankAisTransaction = {
  date: string;
  description: string;
  /**
   * Frozen bank Empfänger when a card processor was replaced by the shop name.
   * Rules keep matching on this; display shows the derived payee.
   */
  bankPayee?: string | null;
  amount: number;
  currency: string;
  flow: "expense" | "income";
  importHash: string;
  signedAmount: number;
  providerTxId: string | null;
};

function parseAmount(raw: string | number | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  const cleaned = raw.trim().replace(/\s/g, "").replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function dateOnly(raw: string | undefined): string | null {
  if (!raw) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return m ? m[1] : null;
}

function remittanceFromAis(tx: BerlinGroupBookedTransaction): string | null {
  const parts = [
    tx.remittanceInformationUnstructured,
    ...(tx.remittanceInformationUnstructuredArray ?? []),
  ]
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .map((p) => p.replace(/\s+/g, " ").trim());
  return parts[0] ?? null;
}

function counterpartFromAis(
  tx: BerlinGroupBookedTransaction,
  isDebit: boolean,
): string | null {
  const creditor = tx.creditorName?.replace(/\s+/g, " ").trim() || null;
  const debtor = tx.debtorName?.replace(/\s+/g, " ").trim() || null;
  if (isDebit) return creditor || debtor;
  return debtor || creditor;
}

function bookingFromAis(
  tx: BerlinGroupBookedTransaction,
  isDebit: boolean,
): { description: string; bankPayee: string | null } {
  const counterpart = counterpartFromAis(tx, isDebit);
  const purpose = remittanceFromAis(tx);
  const resolved = resolveBankBookingDisplay({
    counterpart,
    purpose,
    bookingType: tx.additionalInformation?.replace(/\s+/g, " ").trim() || null,
  });
  const description = resolved.payee.slice(0, 240) || "Bank transaction";
  const derived = deriveCardMerchant({
    counterpartyName: counterpart,
    remittance: purpose,
  });
  const bankPayee =
    derived && counterpart && description !== counterpart ? counterpart : null;
  return { description, bankPayee };
}

/**
 * Prefer booking date for statement integrity (matches CAMT BookgDt policy).
 */
export function normalizeBerlinGroupBookedTransaction(
  tx: BerlinGroupBookedTransaction,
  options?: { provider?: string; accountKey?: string | null },
): NormalizedBankAisTransaction | null {
  const provider = options?.provider ?? "open_banking";
  const accountKey = options?.accountKey ?? null;
  const signed = parseAmount(tx.transactionAmount?.amount);
  if (signed == null || signed === 0) return null;

  const date =
    dateOnly(tx.bookingDate) ||
    dateOnly(tx.bookingDateTime) ||
    dateOnly(tx.valueDate);
  if (!date) return null;

  const flow: "expense" | "income" = signed < 0 ? "expense" : "income";
  const amount = Math.abs(signed);
  const currency = (tx.transactionAmount?.currency ?? "EUR")
    .trim()
    .toUpperCase()
    .slice(0, 3);
  const booking = bookingFromAis(tx, signed < 0);
  const description = booking.description;

  const providerTxId =
    tx.transactionId?.trim() || tx.internalTransactionId?.trim() || null;

  const importHash = providerTxId
    ? generateBankAisImportHash(provider, providerTxId, accountKey)
    : generateImportHash({
        date,
        amount,
        description,
        flow,
      }).replace(/^bankcsv:/, "bankais:content:");

  return {
    date,
    description,
    bankPayee: booking.bankPayee,
    amount,
    currency: currency || "EUR",
    flow,
    importHash,
    signedAmount: signed,
    providerTxId,
  };
}

export function normalizeBerlinGroupBookedTransactions(
  booked: readonly BerlinGroupBookedTransaction[],
): NormalizedBankAisTransaction[] {
  const out: NormalizedBankAisTransaction[] = [];
  for (const tx of booked) {
    const n = normalizeBerlinGroupBookedTransaction(tx);
    if (n) out.push(n);
  }
  return out;
}

export function aisRowsToIntegrityTxs(
  rows: readonly NormalizedBankAisTransaction[],
): StatementIntegrityInputTx[] {
  return rows.map((r) => ({
    signedAmount: r.signedAmount,
    bookingDate: r.date,
  }));
}

/** Berlin Group balance types we treat as opening / closing booked. */
export type BerlinGroupBalance = {
  balanceAmount?: AisMoneyAmount;
  balanceType?: string;
  referenceDate?: string;
};

export function extractAisOpeningClosing(
  balances: readonly BerlinGroupBalance[],
): {
  opening: number | null;
  closing: number | null;
  currency: string | null;
} {
  let opening: number | null = null;
  let closing: number | null = null;
  let currency: string | null = null;
  let openingRank = 0;
  let closingRank = 0;

  for (const bal of balances) {
    const type = (bal.balanceType ?? "").toLowerCase();
    const amt = parseAmount(bal.balanceAmount?.amount);
    if (amt == null) continue;
    const ccy = bal.balanceAmount?.currency?.toUpperCase() ?? null;
    if (ccy) currency = ccy;

    // Prefer openingBooked / interimAvailable / expected
    if (type === "openingbooked" || type === "openingavailable") {
      opening = amt;
      openingRank = 3;
    } else if (type.includes("opening") && openingRank < 2) {
      opening = amt;
      openingRank = 2;
    }

    if (type === "closingbooked" || type === "closingavailable") {
      closing = amt;
      closingRank = 3;
    } else if (
      (type === "interimavailable" || type === "expected") &&
      closingRank < 2
    ) {
      closing = amt;
      closingRank = 2;
    } else if (type.includes("closing") && closingRank < 1) {
      closing = amt;
      closingRank = 1;
    }
  }

  return { opening, closing, currency };
}

export function normalizeRemoteAggregationTransaction(
  tx: RemoteTransaction,
  provider: string,
  accountKey?: string | null,
): NormalizedBankAisTransaction | null {
  const signed = parseAmount(tx.amount);
  if (signed == null || signed === 0) return null;
  const date = dateOnly(tx.bookedOn);
  if (!date) return null;
  const flow: "expense" | "income" = signed < 0 ? "expense" : "income";
  const amount = Math.abs(signed);
  const currency = (tx.currency || "EUR").trim().toUpperCase().slice(0, 3);
  const hasParts = Boolean(tx.counterpartName?.trim() || tx.purpose?.trim());
  const counterpart =
    tx.counterpartName || (hasParts ? null : tx.description) || null;
  const purpose = tx.purpose;
  const resolved = resolveBankBookingDisplay({
    counterpart,
    purpose,
    bookingType: tx.bookingType,
  }).payee;
  const description = (resolved || "Bank transaction").slice(0, 240);
  const derived = deriveCardMerchant({
    counterpartyName: counterpart,
    remittance: purpose,
  });
  const bankPayee =
    derived && counterpart && description !== counterpart ? counterpart : null;
  const providerTxId = tx.externalId.trim() || null;
  const importHash = providerTxId
    ? generateBankAisImportHash(provider, providerTxId, accountKey)
    : generateImportHash({
        date,
        amount,
        description,
        flow,
      }).replace(/^bankcsv:/, "bankais:content:");
  return {
    date,
    description,
    bankPayee,
    amount,
    currency: currency || "EUR",
    flow,
    importHash,
    signedAmount: signed,
    providerTxId,
  };
}

export function normalizeRemoteAggregationTransactions(
  rows: readonly RemoteTransaction[],
  provider: string,
  accountKey?: string | null,
): NormalizedBankAisTransaction[] {
  const out: NormalizedBankAisTransaction[] = [];
  for (const tx of rows) {
    const n = normalizeRemoteAggregationTransaction(tx, provider, accountKey);
    if (n) out.push(n);
  }
  return out;
}

export function extractRemoteBalances(balances: readonly RemoteBalance[]): {
  opening: number | null;
  closing: number | null;
  currency: string | null;
} {
  let closing: number | null = null;
  let currency: string | null = null;
  let latestAsOf = "";
  for (const row of balances) {
    const amt = parseAmount(row.amount);
    if (amt == null) continue;
    const ccy = row.currency.trim().toUpperCase();
    if (ccy) currency = ccy;
    const asOf = row.asOf ?? "";
    if (!latestAsOf || asOf >= latestAsOf) {
      latestAsOf = asOf;
      closing = amt;
    }
  }
  return { opening: null, closing, currency };
}

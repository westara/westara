/**
 * Portemonnaie Verlauf: logbook arrivals plus wallet Ausgaben.
 * An ATM deposit still in the tin is shown as the original inflow and the
 * categorized spends, which net to the same remainder the balance uses.
 * Opening plus every row equals the face. A plug covers a short logbook.
 */

import {
  cashWalletLogbookEventValue,
  signedCashDelta,
} from "@/lib/captain/accounts/cash-balance-shared";
import {
  type CashLedgerEditKind,
  cashLedgerEditKind,
  depositOutlivedBooking,
} from "@/lib/captain/budget/budget-cash-ledger-shared";
import {
  CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX,
  withdrawalBookingId,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";

export type CashArrivalOrigin = "opening" | "in" | "out" | "spent" | "plug";

export type CashArrivalLogbookRow = {
  id: string;
  accountId: string;
  date: string;
  createdAt?: string | null;
  transactionType: string;
  /** Stored `amount_eur` (unsigned for an opening). */
  amountEur: number;
  /**
   * Stored `quantity`: an opening takes its sign from it, the same rule as
   * the balance (`cashWalletLogbookEventValue`). Omitted: legacy value as is.
   */
  quantity?: number | null;
  externalRef?: string | null;
  importHash?: string | null;
};

/** An opening or a hand-typed movement: the sheet edits it by its row id. */
export type CashLedgerEdit = {
  kind: CashLedgerEditKind;
  /** EUR in the wallet, as stored. Not the portfolio currency. */
  amount: number;
};

export type CashArrivalBudgetRow = {
  id: string;
  accountId: string | null;
  date: string;
  createdAt?: string | null;
  flow: string;
  amount: number;
  category: string;
  splitRole?: string | null;
  splitParentId?: string | null;
  /** Giro ATM identity (not a wallet booking). */
  atm?: boolean;
};

export type CashArrivalEntry = {
  id: string;
  date: string;
  signed: number;
  running: number;
  origin: CashArrivalOrigin;
  category: string | null;
  /** Wallet Ausgabe the sheet can edit. */
  budgetId: string | null;
  /** Newest categorized part of an ATM slip: undo the last step. */
  undoIdentityId: string | null;
  /** Logbook row the captain may correct here. */
  ledgerEdit: CashLedgerEdit | null;
};

type Draft = {
  id: string;
  date: string;
  createdAt: string;
  seq: number;
  signed: number;
  origin: CashArrivalOrigin;
  category: string | null;
  budgetId: string | null;
  undoIdentityId: string | null;
  ledgerEdit?: CashLedgerEdit | null;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function cents(value: number): number {
  return Math.round(value * 100);
}

function day(value: string): string {
  return value.slice(0, 10);
}

function stamp(value: string | null | undefined): string {
  return value?.slice(0, 24) ?? "";
}

function logbookSigned(row: CashArrivalLogbookRow): number {
  if (row.transactionType === "opening_balance") {
    if (!Number.isFinite(row.amountEur)) return 0;
    if (row.quantity == null) return round2(row.amountEur);
    return round2(
      cashWalletLogbookEventValue({
        transactionType: row.transactionType,
        amountEur: row.amountEur,
        quantity: row.quantity,
      }),
    );
  }
  return round2(signedCashDelta(row.transactionType, row.amountEur));
}

function ledgerEditFor(
  row: CashArrivalLogbookRow,
  outlivedBooking: boolean,
): CashLedgerEdit | null {
  const kind = cashLedgerEditKind(row, outlivedBooking);
  if (!kind) return null;
  const stored = row.quantity ?? row.amountEur;
  return {
    kind,
    amount: round2(kind === "opening" ? stored : Math.abs(stored)),
  };
}

function originForLogbook(type: string, signed: number): CashArrivalOrigin {
  if (type === "opening_balance") return "opening";
  return signed < 0 ? "out" : "in";
}

/**
 * Newest first. The first row's running stand is the face.
 * `plug` is set when the listed rows do not add up (a short logbook).
 */
export function buildCashArrivalTape(input: {
  balance: number;
  walletAccountIds: readonly string[];
  logbook: readonly CashArrivalLogbookRow[];
  budget: readonly CashArrivalBudgetRow[];
}): CashArrivalEntry[] {
  const wallets = new Set(input.walletAccountIds);
  const byId = new Map<string, CashArrivalBudgetRow>();
  for (const row of input.budget) byId.set(row.id, row);
  const legsOf = (identityId: string) =>
    input.budget.filter(
      (row) => row.splitParentId === identityId && row.splitRole === "leg",
    );
  const outlived = (row: CashArrivalLogbookRow) => {
    const id = withdrawalBookingId(row.externalRef);
    return id != null && depositOutlivedBooking(byId.get(id) ?? null);
  };
  const lastOpening = new Map<string, string>();
  for (const row of input.logbook) {
    if (!wallets.has(row.accountId)) continue;
    if (row.transactionType !== "opening_balance") continue;
    const date = day(row.date);
    const prev = lastOpening.get(row.accountId) ?? "";
    if (date > prev) lastOpening.set(row.accountId, date);
  }

  const drafts: Draft[] = [];
  const consumed = new Set<string>();

  for (const row of input.logbook) {
    if (!wallets.has(row.accountId)) continue;
    const ref = row.externalRef?.trim().toLowerCase() ?? "";
    const atm =
      row.transactionType === "transfer_in" &&
      ref.startsWith(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX);
    if (atm) {
      const identityId = ref.slice(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX.length);
      consumed.add(identityId);
      const identity = byId.get(identityId);
      const spends = legsOf(identityId).filter(
        (leg) => !isBudgetAccountTransferCategory(leg.category),
      );
      const original =
        identity == null ? null : round2(Math.abs(identity.amount));
      const spendSum = round2(
        spends.reduce((sum, leg) => sum + Math.abs(leg.amount), 0),
      );
      const net = original == null ? null : round2(original - spendSum);
      const logged = logbookSigned(row);
      if (
        original != null &&
        spends.length > 0 &&
        net != null &&
        cents(net) === cents(logged)
      ) {
        const when = day(identity?.date ?? row.date);
        drafts.push({
          id: `in:${identityId}`,
          date: when,
          createdAt: stamp(identity?.createdAt ?? row.createdAt),
          seq: 0,
          signed: original,
          origin: "in",
          category: null,
          budgetId: null,
          undoIdentityId: null,
        });
        spends.forEach((leg, index) => {
          const last = index === spends.length - 1;
          drafts.push({
            id: leg.id,
            date: day(leg.date || when),
            createdAt: stamp(leg.createdAt ?? identity?.createdAt),
            seq: 1 + index,
            signed: round2(-Math.abs(leg.amount)),
            origin: "spent",
            category: leg.category,
            budgetId: null,
            undoIdentityId: last ? identityId : null,
          });
        });
        continue;
      }
      if (cents(logged) === 0) continue;
      drafts.push({
        id: row.id,
        date: day(row.date),
        createdAt: stamp(row.createdAt),
        seq: 2,
        signed: logged,
        origin: "in",
        category: null,
        budgetId: null,
        undoIdentityId: null,
        ledgerEdit: ledgerEditFor(row, outlived(row)),
      });
      continue;
    }
    const signed = logbookSigned(row);
    if (cents(signed) === 0) continue;
    drafts.push({
      id: row.id,
      date: day(row.date),
      createdAt: stamp(row.createdAt),
      seq: row.transactionType === "opening_balance" ? 0 : 2,
      signed,
      origin: originForLogbook(row.transactionType, signed),
      category: null,
      budgetId: null,
      undoIdentityId: null,
      ledgerEdit: ledgerEditFor(row, false),
    });
  }

  for (const row of input.budget) {
    if (!row.accountId || !wallets.has(row.accountId)) continue;
    if (row.splitRole === "leg") continue;
    const opening = lastOpening.get(row.accountId) ?? "";
    if (opening && day(row.date) <= opening) continue;
    const signed = round2(
      row.flow === "income" ? Math.abs(row.amount) : -Math.abs(row.amount),
    );
    if (cents(signed) === 0) continue;
    const transfer = isBudgetAccountTransferCategory(row.category);
    drafts.push({
      id: row.id,
      date: day(row.date),
      createdAt: stamp(row.createdAt),
      seq: 3,
      signed,
      origin: signed < 0 ? "spent" : "in",
      category: transfer ? null : row.category,
      budgetId: row.flow === "expense" ? row.id : null,
      undoIdentityId: null,
    });
  }

  for (const row of input.budget) {
    if (!row.atm || row.splitRole === "leg") continue;
    if (consumed.has(row.id)) continue;
    if (row.accountId && wallets.has(row.accountId)) continue;
    const spends = legsOf(row.id).filter(
      (leg) => !isBudgetAccountTransferCategory(leg.category),
    );
    if (spends.length === 0) continue;
    const transferCents = legsOf(row.id).reduce((sum, leg) => {
      if (!isBudgetAccountTransferCategory(leg.category)) return sum;
      return sum + cents(Math.abs(leg.amount));
    }, 0);
    if (transferCents !== 0) continue;
    const original = round2(Math.abs(row.amount));
    const spendSum = round2(
      spends.reduce((sum, leg) => sum + Math.abs(leg.amount), 0),
    );
    if (cents(original - spendSum) !== 0) continue;
    const when = day(row.date);
    drafts.push({
      id: `in:${row.id}`,
      date: when,
      createdAt: stamp(row.createdAt),
      seq: 0,
      signed: original,
      origin: "in",
      category: null,
      budgetId: null,
      undoIdentityId: null,
    });
    spends.forEach((leg, index) => {
      drafts.push({
        id: leg.id,
        date: day(leg.date || when),
        createdAt: stamp(leg.createdAt ?? row.createdAt),
        seq: 1 + index,
        signed: round2(-Math.abs(leg.amount)),
        origin: "spent",
        category: leg.category,
        budgetId: null,
        undoIdentityId: index === spends.length - 1 ? row.id : null,
      });
    });
  }

  const listed = round2(drafts.reduce((sum, row) => sum + row.signed, 0));
  const gap = round2(input.balance - listed);
  if (cents(gap) !== 0) {
    drafts.push({
      id: "plug",
      date: "",
      createdAt: "",
      seq: 0,
      signed: gap,
      origin: "plug",
      category: null,
      budgetId: null,
      undoIdentityId: null,
    });
  }

  drafts.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.seq - b.seq ||
      a.id.localeCompare(b.id),
  );
  let running = 0;
  const entries: CashArrivalEntry[] = drafts.map((row) => {
    running = round2(running + row.signed);
    return {
      id: row.id,
      date: row.date,
      signed: row.signed,
      running,
      origin: row.origin,
      category: row.category,
      budgetId: row.budgetId,
      undoIdentityId: row.undoIdentityId,
      ledgerEdit: row.ledgerEdit ?? null,
    };
  });
  return entries.reverse();
}

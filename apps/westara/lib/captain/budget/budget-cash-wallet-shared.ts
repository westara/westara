/**
 * Bargeld P0: wallet links, open withdrawals and quick-split math.
 * Pure. The deposit itself stays in budget-cash-withdrawal.ts.
 */

import {
  type FxWalletCandidate,
  isFxCashWallet,
} from "@/lib/captain/budget/budget-cash-fx-networth-shared";
import {
  cashHouseholdTotal,
  cashMemberTotals,
} from "@/lib/captain/budget/budget-cash-members-shared";
import {
  CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX,
  type CashTinAccount,
  cashWithdrawalLogbookExternalRef,
  isBankBookAccountName,
  isCashWithdrawalSplitSource,
  isDesignatedPortemonnaie,
  isEligibleCashTinAccount,
  isOpenBankingCashAccount,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_CASH_SPENT_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";

/** Presets SET the amount (they never add up). */
export const CASH_SPLIT_PRESETS = [5, 10, 20, 50] as const;

/** Empty state looks back this far for ATM slips. */
export const CASH_SETUP_LOOKBACK_DAYS = 90;

/** Quick-split suggestions from the captain's own past splits. No AI. */
export const CASH_SPLIT_SUGGESTION_LIMIT = 3;

export type CashWalletLink = {
  id?: string;
  userId?: string;
  bankAccountId: string;
  walletAccountId: string;
  /** YYYY-MM-DD. Bookings before it never deposit. */
  applyFrom: string;
};

export type CashWalletDestination =
  | { kind: "legacy"; destinationAccountId: string }
  | { kind: "linked"; destinationAccountId: string }
  | {
      kind: "blocked";
      reason: "before_apply_from" | "unlinked_bank_account";
    };

/** Europe/Berlin calendar day, `YYYY-MM-DD`. The cash repair cut-off uses this. */
export function berlinCashToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Where an ATM deposit goes. A linked bank account always feeds its wallet,
 * forward-only (B1). A Bargeld-managed wallet never takes slips from a bank
 * account that is not linked to it (B3). Old hand-made rules stay as they were.
 *
 * When `tinAccountId` and `tinApplyFrom` are both set, that day and later land
 * on the flagged tin. A link that points at a bank book does not count from
 * then on. Earlier dates keep the link or the rule, so history is not rewritten.
 */
export function resolveCashWalletDestination(input: {
  ruleDestinationId: string;
  bankAccountId: string | null | undefined;
  bookingDate: string;
  links: readonly CashWalletLink[];
  tinAccountId?: string | null;
  /** YYYY-MM-DD. Dates before this keep the older link or rule. */
  tinApplyFrom?: string | null;
}): CashWalletDestination {
  const bank = input.bankAccountId?.trim() ?? "";
  const date = input.bookingDate.slice(0, 10);
  const tinId = input.tinAccountId?.trim() ?? "";
  const tinFrom = input.tinApplyFrom?.slice(0, 10) ?? "";
  if (tinId && tinFrom && date >= tinFrom) {
    return { kind: "linked", destinationAccountId: tinId };
  }
  const link = bank
    ? input.links.find((row) => row.bankAccountId === bank)
    : undefined;
  if (link) {
    if (date < link.applyFrom.slice(0, 10)) {
      return { kind: "blocked", reason: "before_apply_from" };
    }
    return { kind: "linked", destinationAccountId: link.walletAccountId };
  }
  if (
    input.links.some((row) => row.walletAccountId === input.ruleDestinationId)
  ) {
    return { kind: "blocked", reason: "unlinked_bank_account" };
  }
  return { kind: "legacy", destinationAccountId: input.ruleDestinationId };
}

export type CashOwnerAccount = {
  id: string;
  userId: string;
  householdId: string | null;
  ownerLabel: string | null;
};

/** One wallet per household member. The member is the user, not the owner label. */
export function cashOwnerKey(account: CashOwnerAccount): string {
  return `${account.userId}|${account.householdId ?? ""}`;
}

export type CashWalletLinkPlan =
  | { kind: "link"; walletAccountId: string }
  | { kind: "create"; ownerLabel: string | null };

/**
 * Reuse this member's wallet. A second owner label on the same login does not
 * get another Portemonnaie. Another user's wallet is never reused.
 */
export function planCashWalletLink(input: {
  bank: CashOwnerAccount;
  wallets: readonly CashOwnerAccount[];
}): CashWalletLinkPlan {
  const key = cashOwnerKey(input.bank);
  const same = input.wallets.find(
    (wallet) => wallet.id !== input.bank.id && cashOwnerKey(wallet) === key,
  );
  if (same) return { kind: "link", walletAccountId: same.id };
  return { kind: "create", ownerLabel: input.bank.ownerLabel?.trim() || null };
}

export type CashScope = {
  householdId: string | null;
  userIds: readonly string[];
};

/** Household plus member scope. Another household's rows never show. */
export function isInCashScope(
  row: { userId: string; householdId?: string | null },
  scope: CashScope,
): boolean {
  if (!scope.userIds.includes(row.userId)) return false;
  const household = row.householdId ?? null;
  return household == null || household === scope.householdId;
}

export type CashBookingRow = {
  id: string;
  userId: string;
  accountId: string | null;
  date: string;
  amount: number;
  payee: string | null;
  bankPayee: string | null;
  flow: string;
  splitRole: string | null;
  category: string;
  /** Leg rows: the split identity they belong to (S4 auto-booked rest). */
  splitParentId?: string | null;
  notes?: string | null;
};

export type CashDepositRow = {
  externalRef: string | null;
  accountId: string;
  amount: number;
};

export type CashWalletAccount = CashOwnerAccount & {
  name: string;
  balance: number;
  /** ISO date the account was created (unlinked ATM fallback cut-off). */
  createdAt?: string | null;
  /** S4-a (D1, flag on): auto-created wallet whose explainer is still due. */
  firstExplainer?: true;
  isPortemonnaie?: boolean;
  hasBankLink?: boolean;
  connectionStatus?: string | null;
  nativeCurrency?: string | null;
  accountType?: string | null;
};

/**
 * Reuse only an existing Portemonnaie. An ordinary Bargeld book, a Giro, and
 * an open-banking account are not picked up just because they share the login.
 */
export function portemonnaieReuseAccounts<
  T extends CashOwnerAccount & {
    name?: string | null;
    isActive?: boolean;
    isPortemonnaie?: boolean;
    hasBankLink?: boolean;
    connectionStatus?: string | null;
    nativeCurrency?: string | null;
  },
>(accounts: readonly T[], linkedWalletIds: ReadonlySet<string>): T[] {
  return accounts.filter((account) => {
    const currency = account.nativeCurrency?.trim().toUpperCase();
    // A CHF Portemonnaie is not the EUR tin an ATM slip can land in.
    if (currency && currency !== "EUR") return false;
    return (
      account.isActive !== false &&
      !isOpenBankingCashAccount(account) &&
      !isBankBookAccountName(account.name) &&
      (account.isPortemonnaie === true || linkedWalletIds.has(account.id))
    );
  });
}

/** Any manual cash account the card may list, linked or not. */
export type CashCandidateAccount = CashWalletAccount &
  Omit<CashTinAccount, "id">;

/** A wallet link still counts, unless the book is open banking or a bank title. */
function isShownLinkedWallet(wallet: CashWalletAccount): boolean {
  if (isOpenBankingCashAccount(wallet)) return false;
  if (isBankBookAccountName(wallet.name)) return false;
  if (wallet.accountType && wallet.accountType !== "bank_cash") return false;
  const currency = wallet.nativeCurrency?.trim().toUpperCase();
  if (currency && currency !== "EUR") return false;
  return true;
}

/**
 * Cards: a flagged Portemonnaie, or the wallet side of a link the captain
 * already created. An ordinary Bargeld/Giro book is not a card until they
 * promote it. Open banking is never a card.
 */
export function selectCashWallets(input: {
  scope: CashScope;
  linkedWalletIds: ReadonlySet<string>;
  wallets: readonly CashWalletAccount[];
  candidates: readonly CashCandidateAccount[];
  hostAccountIds: readonly string[];
}): CashWalletAccount[] {
  const out = new Map<string, CashWalletAccount>();
  for (const wallet of input.wallets) {
    if (!input.linkedWalletIds.has(wallet.id)) continue;
    if (!isInCashScope(wallet, input.scope)) continue;
    if (!isShownLinkedWallet(wallet)) continue;
    out.set(wallet.id, wallet);
  }
  for (const account of input.candidates) {
    if (out.has(account.id)) continue;
    if (!isInCashScope(account, input.scope)) continue;
    if (input.hostAccountIds.includes(account.id)) continue;
    if (!isDesignatedPortemonnaie(account)) continue;
    out.set(account.id, account);
  }
  return [...out.values()];
}

/**
 * Manual non-EUR Portemonnaie, including a cash_wallet_links target that
 * selectCashWallets drops. Dimmed only: never added to overview.total.
 * A non-wallet CHF book (not flagged, not a link target) is not in this list.
 */
export function selectFxCashWallets(
  rows: readonly (FxWalletCandidate & {
    name: string;
    balance: number;
    isActive?: boolean | null;
  })[],
): { id: string; name: string; currency: string; balance: number }[] {
  const out: { id: string; name: string; currency: string; balance: number }[] =
    [];
  for (const row of rows) {
    if (row.isActive === false) continue;
    if (!isFxCashWallet(row)) continue;
    out.push({
      id: row.id,
      name: row.name,
      currency: row.nativeCurrency?.trim().toUpperCase() ?? "",
      balance: round2(row.balance),
    });
  }
  return out;
}

export type CashOpenWithdrawal = {
  budgetTransactionId: string;
  date: string;
  payee: string;
  amount: number;
  bankAccountId: string;
  walletAccountId: string;
  /** Already partly split (identity): never auto-booked (S2-d). */
  partlySplit?: true;
  /**
   * S4 done-when 2: an auto-booked withdrawal that was split by hand. `amount`
   * is the rest still in Bargeld ausgegeben; `existingParts` are the hand
   * lines, resent on the next split (mode replace, remainder cash_spent).
   */
  autoRest?: true;
  existingParts?: { amount: number; category: string; notes: string | null }[];
};

export type CashSetupOffer = {
  bankAccountId: string;
  ownerLabel: string | null;
  count: number;
};

export type CashOverview = {
  wallets: {
    id: string;
    /** Household member who owns the wallet (one Portemonnaie per member). */
    userId: string;
    name: string;
    ownerLabel: string | null;
    balance: number;
    /** ISO timestamp the wallet account was created. */
    createdAt?: string | null;
    /** S4-a (D1, flag on): origin = auto and explainer not dismissed. */
    firstExplainer?: true;
    /** The one EUR tin. A linked Bargeld book without this flag is not the face. */
    isPortemonnaie?: true;
  }[];
  total: number;
  open: CashOpenWithdrawal[];
  openTotal: number;
  setup: CashSetupOffer[];
  /** Any in-scope ATM slip in the last CASH_SETUP_LOOKBACK_DAYS. */
  recentAtm: boolean;
  /**
   * Manual EUR Bargeld the captain can turn into the Portemonnaie.
   * Giro, savings, cards, and open-banking books are not in this list.
   * A manual book the captain already spends from stays listed when one
   * of its rows matches an ATM needle.
   */
  promotable: {
    id: string;
    userId: string;
    name: string;
    ownerLabel: string | null;
  }[];
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Wallet an ATM slip without a deposit lands in: the bank's link, else the
 * owner's single wallet. Two or more unlinked wallets: none (ambiguous).
 * Slips before a link's applyFrom never open (forward-only).
 */
export function cashWalletForAtmSlip(input: {
  bankId: string;
  userId: string | null | undefined;
  date: string;
  links: readonly CashWalletLink[];
  wallets: readonly {
    id: string;
    userId?: string | null;
    createdAt?: string | null;
  }[];
}): string | null {
  const link = input.links.find((row) => row.bankAccountId === input.bankId);
  if (link) {
    // Forward-only (B1): slips before the link's applyFrom stay out.
    if (input.date.slice(0, 10) < link.applyFrom.slice(0, 10)) return null;
    return input.wallets.some((wallet) => wallet.id === link.walletAccountId)
      ? link.walletAccountId
      : null;
  }
  // Unknown owner on either side never matches (no partner fallback).
  if (!input.userId) return null;
  const date = input.date.slice(0, 10);
  const own = input.wallets.filter(
    (wallet) => Boolean(wallet.userId) && wallet.userId === input.userId,
  );
  if (own.length !== 1) return null;
  const sole = own[0];
  // Unlinked Giro: only slips on/after the wallet was created (S3).
  if (sole?.createdAt && date < sole.createdAt.slice(0, 10)) return null;
  return sole?.id ?? null;
}

export function isCashAtmBooking(row: CashBookingRow): boolean {
  return (
    row.flow === "expense" &&
    // Sign-agnostic: importers may store expenses positive or negative.
    Math.abs(row.amount) > 0 &&
    isCashWithdrawalSplitSource(row.payee, row.bankPayee)
  );
}

/**
 * Accounts the Abhebungen list must not offer.
 * The Giro a link points at stays out. A book whose expenses are only ATM
 * slips stays out, because that book is the source. A manual EUR Bargeld
 * book the captain already spends from stays in, even when one of its rows
 * matches an ATM needle.
 */
function promotableHostAccountIds(
  links: readonly { bankAccountId: string }[],
  bookings: readonly CashBookingRow[],
  cashAccounts: readonly CashCandidateAccount[],
): string[] {
  const eligibleManual = new Set(
    cashAccounts
      .filter((account) => isEligibleCashTinAccount(account))
      .map((account) => account.id),
  );
  const spentFrom = new Set(
    bookings
      .filter(
        (
          row,
        ): row is CashBookingRow & {
          accountId: string;
        } =>
          row.accountId != null &&
          row.flow === "expense" &&
          eligibleManual.has(row.accountId) &&
          !isCashAtmBooking(row),
      )
      .map((row) => row.accountId),
  );
  const slipSources = bookings
    .filter(
      (row): row is CashBookingRow & { accountId: string } =>
        row.accountId != null && isCashAtmBooking(row),
    )
    .map((row) => row.accountId)
    .filter((id) => !spentFrom.has(id));
  return [
    ...new Set([...links.map((link) => link.bankAccountId), ...slipSources]),
  ];
}

/**
 * Card model. Open = an ATM slip whose deposit sits in a linked wallet and
 * that was never split. Old slips without a deposit are not cash (B1).
 */
export function buildCashOverview(input: {
  scope: CashScope;
  today: string;
  bookings: readonly CashBookingRow[];
  deposits: readonly CashDepositRow[];
  wallets: readonly CashWalletAccount[];
  bankAccounts: readonly CashOwnerAccount[];
  links: readonly CashWalletLink[];
  /** Manual cash accounts without a link row; shown when eligible. */
  cashAccounts?: readonly CashCandidateAccount[];
  /** D6 cut-off on Offen; only with PORTEMONNAIE_COMING_ENABLED (S2-2). */
  forwardOnlyCutOff?: boolean;
  /** S4: show the cash_spent rest of a hand-split auto-booked row as Offen (flag on). */
  autoRestOpen?: boolean;
  /**
   * Alle only: Offen keeps slips booked by this user. Omit when the scope is
   * already one member (me or ?person=).
   */
  openActorUserId?: string;
}): CashOverview {
  const { scope } = input;
  const links = input.links.filter(
    (link) => !link.userId || scope.userIds.includes(link.userId),
  );
  const walletIds = new Set(links.map((link) => link.walletAccountId));
  const hostAccountIds = [
    ...new Set([
      ...links.map((link) => link.bankAccountId),
      ...input.bookings
        .filter((row) => row.accountId && isCashAtmBooking(row))
        .map((row) => row.accountId as string),
    ]),
  ];
  const wallets = selectCashWallets({
    scope,
    linkedWalletIds: walletIds,
    wallets: input.wallets,
    candidates: input.cashAccounts ?? [],
    hostAccountIds,
  });
  const scopedWalletIds = new Set(wallets.map((wallet) => wallet.id));
  const walletsInScope = wallets.filter((wallet) =>
    isInCashScope(wallet, scope),
  );
  const banks = new Map(
    input.bankAccounts
      .filter((account) => isInCashScope(account, scope))
      .map((account) => [account.id, account]),
  );
  const linkedBanks = new Set(links.map((link) => link.bankAccountId));
  const depositByRef = new Map<string, CashDepositRow>();
  for (const deposit of input.deposits) {
    if (!deposit.externalRef?.startsWith(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX)) {
      continue;
    }
    if (!scopedWalletIds.has(deposit.accountId)) continue;
    depositByRef.set(deposit.externalRef, deposit);
  }

  const since = addDays(input.today, -CASH_SETUP_LOOKBACK_DAYS);
  const walletForSlip = (row: CashBookingRow, bankId: string): string | null =>
    cashWalletForAtmSlip({
      bankId,
      userId: row.userId,
      date: row.date,
      links,
      wallets: walletsInScope,
    });
  const open: CashOpenWithdrawal[] = [];
  const legsByParent = new Map<string, CashBookingRow[]>();
  if (input.autoRestOpen) {
    for (const leg of input.bookings) {
      if (leg.splitRole !== "leg" || !leg.splitParentId) continue;
      const list = legsByParent.get(leg.splitParentId) ?? [];
      list.push(leg);
      legsByParent.set(leg.splitParentId, list);
    }
  }
  const setupByBank = new Map<string, CashSetupOffer>();
  let recentAtm = false;
  for (const row of input.bookings) {
    if (!isInCashScope({ userId: row.userId }, scope)) continue;
    const bank = row.accountId ? banks.get(row.accountId) : undefined;
    if (!bank || !isCashAtmBooking(row)) continue;
    if (row.splitRole === "leg") continue;
    if (row.date.slice(0, 10) >= since) recentAtm = true;
    // D6 forward-only: the bank's link rule cut-off (applyFrom = created_at,
    // Europe/Berlin). Earlier slips are never offered or changed.
    const cutOff = input.forwardOnlyCutOff
      ? cashLinkCutOff(links, bank.id)
      : null;
    if (cutOff && row.date.slice(0, 10) < cutOff) continue;
    const deposit = depositByRef.get(cashWithdrawalLogbookExternalRef(row.id));
    const autoRest =
      input.autoRestOpen && row.splitRole === "identity"
        ? cashAutoRestOf(legsByParent.get(row.id) ?? [])
        : null;
    if (autoRest) {
      open.push({
        budgetTransactionId: row.id,
        date: row.date.slice(0, 10),
        payee: row.payee?.trim() || row.bankPayee?.trim() || "",
        amount: autoRest.rest,
        bankAccountId: bank.id,
        walletAccountId:
          deposit?.accountId ?? walletForSlip(row, bank.id) ?? "",
        autoRest: true,
        existingParts: autoRest.parts,
      });
      continue;
    }
    // Split identity whose rest still sits in the wallet (auto-category OFF):
    // the unsplit remainder stays Offen at the deposit amount.
    if (deposit && row.splitRole === "identity" && deposit.amount > 0) {
      open.push({
        budgetTransactionId: row.id,
        date: row.date.slice(0, 10),
        payee: row.payee?.trim() || row.bankPayee?.trim() || "",
        amount: round2(deposit.amount),
        bankAccountId: bank.id,
        walletAccountId: deposit.accountId,
        partlySplit: true,
      });
      continue;
    }
    if (deposit && row.splitRole == null) {
      open.push({
        budgetTransactionId: row.id,
        date: row.date.slice(0, 10),
        payee: row.payee?.trim() || row.bankPayee?.trim() || "",
        amount: round2(deposit.amount),
        bankAccountId: bank.id,
        walletAccountId: deposit.accountId,
      });
      continue;
    }
    // No deposit yet: a recent unsplit slip on a Giro whose owner keeps an
    // eligible wallet is still open. Aufteilen books the deposit then.
    const fallbackWallet =
      !deposit && row.splitRole == null && row.date.slice(0, 10) >= since
        ? walletForSlip(row, bank.id)
        : null;
    if (fallbackWallet && fallbackWallet !== bank.id) {
      open.push({
        budgetTransactionId: row.id,
        date: row.date.slice(0, 10),
        payee: row.payee?.trim() || row.bankPayee?.trim() || "",
        amount: round2(Math.abs(row.amount)),
        bankAccountId: bank.id,
        walletAccountId: fallbackWallet,
      });
      // Unlinked bank: keep the link offer too (the open split wins on screen).
      if (linkedBanks.has(bank.id)) continue;
    }
    if (linkedBanks.has(bank.id) || row.date.slice(0, 10) < since) continue;
    const offer = setupByBank.get(bank.id) ?? {
      bankAccountId: bank.id,
      ownerLabel: bank.ownerLabel?.trim() || null,
      count: 0,
    };
    offer.count += 1;
    setupByBank.set(bank.id, offer);
  }
  open.sort((a, b) => b.date.localeCompare(a.date));
  let visibleOpen = open;
  if (input.openActorUserId) {
    const ownerById = new Map(
      input.bookings.map((row) => [row.id, row.userId]),
    );
    const actorId = input.openActorUserId;
    visibleOpen = open.filter(
      (row) => ownerById.get(row.budgetTransactionId) === actorId,
    );
  }
  const walletRows = wallets.map((wallet) => ({
    id: wallet.id,
    userId: wallet.userId,
    name: wallet.name,
    ownerLabel: wallet.ownerLabel,
    balance: round2(wallet.balance),
    ...(wallet.createdAt ? { createdAt: wallet.createdAt } : {}),
    ...(wallet.firstExplainer ? { firstExplainer: true as const } : {}),
    ...(wallet.isPortemonnaie ? { isPortemonnaie: true as const } : {}),
  }));
  const shown = new Set(wallets.map((wallet) => wallet.id));
  const choiceHostIds = promotableHostAccountIds(
    links,
    input.bookings,
    input.cashAccounts ?? [],
  );
  const promotable = (input.cashAccounts ?? [])
    .filter(
      (account) =>
        isInCashScope(account, scope) &&
        !shown.has(account.id) &&
        isEligibleCashTinAccount(account, choiceHostIds),
    )
    .map((account) => ({
      id: account.id,
      userId: account.userId,
      name: account.name,
      ownerLabel: account.ownerLabel,
    }));
  return {
    wallets: walletRows,
    total: cashHouseholdTotal(cashMemberTotals(walletRows)),
    open: visibleOpen,
    openTotal: round2(visibleOpen.reduce((sum, row) => sum + row.amount, 0)),
    // Unlinked banks with ATM slips stay offered even when a manual wallet
    // exists: linking reuses that member's Portemonnaie.
    setup: [...setupByBank.values()],
    recentAtm,
    promotable,
  };
}

/**
 * S4 done-when 2: legs of an auto-booked withdrawal that was split by hand.
 * Rest = the cash_spent legs; parts = the hand lines (empty for a pure
 * auto-book, which the card shows with openHint). Null without a cash_spent
 * rest (never auto-booked, or fully split by hand).
 */
export function cashAutoRestOf(legs: readonly CashBookingRow[]): {
  rest: number;
  parts: { amount: number; category: string; notes: string | null }[];
} | null {
  const rest = round2(
    legs
      .filter((leg) => leg.category === BUDGET_CASH_SPENT_CATEGORY)
      .reduce((sum, leg) => sum + Math.abs(leg.amount), 0),
  );
  const parts = legs
    .filter(
      (leg) =>
        leg.category !== BUDGET_CASH_SPENT_CATEGORY &&
        !isBudgetAccountTransferCategory(leg.category),
    )
    .map((leg) => ({
      amount: round2(Math.abs(leg.amount)),
      category: leg.category,
      notes: leg.notes ?? null,
    }));
  if (rest <= 0) return null;
  return { rest, parts };
}

/** D6: the link rule cut-off (YYYY-MM-DD) for a bank account, if linked. */
export function cashLinkCutOff(
  links: readonly CashWalletLink[],
  bankAccountId: string,
): string | null {
  const dates = links
    .filter((link) => link.bankAccountId === bankAccountId)
    .map((link) => link.applyFrom.slice(0, 10))
    .sort();
  return dates[0] ?? null;
}

/**
 * S2-d / D8: auto-category books only open withdrawals that were never
 * split. A partly split one keeps its rest Offen for the user.
 */
export function cashAutoBookCandidates(
  open: readonly CashOpenWithdrawal[],
): CashOpenWithdrawal[] {
  // autoRest rows are already booked (S4): never auto-book them again.
  return open.filter((row) => !row.partlySplit && !row.autoRest);
}

/**
 * D10 / S2-d0: booking starts only after the user turns auto-category on.
 * The flag alone never books (default OFF, no rebooking at the flip).
 */
export function cashShouldAutoBook(input: {
  autoCategory: boolean;
  open: readonly CashOpenWithdrawal[];
}): boolean {
  return input.autoCategory && cashAutoBookCandidates(input.open).length > 0;
}

/**
 * Category the unsplit rest is saved as. Auto-rest sends cash_spent. Auto-category
 * on rewrites an Account transfer rest to cash_spent on the server. Otherwise
 * the caller's remainder (Account transfer) stays in the wallet.
 */
export function cashSplitSavedRemainderCategory(input: {
  autoRest?: boolean;
  autoCategory: boolean;
  remainderCategory: string;
}): string {
  if (input.autoRest || input.autoCategory) return BUDGET_CASH_SPENT_CATEGORY;
  return input.remainderCategory;
}

/** What is still open after the entered parts. Never below zero. */
export function cashSplitOpenAfter(
  withdrawal: number,
  parts: readonly number[],
): number {
  const used = parts.reduce(
    (sum, value) => sum + (Number.isFinite(value) ? value : 0),
    0,
  );
  return Math.max(0, round2(withdrawal - used));
}

export function cashSplitValidation(
  amount: number | null,
  open: number,
): "empty" | "overOpen" | null {
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return "empty";
  if (round2(amount) > round2(open)) return "overOpen";
  return null;
}

/** Top categories from past ATM split legs: frequency, then most recent. */
export function topCashSplitCategories(
  legs: readonly { category: string; date: string }[],
  limit = CASH_SPLIT_SUGGESTION_LIMIT,
): string[] {
  const stats = new Map<string, { count: number; last: string }>();
  for (const leg of legs) {
    const category = leg.category.trim();
    if (!category || isBudgetAccountTransferCategory(category)) continue;
    const prev = stats.get(category) ?? { count: 0, last: "" };
    prev.count += 1;
    if (leg.date > prev.last) prev.last = leg.date;
    stats.set(category, prev);
  }
  return [...stats.entries()]
    .sort(
      (a, b) =>
        b[1].count - a[1].count ||
        b[1].last.localeCompare(a[1].last) ||
        a[0].localeCompare(b[0]),
    )
    .slice(0, limit)
    .map(([category]) => category);
}

/**
 * Money effect of one withdrawal and its split legs (B2).
 * Spend legs hit the budget once; the rest stays in the wallet; the bank side
 * plus the wallet side never double-count.
 */
export function cashSplitOutcome(
  withdrawal: number,
  legs: readonly { amount: number; category: string }[],
): {
  budgetSpend: number;
  walletBalance: number;
  bankDelta: number;
  netWorthDelta: number;
} {
  const spent = legs
    .filter((leg) => !isBudgetAccountTransferCategory(leg.category))
    .reduce((sum, leg) => sum + leg.amount, 0);
  const walletBalance = cashSplitOpenAfter(withdrawal, [spent]);
  const bankDelta = -withdrawal;
  return {
    budgetSpend: round2(-spent),
    walletBalance,
    bankDelta: round2(bankDelta),
    netWorthDelta: round2(bankDelta + walletBalance),
  };
}

/**
 * Deposits an undo removes: ATM deposits on the wallet whose slip sits on the
 * link's bank account and is dated on or after `applyFrom`. Older deposits
 * (a wallet that already existed) and other wallets stay.
 */
export function cashUndoDepositRefs(input: {
  link: CashWalletLink;
  deposits: readonly CashDepositRow[];
  bookingById: ReadonlyMap<string, { accountId: string | null; date: string }>;
}): string[] {
  const from = input.link.applyFrom.slice(0, 10);
  const refs: string[] = [];
  for (const deposit of input.deposits) {
    if (deposit.accountId !== input.link.walletAccountId) continue;
    const ref = deposit.externalRef ?? "";
    if (!ref.startsWith(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX)) continue;
    const booking = input.bookingById.get(
      ref.slice(CASH_WITHDRAWAL_LOGBOOK_REF_PREFIX.length),
    );
    if (!booking || booking.accountId !== input.link.bankAccountId) continue;
    if (booking.date.slice(0, 10) < from) continue;
    refs.push(ref);
  }
  return refs;
}

export type CashWalletUndoPlan = {
  deleteWalletAccountId: string | null;
  deleteRuleIds: string[];
};

/**
 * Undo from server state only. The wallet goes only when this link created
 * it; only rules this link created and that still point at its wallet go.
 */
export function planCashWalletUndo(input: {
  link: CashWalletLink & {
    walletCreated: boolean;
    createdRuleIds: readonly string[];
  };
  rules: readonly { id: string; destinationAccountId: string | null }[];
}): CashWalletUndoPlan {
  const stored = new Set(input.link.createdRuleIds);
  return {
    deleteWalletAccountId: input.link.walletCreated
      ? input.link.walletAccountId
      : null,
    deleteRuleIds: input.rules
      .filter(
        (rule) =>
          stored.has(rule.id) &&
          rule.destinationAccountId === input.link.walletAccountId,
      )
      .map((rule) => rule.id),
  };
}

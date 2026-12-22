import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  type AccountMergeAccount,
  type AccountMergeBooking,
  type AccountMergeLinks,
  type AccountMergeResolution,
  accountMergeActorsOwnBoth,
  accountMergePublicSnapshot,
} from "@/lib/captain/accounts/account-merge-shared";
import {
  type BankAisConnectionStatus,
  bankAisDuplicateLinksByAccount,
  listAisDuplicateAccountSiblings,
  parseBankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
  isBudgetRuleSource,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  revealBudgetTransactionRows,
  revealRowsBookIban,
} from "@/lib/captain/crypto/household-envelope";
import type { CaptainDb } from "@/lib/db";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  btcWatchConnections,
  budgetReceiptMatches,
  budgetRules,
  budgetTransactions,
  closedPositionsLegacy,
  dividendsLegacy,
  etoroConnectCashAccounts,
  etoroConnectConnections,
  holdings,
  householdContracts,
  ibkrConnectCashAccounts,
  ibkrConnectConnections,
  transactions,
  wealthapiConnectCashAccounts,
  wealthapiConnectConnections,
} from "@/lib/db/domain-schema";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type StoredBooking = {
  id: string;
  userId: string;
  accountId: string | null;
  statementId: string | null;
  contractId: string | null;
  date: string;
  payee: string;
  bankPayee: string | null;
  amount: string;
  flow: string;
  category: string;
  notes: string | null;
  importHash: string | null;
  importNote: string | null;
  cleared: boolean;
  transferPairId: string | null;
  splitParentId: string | null;
  splitRole: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CarriedField = {
  id: string;
  category: string;
  notes: string | null;
  contractId: string | null;
  accountId: string | null;
  receipts: { id: string; identityId: string }[];
  legs: {
    id: string;
    splitParentId: string | null;
    accountId: string | null;
  }[];
};

export type ConnectionPrevious = {
  id: string;
  accountId: string | null;
  status: string;
};

export type RepointedRefs = {
  statements: string[];
  rules: string[];
  contracts: string[];
  contractLoans: string[];
  linkedLoans: string[];
  connections: ConnectionPrevious[];
  transactions: string[];
  transactionsDeleted: Record<string, unknown>[];
  closedPositions: string[];
  dividends: string[];
  holdings: string[];
  holdingsDeleted: Record<string, unknown>[];
  transferPairs: { id: string; transferPairId: string | null }[];
  survivingConnectionId: string | null;
  openingBefore: {
    quantity: string;
    price: string | null;
    amountEur: string;
    fxRate: string | null;
    transactionDate: string;
    notes: string | null;
    name: string | null;
  } | null;
  openingCreatedIds: string[];
};

export type DroppedStored = {
  booking: StoredBooking;
  tombstoneId: string | null;
};

export type ApplyAccountMergeInput = {
  actorUserId: string;
  keepAccountId: string;
  dropAccountId: string;
  resolutions?: Readonly<Record<string, AccountMergeResolution>>;
  personFilter?: HouseholdPersonFilter;
};

export type ApplyAccountMergeResult = {
  batchId: string;
  keepAccountId: string;
  dropAccountId: string;
  restoreUntil: string;
  pairCount: number;
  moveCount: number;
  droppedCount: number;
};

function iso(value: Date | string | null | undefined): string {
  if (value == null) return new Date(0).toISOString();
  return value instanceof Date ? value.toISOString() : String(value);
}

function signedCents(amount: string, flow: string): number {
  const cents = Math.round(Math.abs(Number(amount)) * 100);
  if (!Number.isFinite(cents)) return 0;
  return flow === "income" ? cents : -cents;
}

function hashProvider(importHash: string | null): string | null {
  if (!importHash?.startsWith("bankais:")) return null;
  return importHash.split(":")[1]?.toLowerCase() ?? null;
}

function toRule(row: {
  id: string;
  payeeContains: string;
  amountMin: string | null;
  amountMax: string | null;
  displayPayee: string | null;
  destinationAccountId: string | null;
  linkedContractId: string | null;
  category: string;
  flow: string;
  priority: number;
  source: string | null;
  lastAppliedAt: Date | null;
  createdAt: Date;
}): BudgetRuleRow {
  const flow = row.flow === "income" ? "income" : "expense";
  return {
    id: row.id,
    payeeContains: row.payeeContains,
    amountMin: row.amountMin == null ? null : Number(row.amountMin),
    amountMax: row.amountMax == null ? null : Number(row.amountMax),
    displayPayee: row.displayPayee,
    destinationAccountId: row.destinationAccountId,
    linkedContractId: row.linkedContractId,
    category: row.category,
    flow,
    priority: row.priority,
    source: isBudgetRuleSource(row.source) ? row.source : null,
    lastAppliedAt: row.lastAppliedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function storeBooking(row: {
  id: string;
  userId: string;
  accountId: string | null;
  statementId: string | null;
  contractId: string | null;
  date: string;
  payee: string;
  bankPayee: string | null;
  amount: string;
  flow: string;
  category: string;
  notes: string | null;
  importHash: string | null;
  importNote: string | null;
  cleared: boolean;
  transferPairId: string | null;
  splitParentId: string | null;
  splitRole: string | null;
  createdAt: Date;
  updatedAt: Date;
}): StoredBooking {
  return {
    ...row,
    amount: String(row.amount),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

/**
 * Broker and wallet links that point at an account. The merge does not
 * repoint them, and they cascade when the account is deleted.
 */
const NON_AIS_SOURCE_TABLES = [
  ibkrConnectConnections,
  ibkrConnectCashAccounts,
  etoroConnectConnections,
  etoroConnectCashAccounts,
  wealthapiConnectConnections,
  wealthapiConnectCashAccounts,
  btcWatchConnections,
] as const;

/** Accounts among `accountIds` that a broker or wallet sync writes to. */
export async function accountIdsWithNonAisSources(
  db: CaptainDb,
  userId: string,
  accountIds: readonly string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  if (accountIds.length === 0) return out;
  for (const table of NON_AIS_SOURCE_TABLES) {
    const rows = await db
      .select({ accountId: table.accountId })
      .from(table)
      .where(
        and(
          eq(table.userId, userId),
          inArray(table.accountId, [...accountIds]),
        ),
      );
    for (const row of rows) if (row.accountId) out.add(row.accountId);
  }
  return out;
}

/**
 * True when anything still points at the account: bookings, legacy ledger
 * rows, holdings, statements, links, rules or contracts. Deleting it then
 * would cascade (or null out) data written after the merge.
 */
export async function accountHasDependents(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<boolean> {
  const checks = [
    { table: budgetTransactions, column: budgetTransactions.accountId },
    { table: transactions, column: transactions.accountId },
    { table: holdings, column: holdings.accountId },
    { table: closedPositionsLegacy, column: closedPositionsLegacy.accountId },
    { table: dividendsLegacy, column: dividendsLegacy.accountId },
    { table: accountStatements, column: accountStatements.accountId },
    { table: bankAisConnections, column: bankAisConnections.accountId },
    { table: budgetRules, column: budgetRules.destinationAccountId },
    { table: householdContracts, column: householdContracts.paymentAccountId },
    {
      table: householdContracts,
      column: householdContracts.linkedLoanAccountId,
    },
    { table: accounts, column: accounts.linkedLoanAccountId },
    ...NON_AIS_SOURCE_TABLES.map((table) => ({
      table,
      column: table.accountId,
    })),
  ];
  for (const { table, column } of checks) {
    const [hit] = await db
      .select({ one: column })
      .from(table)
      .where(and(eq(table.userId, userId), eq(column, accountId)))
      .limit(1);
    if (hit) return true;
  }
  return false;
}

export async function loadMergeContext(
  db: CaptainDb,
  actorUserId: string,
  keepAccountId: string,
  dropAccountId: string,
): Promise<{
  keep: AccountMergeAccount;
  drop: AccountMergeAccount;
  bookings: AccountMergeBooking[];
  stored: StoredBooking[];
  links: AccountMergeLinks;
  snapshot: Record<string, unknown>;
  rules: BudgetRuleRow[];
}> {
  const accountRows = await db
    .select({
      id: accounts.id,
      userId: accounts.userId,
      name: accounts.name,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      createdAt: accounts.createdAt,
      iban: accounts.iban,
      ibanLast4: accounts.ibanLast4,
      householdId: accounts.householdId,
      isActive: accounts.isActive,
      institutionName: accounts.institutionName,
      slug: accounts.slug,
    })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, actorUserId),
        inArray(accounts.id, [keepAccountId, dropAccountId]),
      ),
    );
  if (accountRows.length !== 2) {
    throw new DomainError("CAPTAIN_ACCOUNT_NOT_FOUND", { httpStatus: 404 });
  }
  const revealed = await revealRowsBookIban(accountRows);
  const rawKeep = revealed.find((row) => row.id === keepAccountId);
  const rawDrop = revealed.find((row) => row.id === dropAccountId);
  if (!rawKeep || !rawDrop) {
    throw new DomainError("CAPTAIN_ACCOUNT_NOT_FOUND", { httpStatus: 404 });
  }
  if (!accountMergeActorsOwnBoth(actorUserId, rawKeep.userId, rawDrop.userId)) {
    throw new DomainError("ACCOUNT_MERGE_OWNER", { httpStatus: 403 });
  }

  const connectionRows = await db
    .select({
      id: bankAisConnections.id,
      accountId: bankAisConnections.accountId,
      status: bankAisConnections.status,
      provider: bankAisConnections.provider,
      remoteKind: bankAisConnections.remoteKind,
      remoteDisplayName: bankAisConnections.remoteDisplayName,
      providerAccountId: bankAisConnections.providerAccountId,
      vendorConnectionId: bankAisConnections.vendorConnectionId,
      requisitionId: bankAisConnections.requisitionId,
    })
    .from(bankAisConnections)
    .where(eq(bankAisConnections.userId, actorUserId));

  /** Normalised product kind of the bank link (never the display name). */
  function kindFor(accountId: string): string | null {
    const mine = connectionRows.filter((row) => row.accountId === accountId);
    const live = mine.find((row) => row.status === "linked") ?? mine[0];
    if (!live) return null;
    return live.remoteKind?.trim() || null;
  }

  // Same pairing as the duplicate hint and the sync guard (c0a942bb9).
  const linksByAccount = bankAisDuplicateLinksByAccount(
    connectionRows.map((row) => ({
      ...row,
      status: row.status as BankAisConnectionStatus,
      remoteKind: parseBankAisRemoteKind(row.remoteKind),
    })),
  );
  const ownedRows = await revealRowsBookIban(
    await db
      .select({
        id: accounts.id,
        householdId: accounts.householdId,
        iban: accounts.iban,
        ibanLast4: accounts.ibanLast4,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(eq(accounts.userId, actorUserId)),
  );
  const siblingRows = ownedRows.map((row) => ({
    ...row,
    aisLinks: linksByAccount.get(row.id) ?? [],
  }));
  function twinsOf(accountId: string): string[] {
    return listAisDuplicateAccountSiblings({
      accountId,
      cash: siblingRows,
    }).map((row) => row.id);
  }

  const nonAis = await accountIdsWithNonAisSources(db, actorUserId, [
    keepAccountId,
    dropAccountId,
  ]);

  function asAccount(row: NonNullable<typeof rawKeep>): AccountMergeAccount {
    return {
      id: row.id,
      userId: row.userId,
      name: row.name,
      accountType: row.accountType,
      nativeCurrency: row.nativeCurrency,
      createdAt: iso(row.createdAt),
      iban: row.iban,
      ibanLast4: row.ibanLast4,
      productKind: kindFor(row.id),
      hasLiveLink: connectionRows.some(
        (link) => link.accountId === row.id && link.status === "linked",
      ),
      hasNonAisSource: nonAis.has(row.id),
      aisTwinIds: twinsOf(row.id),
    };
  }

  const bookingRows = await db
    .select({
      id: budgetTransactions.id,
      userId: budgetTransactions.userId,
      accountId: budgetTransactions.accountId,
      statementId: budgetTransactions.statementId,
      contractId: budgetTransactions.contractId,
      date: budgetTransactions.date,
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
      amount: budgetTransactions.amount,
      flow: budgetTransactions.flow,
      category: budgetTransactions.category,
      notes: budgetTransactions.notes,
      importHash: budgetTransactions.importHash,
      importNote: budgetTransactions.importNote,
      cleared: budgetTransactions.cleared,
      transferPairId: budgetTransactions.transferPairId,
      splitParentId: budgetTransactions.splitParentId,
      splitRole: budgetTransactions.splitRole,
      createdAt: budgetTransactions.createdAt,
      updatedAt: budgetTransactions.updatedAt,
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, actorUserId),
        inArray(budgetTransactions.accountId, [keepAccountId, dropAccountId]),
      ),
    );
  const stored = bookingRows.map(storeBooking);
  // Planner and preview see plaintext. `stored` stays sealed for undo.
  const revealedBookings = await revealBudgetTransactionRows(
    stored.map((row) => ({ ...row })),
  );
  const ids = stored.map((row) => row.id);
  const receiptRows =
    ids.length === 0
      ? []
      : await db
          .select({
            id: budgetReceiptMatches.id,
            identityId: budgetReceiptMatches.identityId,
          })
          .from(budgetReceiptMatches)
          .where(
            and(
              eq(budgetReceiptMatches.userId, actorUserId),
              inArray(budgetReceiptMatches.identityId, ids),
            ),
          );
  const receiptsByIdentity = new Map<string, string[]>();
  for (const receipt of receiptRows) {
    const list = receiptsByIdentity.get(receipt.identityId) ?? [];
    list.push(receipt.id);
    receiptsByIdentity.set(receipt.identityId, list);
  }
  const ruleRows = await db
    .select({
      id: budgetRules.id,
      payeeContains: budgetRules.payeeContains,
      amountMin: budgetRules.amountMin,
      amountMax: budgetRules.amountMax,
      displayPayee: budgetRules.displayPayee,
      destinationAccountId: budgetRules.destinationAccountId,
      linkedContractId: budgetRules.linkedContractId,
      category: budgetRules.category,
      flow: budgetRules.flow,
      priority: budgetRules.priority,
      source: budgetRules.source,
      lastAppliedAt: budgetRules.lastAppliedAt,
      createdAt: budgetRules.createdAt,
    })
    .from(budgetRules)
    .where(
      and(
        eq(budgetRules.userId, actorUserId),
        eq(budgetRules.superseded, false),
      ),
    );
  const rules = ruleRows.map(toRule);
  const liveProviders = new Set(
    connectionRows
      .filter((row) => row.status === "linked" && row.accountId)
      .map((row) => `${row.accountId}:${row.provider.toLowerCase()}`),
  );

  const bookings: AccountMergeBooking[] = revealedBookings.map((row) => {
    const flow = row.flow === "income" ? "income" : "expense";
    const amount = Math.abs(Number(row.amount));
    const match = findMatchingBudgetRule(rules, {
      payee: row.payee,
      bankPayee: row.bankPayee,
      amount: Number.isFinite(amount) ? amount : 0,
      flow,
    });
    const provider = hashProvider(row.importHash);
    return {
      id: row.id,
      accountId: row.accountId ?? "",
      date: row.date,
      amountCents: signedCents(row.amount, row.flow),
      payee: row.payee,
      bankPayee: row.bankPayee,
      category: row.category,
      categoryUserSet: Boolean(match && match.category !== row.category),
      ruleCategory: match?.category ?? null,
      notes: row.notes,
      contractId: row.contractId,
      importHash: row.importHash,
      splitRole:
        row.splitRole === "identity" || row.splitRole === "leg"
          ? row.splitRole
          : null,
      splitParentId: row.splitParentId,
      receiptMatchIds: receiptsByIdentity.get(row.id) ?? [],
      merken: match?.source === "merken",
      transferPairId: row.transferPairId,
      cleared: row.cleared,
      liveProvider: Boolean(
        provider && liveProviders.has(`${row.accountId}:${provider}`),
      ),
    };
  });

  const statementRows = await db
    .select({
      id: accountStatements.id,
      accountId: accountStatements.accountId,
      periodEnd: accountStatements.periodEnd,
      closingBalance: accountStatements.closingBalance,
    })
    .from(accountStatements)
    .where(
      and(
        eq(accountStatements.userId, actorUserId),
        inArray(accountStatements.accountId, [keepAccountId, dropAccountId]),
      ),
    );
  const ruleLinks = await db
    .select({
      id: budgetRules.id,
      destinationAccountId: budgetRules.destinationAccountId,
    })
    .from(budgetRules)
    .where(
      and(
        eq(budgetRules.userId, actorUserId),
        eq(budgetRules.destinationAccountId, dropAccountId),
      ),
    );
  const contractRows = await db
    .select({
      id: householdContracts.id,
      paymentAccountId: householdContracts.paymentAccountId,
    })
    .from(householdContracts)
    .where(
      and(
        eq(householdContracts.userId, actorUserId),
        eq(householdContracts.paymentAccountId, dropAccountId),
      ),
    );
  const loanRows = await db
    .select({
      id: accounts.id,
      linkedLoanAccountId: accounts.linkedLoanAccountId,
    })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, actorUserId),
        eq(accounts.linkedLoanAccountId, dropAccountId),
      ),
    );

  const links: AccountMergeLinks = {
    statements: statementRows.map((row) => ({
      id: row.id,
      accountId: row.accountId ?? "",
      periodEnd: row.periodEnd,
      closingCents:
        row.closingBalance == null
          ? null
          : Math.round(Number(row.closingBalance) * 100),
    })),
    rules: ruleLinks,
    contracts: contractRows,
    connections: connectionRows
      .filter(
        (row) =>
          row.accountId === keepAccountId || row.accountId === dropAccountId,
      )
      .map((row) => ({
        id: row.id,
        accountId: row.accountId,
        status: row.status,
        live: row.status === "linked",
      })),
    linkedLoans: loanRows.map((row) => ({
      accountId: row.id,
      linkedLoanAccountId: row.linkedLoanAccountId,
    })),
  };

  return {
    keep: asAccount(rawKeep),
    drop: asAccount(rawDrop),
    bookings,
    stored,
    links,
    rules,
    snapshot: accountMergePublicSnapshot({
      id: rawDrop.id,
      userId: rawDrop.userId,
      name: rawDrop.name,
      slug: rawDrop.slug,
      accountType: rawDrop.accountType,
      nativeCurrency: rawDrop.nativeCurrency,
      isActive: rawDrop.isActive,
      institutionName: rawDrop.institutionName,
      createdAt: rawDrop.createdAt,
      iban: rawDrop.iban,
      ibanLast4: rawDrop.ibanLast4,
    }),
  };
}

export function bucketsFor(
  rows: readonly StoredBooking[],
): Map<string, { date: string; category: string; flow: "income" | "expense" }> {
  const buckets = new Map<
    string,
    { date: string; category: string; flow: "income" | "expense" }
  >();
  for (const row of rows) {
    if (row.splitRole === "identity") continue;
    const flow = row.flow === "income" ? "income" : "expense";
    const key = `${row.date}|${row.category}|${flow}`;
    buckets.set(key, { date: row.date, category: row.category, flow });
  }
  return buckets;
}

export function asDropped(value: unknown): DroppedStored[] {
  return Array.isArray(value) ? (value as DroppedStored[]) : [];
}

export function asCarried(value: unknown): CarriedField[] {
  return Array.isArray(value) ? (value as CarriedField[]) : [];
}

export function asRefs(value: unknown): RepointedRefs {
  const row = (value ?? {}) as Partial<RepointedRefs>;
  return {
    statements: row.statements ?? [],
    rules: row.rules ?? [],
    contracts: row.contracts ?? [],
    contractLoans: row.contractLoans ?? [],
    linkedLoans: row.linkedLoans ?? [],
    connections: row.connections ?? [],
    transactions: row.transactions ?? [],
    transactionsDeleted: row.transactionsDeleted ?? [],
    closedPositions: row.closedPositions ?? [],
    dividends: row.dividends ?? [],
    holdings: row.holdings ?? [],
    holdingsDeleted: row.holdingsDeleted ?? [],
    transferPairs: row.transferPairs ?? [],
    survivingConnectionId: row.survivingConnectionId ?? null,
    openingBefore: row.openingBefore ?? null,
    openingCreatedIds: row.openingCreatedIds ?? [],
  };
}

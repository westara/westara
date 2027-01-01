/** Client fetch helpers for the Übersicht Bargeld card. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { CashDepositItem } from "@/lib/captain/budget/budget-cash-deposit-shared";
import type { CashRecentSpend } from "@/lib/captain/budget/budget-cash-recent-shared";
import type { CashDoneSplit } from "@/lib/captain/budget/budget-cash-split-s3-shared";
import type { CashArrivalEntry } from "@/lib/captain/budget/budget-cash-tape-shared";
import type { CashOverview } from "@/lib/captain/budget/budget-cash-wallet-shared";
import type { AtmRecognitionHint } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type CashOverviewClient = CashOverview & {
  suggestions: string[];
  /** S3: split withdrawals, undoable from the Verlauf. */
  splits?: CashDoneSplit[];
  /** S4 D2 (flag on). */
  deposits?: { open: CashDepositItem[]; noWalletOffer: CashDepositItem[] };
  /** S4-c (flag on): manual non-EUR wallets, dimmed, not counted. */
  fxWallets?: { id: string; name: string; currency: string; balance: number }[];
  /** Flag on: the last few cash expenses, newest first. */
  recentSpends?: CashRecentSpend[];
};

/** What the Portemonnaie page shows first: read on the server, or by the page. */
export type CashPageData = {
  next: CashOverviewClient;
  rows: BudgetTransactionRow[];
  toggles: CashToggleSettingsClient;
  tape: CashArrivalEntry[];
  atmRules: readonly AtmRecognitionHint[];
};

export type CashWalletUndoClient = {
  linkId: string;
};

const PATH = "/api/budget/cash";

export async function getCashOverviewClient(
  person?: string | null,
): Promise<CashOverviewClient> {
  const data = await captainFetchJson<{ overview: CashOverviewClient }>(
    withHouseholdPersonQuery(PATH, person),
  );
  return data.overview;
}

export async function createCashWalletClient(
  input: { bankAccountId: string; walletName: string },
  person?: string | null,
): Promise<CashWalletUndoClient> {
  const data = await captainFetchJson<{ undo: CashWalletUndoClient }>(
    withHouseholdPersonQuery(PATH, person),
    { method: "POST", body: JSON.stringify(input) },
  );
  return data.undo;
}

export async function promoteCashAccountClient(
  accountId: string,
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(`${PATH}/promote`, person), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  });
}

/** Move the flagged tin. Bookings stay on the account they were posted to. */
export async function switchCashPortemonnaieClient(
  accountId: string,
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(`${PATH}/switch`, person), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  });
}

export async function undoCashWalletClient(
  token: CashWalletUndoClient,
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(PATH, person), {
    method: "DELETE",
    body: JSON.stringify(token),
  });
}

const SETTINGS_PATH = "/api/budget/cash/settings";

export async function getCashAutoCategoryClient(): Promise<boolean> {
  const data = await captainFetchJson<{ autoCategory: boolean }>(SETTINGS_PATH);
  return data.autoCategory === true;
}

export type CashToggleSettingsClient = {
  autoCategory: boolean;
};

export async function getCashToggleSettingsClient(): Promise<CashToggleSettingsClient> {
  const data = await captainFetchJson<{ autoCategory?: boolean }>(
    SETTINGS_PATH,
  );
  return { autoCategory: data.autoCategory === true };
}

/** Saves the toggle; ON books open withdrawals right away. */
export async function setCashAutoCategoryClient(
  autoCategory: boolean,
): Promise<{ booked: number }> {
  const data = await captainFetchJson<{ booked?: number }>(SETTINGS_PATH, {
    method: "PATCH",
    body: JSON.stringify({ autoCategory }),
  });
  return { booked: data.booked ?? 0 };
}

/** Books newly arrived open withdrawals. Server no-op while OFF. */
export async function autoBookCashClient(): Promise<{ booked: number }> {
  const data = await captainFetchJson<{ booked?: number }>(SETTINGS_PATH, {
    method: "POST",
    body: "{}",
  });
  return { booked: data.booked ?? 0 };
}

const SPLIT_PATH = "/api/budget/cash/split";

/** S3 F5: one Aufteilen step (server records it for the undo stack). */
export async function cashSplitClient(
  budgetTransactionId: string,
  input: {
    mode: "append" | "replace";
    parts: { amount: number; category: string; notes: string | null }[];
    remainderCategory: string;
  },
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(SPLIT_PATH, person), {
    method: "POST",
    body: JSON.stringify({ budgetTransactionId, ...input }),
  });
}

const SPEND_PATH = "/api/budget/cash/spend";

/** One Ausgabe. The server spends deposited slips, then the wallet. */
export async function spendCashClient(
  input: {
    amount: number;
    category: string;
    date: string;
    notes?: string | null;
  },
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(SPEND_PATH, person), {
    method: "POST",
    body: JSON.stringify(input),
  });
}

const LEDGER_PATH = "/api/budget/cash/ledger";

/** First opening balance of a Portemonnaie. */
export async function addCashOpeningClient(
  input: { walletAccountId: string; amount: number; date: string },
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(LEDGER_PATH, person), {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** The deposit of a withdrawal, matched to the category it has now. */
export async function syncWithdrawalDepositClient(
  budgetTransactionId: string,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(LEDGER_PATH), {
    method: "PUT",
    body: JSON.stringify({ budgetTransactionId }),
  });
}

export async function updateCashLedgerEntryClient(
  input: { entryId: string; amount: number; date: string },
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(LEDGER_PATH, person), {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteCashLedgerEntryClient(
  entryId: string,
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(LEDGER_PATH, person), {
    method: "DELETE",
    body: JSON.stringify({ entryId }),
  });
}

const TAPE_PATH = "/api/budget/cash/tape";

/** Arrival and spend tape for the face. Newest first. */
export async function getCashTapeClient(
  person?: string | null,
): Promise<CashArrivalEntry[]> {
  const data = await captainFetchJson<{ entries: CashArrivalEntry[] }>(
    withHouseholdPersonQuery(TAPE_PATH, person),
  );
  return data.entries ?? [];
}

/** S3 F5: undo only the most recent Aufteilen step. */
export async function undoLastCashSplitClient(
  budgetTransactionId: string,
  person?: string | null,
): Promise<void> {
  await captainFetchJson(withHouseholdPersonQuery(SPLIT_PATH, person), {
    method: "DELETE",
    body: JSON.stringify({ budgetTransactionId }),
  });
}

const AUTO_CREATE_PATH = "/api/budget/cash/auto-create";

/** S4-a: dismiss the "first" explainer for one wallet. */
export async function dismissCashExplainerClient(
  walletAccountId: string,
): Promise<void> {
  await captainFetchJson(AUTO_CREATE_PATH, {
    method: "PATCH",
    body: JSON.stringify({ walletAccountId }),
  });
}

/** S4 deposit picker: book an Offen deposit against a wallet. */
export async function bookCashDepositClient(input: {
  budgetTransactionId: string;
  walletAccountId: string;
  /** Required when the deposit takes the wallet below 0 (S3-5). */
  allowNegative?: boolean;
}): Promise<{ balance: number }> {
  const data = await captainFetchJson<{ balance: number }>(
    "/api/budget/cash/deposit",
    { method: "POST", body: JSON.stringify(input) },
  );
  return { balance: data.balance };
}

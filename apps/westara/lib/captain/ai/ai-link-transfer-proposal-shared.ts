/** Deterministic link_transfer proposal. Phase C — no writes. */

import {
  isConfirmableLinkTransferProposal,
  parseActionProposal,
  RECATEGORIZE_APPLY_PATH,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import type {
  ActionProposalView,
  RecategorizeCandidateRow,
  RecategorizeSampleRow,
} from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import { uniqueLocalCategoryForPayee } from "@/lib/captain/ai/bank-csv-analysis-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";

/** Same calendar day or the next — false positives beat silence otherwise. */
export const LINK_TRANSFER_MAX_DAY_GAP = 1;

function amountCents(amount: number): number {
  return Math.round(Math.abs(amount) * 100);
}

function dateDiffDays(a: string, b: string): number | null {
  const da = Date.parse(`${a}T12:00:00`);
  const db = Date.parse(`${b}T12:00:00`);
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(Math.round((da - db) / 86_400_000));
}

function looksLikeTransfer(row: RecategorizeCandidateRow): boolean {
  if (isBudgetAccountTransferCategory(row.category)) return true;
  return (
    uniqueLocalCategoryForPayee(row.payee, row.flow) ===
    BUDGET_ACCOUNT_TRANSFER_CATEGORY
  );
}

function eligibleLeg(row: RecategorizeCandidateRow): boolean {
  if (!row.id.trim()) return false;
  if (row.transferPairId?.trim()) return false;
  if (!row.accountId?.trim()) return false;
  if (!(row.amount > 0) || !Number.isFinite(row.amount)) return false;
  return looksLikeTransfer(row);
}

function sampleFrom(row: RecategorizeCandidateRow): RecategorizeSampleRow {
  return {
    id: row.id,
    date: row.date,
    payee: redactIbanLikeTokens(row.payee),
    amount: row.amount,
  };
}

function proposalId(fromId: string, toId: string): string {
  const raw = `lt:${fromId}:${toId}`;
  if (raw.length <= 64) return raw;
  let hash = 0;
  for (const ch of raw) {
    hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  }
  return `lt:${Math.abs(hash).toString(16)}`.slice(0, 64);
}

/**
 * One unmatched actor pair: same cents, opposite flow, different accounts,
 * within one day, unique 1:1 match, both look like transfers.
 */
export function buildLinkTransferProposalFromRows(input: {
  rows: readonly RecategorizeCandidateRow[];
}): ActionProposalView | null {
  const expenses: RecategorizeCandidateRow[] = [];
  const incomes: RecategorizeCandidateRow[] = [];
  for (const row of input.rows) {
    if (!eligibleLeg(row)) continue;
    if (row.flow === "expense") expenses.push(row);
    else if (row.flow === "income") incomes.push(row);
  }
  if (expenses.length === 0 || incomes.length === 0) return null;

  const incomeMatches = new Map<string, RecategorizeCandidateRow[]>();
  for (const expense of expenses) {
    const matches: RecategorizeCandidateRow[] = [];
    for (const income of incomes) {
      if (expense.id === income.id) continue;
      if (expense.accountId === income.accountId) continue;
      if (amountCents(expense.amount) !== amountCents(income.amount)) continue;
      const gap = dateDiffDays(expense.date, income.date);
      if (gap == null || gap > LINK_TRANSFER_MAX_DAY_GAP) continue;
      matches.push(income);
    }
    if (matches.length === 1 && matches[0]) {
      incomeMatches.set(expense.id, matches);
    }
  }
  if (incomeMatches.size === 0) return null;

  const expenseByIncome = new Map<string, string[]>();
  for (const [expenseId, matches] of incomeMatches) {
    const incomeId = matches[0]?.id;
    if (!incomeId) continue;
    const bucket = expenseByIncome.get(incomeId) ?? [];
    bucket.push(expenseId);
    expenseByIncome.set(incomeId, bucket);
  }

  const unique: {
    from: RecategorizeCandidateRow;
    to: RecategorizeCandidateRow;
  }[] = [];
  for (const expense of expenses) {
    const matches = incomeMatches.get(expense.id);
    const income = matches?.[0];
    if (!income) continue;
    if ((expenseByIncome.get(income.id) ?? []).length !== 1) continue;
    unique.push({ from: expense, to: income });
  }
  if (unique.length === 0) return null;

  unique.sort((a, b) => {
    const dateCmp = a.from.date.localeCompare(b.from.date);
    if (dateCmp !== 0) return dateCmp;
    return a.from.id.localeCompare(b.from.id);
  });
  const winner = unique[0];
  if (!winner) return null;

  const samples = [sampleFrom(winner.from), sampleFrom(winner.to)];
  const proposal = parseActionProposal({
    id: proposalId(winner.from.id, winner.to.id),
    kind: "link_transfer",
    title: `Link transfer: ${winner.from.amount.toFixed(2)}`,
    preview: {
      count: 2,
      from: samples[0]?.payee ?? winner.from.payee,
      to: samples[1]?.payee ?? winner.to.payee,
      sampleIds: [winner.from.id, winner.to.id],
    },
    applyPath: RECATEGORIZE_APPLY_PATH,
    payload: { fromId: winner.from.id, toId: winner.to.id },
  });
  if (!isConfirmableLinkTransferProposal(proposal)) return null;
  return { proposal, samples };
}

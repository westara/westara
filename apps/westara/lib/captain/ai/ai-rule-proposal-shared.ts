/** Deterministic create_rule / apply_rule proposals. Phase C — no writes. */

import {
  applyRulePathForId,
  CREATE_RULE_APPLY_PATH,
  isConfirmableApplyRuleProposal,
  isConfirmableCreateRuleProposal,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { buildLinkTransferProposalFromRows } from "@/lib/captain/ai/ai-link-transfer-proposal-shared";
import {
  type ActionProposalView,
  buildRecategorizeProposalFromMismatch,
  RECATEGORIZE_IDS_MAX,
  RECATEGORIZE_SAMPLE_MAX,
  type RecategorizeCandidateRow,
  type RecategorizeSampleRow,
} from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  isBankCsvCategorizeLeftover,
  uniqueLocalCategoryForPayee,
} from "@/lib/captain/ai/bank-csv-analysis-shared";
import { isSuggestCandidateBlockedByConflicts } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
  payeeContainsFromDescription,
} from "@/lib/captain/budget/budget-rules-shared";
import { budgetSplitCategorizeIsNoOp } from "@/lib/captain/budget/budget-split-shared";

export const CREATE_RULE_MIN_MATCHES = 2;

function leftoverRuleMatch(
  row: RecategorizeCandidateRow,
  rules: readonly BudgetRuleRow[],
): BudgetRuleRow | null {
  const rule = findMatchingBudgetRule([...rules], {
    payee: row.payee,
    amount: row.amount,
    flow: row.flow,
  });
  if (!rule || rule.category === row.category) return null;
  if (
    isBankCsvCategorizeLeftover({ category: rule.category, flow: row.flow })
  ) {
    return null;
  }
  return rule;
}

function uniqueHeuristicTarget(row: RecategorizeCandidateRow): string | null {
  const heuristic = uniqueLocalCategoryForPayee(row.payee, row.flow);
  if (heuristic && heuristic !== row.category) return heuristic;
  return null;
}

function sampleRows(
  rows: readonly RecategorizeCandidateRow[],
): RecategorizeSampleRow[] {
  const samples: RecategorizeSampleRow[] = [];
  const limit = Math.min(rows.length, RECATEGORIZE_SAMPLE_MAX);
  for (let i = 0; i < limit; i += 1) {
    const row = rows[i];
    if (!row) continue;
    samples.push({
      id: row.id,
      date: row.date,
      payee: redactIbanLikeTokens(row.payee),
      amount: row.amount,
    });
  }
  return samples;
}

function collectIds(rows: readonly RecategorizeCandidateRow[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    ids.push(row.id);
    if (ids.length >= RECATEGORIZE_IDS_MAX) break;
  }
  return ids;
}

function proposalId(kind: string, key: string, count: number): string {
  const raw = `${kind}:${key}:${count}`;
  if (raw.length <= 62) return raw;
  let hash = 0;
  for (const ch of raw) {
    hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  }
  return `${kind}:${Math.abs(hash).toString(16)}:${count}`.slice(0, 64);
}

/**
 * Leftover Actuals that uniquely match an existing actor rule with a
 * different non-leftover category → apply that rule.
 */
export function buildApplyRuleProposalFromMismatch(input: {
  rows: readonly RecategorizeCandidateRow[];
  rules?: readonly BudgetRuleRow[];
}): ActionProposalView | null {
  const rules = input.rules ?? [];
  if (rules.length === 0) return null;
  const grouped = new Map<string, RecategorizeCandidateRow[]>();
  const ruleById = new Map<string, BudgetRuleRow>();

  for (const row of input.rows) {
    if (!row.id.trim()) continue;
    if (budgetSplitCategorizeIsNoOp(row)) continue;
    if (!isBankCsvCategorizeLeftover(row)) continue;
    const rule = leftoverRuleMatch(row, rules);
    if (!rule) continue;
    ruleById.set(rule.id, rule);
    const bucket = grouped.get(rule.id);
    if (bucket) bucket.push(row);
    else grouped.set(rule.id, [row]);
  }

  let winnerId = "";
  let winner: RecategorizeCandidateRow[] | null = null;
  for (const [id, bucket] of grouped) {
    if (
      !winner ||
      bucket.length > winner.length ||
      (bucket.length === winner.length && id.localeCompare(winnerId) < 0)
    ) {
      winner = bucket;
      winnerId = id;
    }
  }
  if (!winner || winner.length === 0) return null;
  const rule = ruleById.get(winnerId);
  if (!rule) return null;

  const samples = sampleRows(winner);
  const proposal = parseActionProposal({
    id: proposalId("ar", rule.id, winner.length),
    kind: "apply_rule",
    title: `Apply rule: “${rule.payeeContains}” → ${rule.category}`,
    preview: {
      count: winner.length,
      from: rule.payeeContains,
      to: rule.category,
      sampleIds: samples.map((sample) => sample.id),
    },
    applyPath: applyRulePathForId(rule.id),
    payload: { ruleId: rule.id },
  });
  if (!isConfirmableApplyRuleProposal(proposal)) return null;
  return { proposal, samples };
}

/**
 * Repeated leftover Actuals with the same unique merchant token and no
 * covering rule → propose creating one. Requires ≥2 matches.
 */
export function buildCreateRuleProposalFromLeftovers(input: {
  rows: readonly RecategorizeCandidateRow[];
  rules?: readonly BudgetRuleRow[];
}): ActionProposalView | null {
  const rules = input.rules ?? [];
  const grouped = new Map<string, RecategorizeCandidateRow[]>();

  for (const row of input.rows) {
    if (!row.id.trim()) continue;
    if (budgetSplitCategorizeIsNoOp(row)) continue;
    if (!isBankCsvCategorizeLeftover(row)) continue;
    if (leftoverRuleMatch(row, rules)) continue;
    const to = uniqueHeuristicTarget(row);
    if (!to) continue;
    const payeeContains = payeeContainsFromDescription(row.payee).slice(0, 64);
    if (payeeContains.length < 2) continue;
    if (
      isSuggestCandidateBlockedByConflicts(rules, {
        payeeContains,
        category: to,
        flow: row.flow,
        amountMin: null,
        amountMax: null,
      })
    ) {
      continue;
    }
    const key = `${payeeContains}\0${row.flow}\0${to}`;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(row);
    else grouped.set(key, [row]);
  }

  let winnerKey = "";
  let winner: RecategorizeCandidateRow[] | null = null;
  for (const [key, bucket] of grouped) {
    if (bucket.length < CREATE_RULE_MIN_MATCHES) continue;
    if (
      !winner ||
      bucket.length > winner.length ||
      (bucket.length === winner.length && key.localeCompare(winnerKey) < 0)
    ) {
      winner = bucket;
      winnerKey = key;
    }
  }
  if (!winner || winner.length < CREATE_RULE_MIN_MATCHES) return null;

  const parts = winnerKey.split("\0");
  const payeeContains = parts[0] ?? "";
  const to = parts[2] ?? "";
  if (!payeeContains || !to) return null;

  const ids = collectIds(winner);
  const samples = sampleRows(winner);
  const proposal = parseActionProposal({
    id: proposalId("cr", payeeContains, ids.length),
    kind: "create_rule",
    title: `Create rule: “${payeeContains}” → ${to}`,
    preview: {
      count: ids.length,
      from: payeeContains,
      to,
      sampleIds: samples.map((sample) => sample.id),
    },
    applyPath: CREATE_RULE_APPLY_PATH,
    payload: { payeeContains, category: to },
  });
  if (!isConfirmableCreateRuleProposal(proposal)) return null;
  return { proposal, samples };
}

/**
 * Conservative Phase C pick: apply existing rule, else link a unique
 * transfer pair, else create a repeated leftover rule, else recategorize.
 */
export function pickAskWestaraActionProposal(input: {
  rows: readonly RecategorizeCandidateRow[];
  rules?: readonly BudgetRuleRow[];
}): ActionProposalView | null {
  return (
    buildApplyRuleProposalFromMismatch(input) ??
    buildLinkTransferProposalFromRows(input) ??
    buildCreateRuleProposalFromLeftovers(input) ??
    buildRecategorizeProposalFromMismatch(input)
  );
}

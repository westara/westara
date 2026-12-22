/** Deterministic leftover recategorize proposal. Phase C — no writes. */

import {
  type ActionProposal,
  type ConfirmableActionProposal,
  canShowActionProposalConfirm,
  isConfirmableActionProposal,
  isConfirmableRecategorizeProposal,
  parseActionProposal,
  RECATEGORIZE_APPLY_PATH,
  type RecategorizeActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  isBankCsvCategorizeLeftover,
  uniqueLocalCategoryForPayee,
} from "@/lib/captain/ai/bank-csv-analysis-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  type BudgetSplitRole,
  budgetSplitCategorizeIsNoOp,
} from "@/lib/captain/budget/budget-split-shared";

export const RECATEGORIZE_SAMPLE_MAX = 5;
export const RECATEGORIZE_IDS_MAX = 200;

export type RecategorizeCandidateRow = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  category: string;
  flow: BudgetFlow;
  accountId?: string | null;
  transferPairId?: string | null;
  splitRole?: BudgetSplitRole | null;
};

export type RecategorizeSampleRow = {
  id: string;
  date: string;
  payee: string;
  amount: number;
};

export type RecategorizeProposalView = {
  proposal: RecategorizeActionProposal;
  samples: RecategorizeSampleRow[];
};

export type ActionProposalView = {
  proposal: ConfirmableActionProposal;
  samples: RecategorizeSampleRow[];
};

export type RecategorizePreviewModel = {
  title: string;
  count: number;
  from: string;
  to: string;
  sampleIds: string[];
  samples: RecategorizeSampleRow[];
  showConfirm: boolean;
};

function leftoverMatchesExistingRule(
  row: RecategorizeCandidateRow,
  rules: readonly BudgetRuleRow[],
): boolean {
  const rule = findMatchingBudgetRule([...rules], {
    payee: row.payee,
    amount: row.amount,
    flow: row.flow,
  });
  return Boolean(rule && rule.category !== row.category);
}

function uniqueHeuristicTarget(row: RecategorizeCandidateRow): string | null {
  const heuristic = uniqueLocalCategoryForPayee(row.payee, row.flow);
  if (heuristic && heuristic !== row.category) return heuristic;
  return null;
}

function proposalId(from: string, to: string, ids: readonly string[]): string {
  const joined = ids.slice().sort().join(",");
  const raw = `${from}->${to}:${joined}`;
  if (raw.length <= 58) return `r:${raw}`;
  let hash = 0;
  for (const ch of raw) {
    hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  }
  return `r:${Math.abs(hash).toString(16)}:${ids.length}`.slice(0, 64);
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

/**
 * Build a Zod-valid recategorize proposal when leftover Actuals uniquely
 * match a payee rule or local merchant heuristic. Caller passes the current
 * ledger filter rows (Me, or that person when admin/owner may write them).
 */
export function buildRecategorizeProposalFromMismatch(input: {
  rows: readonly RecategorizeCandidateRow[];
  rules?: readonly BudgetRuleRow[];
}): RecategorizeProposalView | null {
  const rules = input.rules ?? [];
  const grouped = new Map<string, RecategorizeCandidateRow[]>();

  for (const row of input.rows) {
    if (!row.id.trim()) continue;
    if (budgetSplitCategorizeIsNoOp(row)) continue;
    if (!isBankCsvCategorizeLeftover(row)) continue;
    if (leftoverMatchesExistingRule(row, rules)) continue;
    const to = uniqueHeuristicTarget(row);
    if (!to) continue;
    const key = `${row.category}\0${to}`;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(row);
    else grouped.set(key, [row]);
  }

  let winner: RecategorizeCandidateRow[] | null = null;
  let winnerKey = "";
  for (const [key, bucket] of grouped) {
    if (
      !winner ||
      bucket.length > winner.length ||
      (bucket.length === winner.length && key.localeCompare(winnerKey) < 0)
    ) {
      winner = bucket;
      winnerKey = key;
    }
  }
  if (!winner || winner.length === 0) return null;

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of winner) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    ids.push(row.id);
    if (ids.length >= RECATEGORIZE_IDS_MAX) break;
  }
  if (ids.length === 0) return null;

  const from = winner[0]?.category ?? "";
  const to = winnerKey.split("\0")[1] ?? "";
  if (!from || !to) return null;

  const samples = sampleRows(winner);
  const proposal = parseActionProposal({
    id: proposalId(from, to, ids),
    kind: "recategorize",
    title: `Recategorize ${ids.length}: ${from} → ${to}`,
    preview: {
      count: ids.length,
      from,
      to,
      sampleIds: samples.map((sample) => sample.id),
    },
    applyPath: RECATEGORIZE_APPLY_PATH,
    payload: {
      transactionIds: ids,
      category: to,
    },
  });
  if (!isConfirmableRecategorizeProposal(proposal)) return null;
  return { proposal, samples };
}

export function actionProposalPreviewModel(
  view: ActionProposalView,
  isReadOnly: boolean,
): RecategorizePreviewModel {
  const { proposal, samples } = view;
  const to =
    proposal.kind === "recategorize"
      ? (proposal.preview.to ?? proposal.payload.category)
      : (proposal.preview.to ?? "");
  return {
    title: proposal.title,
    count: proposal.preview.count,
    from: proposal.preview.from ?? "",
    to,
    sampleIds: proposal.preview.sampleIds,
    samples,
    showConfirm: canShowActionProposalConfirm(proposal, isReadOnly),
  };
}

export function recategorizePreviewModel(
  view: RecategorizeProposalView,
  isReadOnly: boolean,
): RecategorizePreviewModel {
  return actionProposalPreviewModel(view, isReadOnly);
}

function parseSamples(value: unknown): RecategorizeSampleRow[] {
  if (!Array.isArray(value)) return [];
  const samples: RecategorizeSampleRow[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || !row.id.trim()) continue;
    samples.push({
      id: row.id,
      date: typeof row.date === "string" ? row.date : "",
      payee:
        typeof row.payee === "string" ? redactIbanLikeTokens(row.payee) : "",
      amount:
        typeof row.amount === "number" && Number.isFinite(row.amount)
          ? row.amount
          : 0,
    });
    if (samples.length >= RECATEGORIZE_SAMPLE_MAX) break;
  }
  return samples;
}

function samplesFromAnyPreview(
  proposal: ConfirmableActionProposal,
): RecategorizeSampleRow[] {
  const samples: RecategorizeSampleRow[] = [];
  for (const id of proposal.preview.sampleIds) {
    samples.push({ id, date: "", payee: "", amount: 0 });
    if (samples.length >= RECATEGORIZE_SAMPLE_MAX) break;
  }
  return samples;
}

function viewFromProposal(
  proposal: ActionProposal,
  samples: RecategorizeSampleRow[],
): ActionProposalView | null {
  if (!isConfirmableActionProposal(proposal)) return null;
  return {
    proposal,
    samples: samples.length > 0 ? samples : samplesFromAnyPreview(proposal),
  };
}

function asRecategorizeView(
  view: ActionProposalView | null,
): RecategorizeProposalView | null {
  if (view?.proposal.kind !== "recategorize") return null;
  return { proposal: view.proposal, samples: view.samples };
}

/** Pull a confirmable Phase C proposal out of a tool result / nested output. */
export function findConfirmableActionProposalInUnknown(
  value: unknown,
  depth = 0,
): ActionProposalView | null {
  if (depth > 6 || value == null || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  const nestedSamples = parseSamples(rec.samples);

  const direct = parseActionProposal(rec.proposal ?? rec);
  const fromDirect = viewFromProposal(direct as ActionProposal, nestedSamples);
  if (fromDirect) return fromDirect;

  if ("output" in rec) {
    const nested = findConfirmableActionProposalInUnknown(
      rec.output,
      depth + 1,
    );
    if (nested) return nested;
  }
  return null;
}

/** Pull a recategorize proposal out of a tool result / nested output. */
export function findRecategorizeProposalInUnknown(
  value: unknown,
  depth = 0,
): RecategorizeProposalView | null {
  return asRecategorizeView(
    findConfirmableActionProposalInUnknown(value, depth),
  );
}

type ToolishPart = {
  type?: string;
  output?: unknown;
  result?: unknown;
};

export function latestConfirmableActionProposalFromMessages(
  messages: readonly { parts?: readonly ToolishPart[] }[],
): ActionProposalView | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const parts = messages[i]?.parts;
    if (!parts) continue;
    for (let p = parts.length - 1; p >= 0; p -= 1) {
      const part = parts[p];
      if (!part || typeof part.type !== "string") continue;
      if (!part.type.startsWith("tool-")) continue;
      const found =
        findConfirmableActionProposalInUnknown(part.output) ??
        findConfirmableActionProposalInUnknown(part.result);
      if (found) return found;
    }
  }
  return null;
}

export function latestRecategorizeProposalFromMessages(
  messages: readonly { parts?: readonly ToolishPart[] }[],
): RecategorizeProposalView | null {
  return asRecategorizeView(
    latestConfirmableActionProposalFromMessages(messages),
  );
}

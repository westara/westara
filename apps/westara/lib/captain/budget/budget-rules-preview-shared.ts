/** Regel preview labels — Empfänger vs matching Verwendungszweck. */

import { healBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  normalizePayeeMatchText,
  normalizePayeeNeedle,
  shortPayeeDisplayLabel,
} from "@/lib/captain/budget/budget-rules-shared";

/** List rows have room for Empfänger + two lines of Verwendungszweck. */
export const BUDGET_RULE_MATCH_LIST_TITLE_MAX = 48;
export const BUDGET_RULE_MATCH_LIST_SNIPPET_MAX = 96;

const SEPA_REF_TOKEN = /^(?:EREF|MREF|CRED|IBAN|BIC|REF)\b/i;

function clipReference(text: string, maxLen: number): string {
  const cleaned = normalizePayeeMatchText(text);
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).replace(/\s+$/, "")}…`;
}

/** Do not drop EREF/MREF just because the token has no spaces. */
function clipWithoutBreakingRef(slice: string): string {
  const trimmed = slice.replace(/\s+$/, "");
  const lastSpace = trimmed.lastIndexOf(" ");
  if (lastSpace <= 10) return trimmed;
  const after = trimmed.slice(lastSpace + 1);
  if (SEPA_REF_TOKEN.test(after)) return trimmed;
  return trimmed.slice(0, lastSpace).replace(/\s+$/, "");
}

function clipAroundNeedle(
  text: string,
  needle: string,
  maxLen: number,
): string {
  const cleaned = normalizePayeeMatchText(text);
  if (!cleaned) return "";
  const idx = cleaned.indexOf(needle);
  const from = idx > 8 ? idx : 0;
  if (from === 0 && cleaned.length <= maxLen) return cleaned;
  let slice = cleaned.slice(from, from + maxLen);
  if (from > 0) slice = `…${slice.trimStart()}`;
  if (from + maxLen < cleaned.length) {
    slice = `${clipWithoutBreakingRef(slice)}…`;
  }
  return slice;
}

export type BudgetRuleMatchPreviewDisplay = {
  /** Empfänger / healed headline. */
  title: string;
  /**
   * Verwendungszweck when the needle is not in the title — so a multi-word
   * rule does not look like a first-token match.
   */
  matchSnippet: string | null;
  /** Bank remittance when it differs from the Empfänger — list second line. */
  remittance: string | null;
};

function remittanceLine(
  memo: string,
  headline: string,
  needle: string,
  snippetMaxLen: number,
): string | null {
  if (!memo || memo === headline) return null;
  if (needle && memo.includes(needle) && !headline.includes(needle)) {
    return clipAroundNeedle(memo, needle, snippetMaxLen);
  }
  return clipReference(memo, snippetMaxLen);
}

/**
 * Preview row for a Regel hit: Empfänger first, matching memo only when the
 * headline hid it (e.g. Stadtwerke + “Abo 123456” in remittance).
 */
export function budgetRuleMatchPreviewDisplay(
  payee: string,
  payeeContains: string,
  options?: { titleMaxLen?: number; snippetMaxLen?: number },
): BudgetRuleMatchPreviewDisplay {
  const titleMaxLen = options?.titleMaxLen ?? 36;
  const snippetMaxLen = options?.snippetMaxLen ?? 40;
  const title = shortPayeeDisplayLabel(payee, titleMaxLen);
  const needle = normalizePayeeNeedle(payeeContains);
  const healed = healBankBookingPayee(payee);
  const headline = normalizePayeeMatchText(healed.title || payee);
  const memo = normalizePayeeMatchText(healed.memo ?? "");
  const remittance = remittanceLine(memo, headline, needle, snippetMaxLen);

  if (!needle) return { title, matchSnippet: null, remittance };

  if (headline.includes(needle)) {
    return { title, matchSnippet: null, remittance };
  }

  if (memo.includes(needle)) {
    const snippet = clipAroundNeedle(memo, needle, snippetMaxLen);
    return {
      title,
      matchSnippet: snippet,
      remittance: remittance ?? snippet,
    };
  }

  const raw = normalizePayeeMatchText(payee);
  if (raw.includes(needle)) {
    return {
      title,
      matchSnippet: clipAroundNeedle(raw, needle, snippetMaxLen),
      remittance,
    };
  }

  return { title, matchSnippet: null, remittance };
}

/** Second line on Letzte Treffer — remittance, else the match snippet. */
export function budgetRuleMatchPreviewDetail(
  preview: BudgetRuleMatchPreviewDisplay,
): string | null {
  const remittance = preview.remittance?.trim() ?? "";
  if (remittance) return remittance;
  const snippet = preview.matchSnippet?.trim() ?? "";
  return snippet || null;
}

/** One-line preview for form samples — Empfänger · matching memo when hidden. */
export function budgetRuleMatchPreviewCompactLabel(
  payee: string,
  payeeContains: string,
  maxLen = 22,
): string {
  const preview = budgetRuleMatchPreviewDisplay(payee, payeeContains, {
    titleMaxLen: maxLen,
    snippetMaxLen: Math.max(16, maxLen - 2),
  });
  if (!preview.matchSnippet) return preview.title;
  return `${preview.title} · ${preview.matchSnippet}`;
}

/** Remount key so Add / Edit never reuse the previous sheet's field state. */
export function budgetRuleFormMountKey(input: {
  open: boolean;
  instanceId: number;
  mode: "create" | "edit";
  ruleId?: string | null;
}): string {
  if (!input.open) return "closed";
  return `${input.instanceId}:${input.mode}:${input.ruleId ?? "new"}`;
}

/**
 * History panel to reload after a rule write. Prefer the saved row when it is
 * the open preview so the list matches the just-edited pattern.
 */
export function budgetRuleHistoryToReload<T extends { id: string }>(input: {
  previewRuleId: string | null;
  saved: T;
  rules: readonly T[];
}): T | null {
  if (input.previewRuleId == null) return null;
  if (input.saved.id === input.previewRuleId) return input.saved;
  return input.rules.find((rule) => rule.id === input.previewRuleId) ?? null;
}

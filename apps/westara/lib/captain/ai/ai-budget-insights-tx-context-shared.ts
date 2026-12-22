/**
 * Pure helpers: turn Actuals line-items into compact AI insight context.
 * Client-safe — used by server context builder + unit tests.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  type Art9XaiOutboundContext,
  createArt9XaiOutboundMaskState,
  filterBudgetInsightsTxsForXaiOutbound,
  maskCategoryForXaiOutbound,
  maskPayeeForXaiOutbound,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import type { AskArt9ModelMaskState } from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { healBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";
import { payeeDisplayIsUserEdited } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { cleanPayeeDisplayName } from "@/lib/captain/budget/derive-card-merchant-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type BudgetInsightsTxInput = {
  date: string;
  payee: string;
  amount: number;
  flow: "income" | "expense";
  category: string;
  /** Set when the row was imported. Null = captain-typed payee. */
  importHash?: string | null;
  /** Original bank text when a rename froze it. */
  bankPayee?: string | null;
};

export type BudgetInsightsPayeeAggregate = {
  payee: string;
  category: string;
  flow: "income" | "expense";
  total: number;
  count: number;
};

export type BudgetInsightsUnusualExpense = {
  date: string;
  payee: string;
  category: string;
  amount: number;
  /** Ratio vs median of same-category expense amounts in the sample (≥1). */
  vsMedian: number;
};

function normalizePayee(tx: BudgetInsightsTxInput): string {
  const raw = tx.payee;
  const title = healBankBookingPayee(raw).title || raw;
  const redacted = redactIbanLikeTokens(title).trim().replace(/\s+/g, " ");
  const keepTyped = payeeDisplayIsUserEdited(raw, {
    imported:
      tx.importHash === undefined ? undefined : Boolean(tx.importHash?.trim()),
    bankPayee: tx.bankPayee,
  });
  const named = keepTyped
    ? redacted
    : cleanPayeeDisplayName(redacted) || redacted;
  return named.length > 0 ? named : "(no payee)";
}

/**
 * Top payees by absolute amount (expenses and income separate ranking).
 */
export function aggregateTopPayeesForInsights(
  txs: readonly BudgetInsightsTxInput[],
  limit = 10,
): BudgetInsightsPayeeAggregate[] {
  const map = new Map<string, BudgetInsightsPayeeAggregate>();

  for (const tx of txs) {
    if (!(tx.amount > 0) || !Number.isFinite(tx.amount)) continue;
    const payee = normalizePayee(tx);
    const key = `${tx.flow}|${tx.category}|${payee.toLowerCase()}`;
    const prev = map.get(key);
    if (prev) {
      prev.total = Math.round((prev.total + tx.amount) * 100) / 100;
      prev.count += 1;
    } else {
      map.set(key, {
        payee,
        category: tx.category,
        flow: tx.flow,
        total: Math.round(tx.amount * 100) / 100,
        count: 1,
      });
    }
  }

  return [...map.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, Math.max(1, limit));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    const a = sorted[mid - 1] ?? 0;
    const b = sorted[mid] ?? 0;
    return (a + b) / 2;
  }
  return sorted[mid] ?? null;
}

/**
 * Flag large expense lines vs same-category median (need ≥3 peers for median).
 * Also includes absolute large expenses when category has few peers.
 */
export function findUnusualExpensesForInsights(
  txs: readonly BudgetInsightsTxInput[],
  options?: {
    limit?: number;
    /** Multiple of category median to flag (default 2). */
    medianMultiple?: number;
    /** Absolute EUR floor when category sample is thin (default 200). */
    absoluteFloor?: number;
  },
): BudgetInsightsUnusualExpense[] {
  const limit = options?.limit ?? 6;
  const medianMultiple = options?.medianMultiple ?? 2;
  const absoluteFloor = options?.absoluteFloor ?? 200;

  const expenses = txs.filter(
    (t) => t.flow === "expense" && t.amount > 0 && Number.isFinite(t.amount),
  );

  const byCategory = new Map<string, number[]>();
  for (const tx of expenses) {
    const list = byCategory.get(tx.category) ?? [];
    list.push(tx.amount);
    byCategory.set(tx.category, list);
  }

  const categoryMedian = new Map<string, number>();
  for (const [cat, amounts] of byCategory) {
    if (amounts.length >= 3) {
      const m = median(amounts);
      if (m != null && m > 0) categoryMedian.set(cat, m);
    }
  }

  const unusual: BudgetInsightsUnusualExpense[] = [];

  for (const tx of expenses) {
    const med = categoryMedian.get(tx.category);
    if (med != null && med > 0) {
      const ratio = tx.amount / med;
      if (ratio >= medianMultiple) {
        unusual.push({
          date: tx.date,
          payee: normalizePayee(tx),
          category: tx.category,
          amount: Math.round(tx.amount * 100) / 100,
          vsMedian: Math.round(ratio * 10) / 10,
        });
        continue;
      }
    }
    // Thin sample: still surface large absolute expenses
    const peers = byCategory.get(tx.category)?.length ?? 0;
    if (peers < 3 && tx.amount >= absoluteFloor) {
      unusual.push({
        date: tx.date,
        payee: normalizePayee(tx),
        category: tx.category,
        amount: Math.round(tx.amount * 100) / 100,
        vsMedian: 1,
      });
    }
  }

  return unusual
    .sort((a, b) => b.amount - a.amount)
    .slice(0, Math.max(1, limit));
}

export function formatEurInsight(
  amount: number,
  signed = false,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const formatted = formatMoney(Math.abs(amount), currency, false);
  if (!signed) return formatted;
  if (amount > 0) return `+${formatted}`;
  if (amount < 0) return `−${formatted}`;
  return formatted;
}

/**
 * Build a compact transaction context block for the insights system prompt.
 *
 * When `isSample` is true (year-scope newest page), totals/payees are labeled
 * as a sample so Grok does not treat them as full-period rollups.
 */
export function buildBudgetTransactionInsightsBlock(
  txs: readonly BudgetInsightsTxInput[],
  options?: {
    focusCategory?: string | null;
    locale?: "en" | "de";
    payeeLimit?: number;
    unusualLimit?: number;
    /** True when `txs` is a newest-N page, not the full period. */
    isSample?: boolean;
    /** Cap used for the sample (shown in labels). */
    sampleCap?: number;
    currency?: string;
    /** Legal L-49: mask or drop Art. 9-adjacent lines in the xAI payload only. */
    xaiArt9?: Art9XaiOutboundContext;
    art9MaskState?: AskArt9ModelMaskState;
  },
): string {
  const isDe = options?.locale === "de";
  const isSample = options?.isSample === true;
  const currency = options?.currency?.trim() || DEFAULT_PORTFOLIO_BASE;
  const art9Ctx = options?.xaiArt9;
  const art9State =
    options?.art9MaskState ??
    (art9Ctx ? createArt9XaiOutboundMaskState() : null);
  const scopedSource = art9Ctx
    ? filterBudgetInsightsTxsForXaiOutbound(txs, art9Ctx.mode)
    : [...txs];
  const insightMoney = (value: number) =>
    formatEurInsight(value, false, currency);
  const sampleCap = options?.sampleCap ?? txs.length;
  const focus = options?.focusCategory?.trim() || null;
  const scoped = focus
    ? scopedSource.filter((t) => t.category === focus)
    : scopedSource;

  const labelCategory = (category: string) =>
    art9Ctx && art9State
      ? maskCategoryForXaiOutbound(category, art9Ctx, art9State)
      : category;
  const labelPayee = (payee: string) =>
    art9Ctx && art9State
      ? maskPayeeForXaiOutbound(payee, art9Ctx, art9State)
      : payee;

  if (scoped.length === 0) {
    return isDe
      ? "TRANSAKTIONEN: (keine Zeilen im Zeitraum)"
      : "TRANSACTIONS: (no line items in period)";
  }

  const payees = aggregateTopPayeesForInsights(
    scoped,
    options?.payeeLimit ?? 10,
  );
  const unusual = findUnusualExpensesForInsights(scoped, {
    limit: options?.unusualLimit ?? 6,
  });

  const expenseSum = scoped
    .filter((t) => t.flow === "expense")
    .reduce((s, t) => s + t.amount, 0);
  const incomeSum = scoped
    .filter((t) => t.flow === "income")
    .reduce((s, t) => s + t.amount, 0);

  const lines: string[] = [];

  if (focus) {
    lines.push(
      isDe
        ? `FOKUS-KATEGORIE: ${focus} (nur diese Zeilen unten)`
        : `FOCUS CATEGORY: ${focus} (lines below limited to this category)`,
    );
  }

  if (isSample) {
    lines.push(
      isDe
        ? `TRANSAKTIONEN (Stichprobe: ${scoped.length} neueste Zeilen, Cap ${sampleCap} — keine Jahres-Gesamtsummen):`
        : `TRANSACTIONS (sample: ${scoped.length} newest lines, cap ${sampleCap} — not full-period totals):`,
      isDe
        ? `- Stichprobe Ausgaben: ${insightMoney(expenseSum)} · Stichprobe Einnahmen: ${insightMoney(incomeSum)}`
        : `- Sample expense total: ${insightMoney(expenseSum)} · Sample income total: ${insightMoney(incomeSum)}`,
      isDe
        ? `- Nutze Plan-/Ist-Rollups im Briefing für Jahres-Gesamten; Payees unten nur aus der Stichprobe.`
        : `- Use plan/actual rollups in this briefing for year totals; payees below are sample-only.`,
    );
  } else {
    lines.push(
      isDe
        ? `TRANSAKTIONEN (${scoped.length} Zeilen):`
        : `TRANSACTIONS (${scoped.length} lines):`,
      isDe
        ? `- Summe Ausgaben: ${insightMoney(expenseSum)} · Summe Einnahmen: ${insightMoney(incomeSum)}`
        : `- Expense total: ${insightMoney(expenseSum)} · Income total: ${insightMoney(incomeSum)}`,
    );
  }

  lines.push(
    "",
    isSample
      ? isDe
        ? "TOP ZAHLUNGSEMPFÄNGER / ZAHLER (nur Stichprobe):"
        : "TOP PAYEES (sample only):"
      : isDe
        ? "TOP ZAHLUNGSEMPFÄNGER / ZAHLER:"
        : "TOP PAYEES:",
  );

  if (payees.length === 0) {
    lines.push(isDe ? "- (keine)" : "- (none)");
  } else {
    for (const p of payees) {
      const flowLabel =
        p.flow === "expense"
          ? isDe
            ? "Ausgabe"
            : "expense"
          : isDe
            ? "Einnahme"
            : "income";
      lines.push(
        `- ${labelPayee(p.payee)} · ${labelCategory(p.category)} · ${flowLabel} · ${insightMoney(p.total)} (${p.count}×)`,
      );
    }
  }

  lines.push(
    "",
    isDe
      ? "AUFFÄLLIGE AUSGABEN (vs. Kategorie-Median oder groß absolut):"
      : "UNUSUAL EXPENSES (vs category median or large absolute):",
  );

  if (unusual.length === 0) {
    lines.push(
      isDe ? "- (keine auffälligen Einzelposten)" : "- (none flagged)",
    );
  } else {
    for (const u of unusual) {
      const vs =
        u.vsMedian > 1
          ? isDe
            ? ` · ${u.vsMedian}× Median`
            : ` · ${u.vsMedian}× median`
          : "";
      lines.push(
        `- ${u.date} · ${labelPayee(u.payee)} · ${labelCategory(u.category)} · ${insightMoney(u.amount)}${vs}`,
      );
    }
  }

  lines.push(
    "",
    isSample
      ? isDe
        ? "HINWEIS: Nenne Payees/€ nur aus der Stichprobe; Jahres-Totals aus Plan/Ist-Blöcken. Keine erfundenen Händler."
        : "NOTE: Cite payees/€ only from this sample; year totals from plan/actual blocks. Never invent merchants."
      : isDe
        ? "HINWEIS: Nenne konkrete Payees/Kategorien und €-Beträge in den Karten. Keine erfundenen Händler."
        : "NOTE: Name the payees/categories and EUR amounts below in your cards. Never invent merchants.",
  );

  return lines.join("\n");
}

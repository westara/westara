import {
  type BridgeAccountSummaryId,
  illiquidSummaryId,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  amountMatchesRule,
  normalizeBudgetRuleDisplayPayee,
  normalizePayeeNeedle,
  payeeMatchesRule,
} from "@/lib/captain/budget/budget-rules-shared";

/** How many linked Sachwerte a type row spells out before the rest is one line. */
const MAX_SHOWN_ASSETS = 4;
const EQUATION_TOLERANCE = 0.02;

export const ILLIQUID_LOAN_CADENCES = [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
  "irregular",
] as const;

export type IlliquidLoanCadence = (typeof ILLIQUID_LOAN_CADENCES)[number];

export type IlliquidLoanTipAccount = {
  id: string;
  name: string;
  yourValueBase?: number | null;
  linkedLoanAccountId?: string | null;
  remainingPrincipal?: number | null;
  remainingPrincipalBase?: number | null;
  remainingPrincipalAsOf?: string | null;
  loanClosingBase?: number | null;
  /** `loan` means the Restschuld is the bank statement, not the typed field. */
  aisRemoteKind?: string | null;
};

export type IlliquidLoanTipFootnote = {
  accountId: string;
  accountType: string;
  name: string;
  net: number;
  linkedLoan: boolean;
  /** `misc` keeps a linked loan on the Other line. */
  itemKind?: string | null;
};

export type IlliquidLoanTipContractInput = {
  id: string;
  loanAccountId: string;
  name: string;
  status: "active" | "paused";
  cadence: IlliquidLoanCadence;
  /** Absolute installment in portfolio base. Null when the Vertrag has no amount. */
  amount: number | null;
  paymentAccountId: string | null;
};

/**
 * Empfänger-Regel. There is no Darlehen foreign key — a rule is attached
 * only when its needle matches a Vertrag already linked to that loan.
 */
export type IlliquidLoanTipRule = {
  /** Set when the row can deep-link to Autopilot. */
  id?: string | null;
  payeeContains: string;
  displayPayee?: string | null;
  amountMin?: number | null;
  amountMax?: number | null;
  priority: number;
  flow: "income" | "expense";
};

export type IlliquidLoanTipContract = {
  id: string;
  name: string;
  status: "active" | "paused";
  cadence: IlliquidLoanCadence;
  amount: number | null;
  paymentAccountName: string | null;
  ruleLabel: string | null;
  /** Matched Autopilot rule. Null when the label has no saved row. */
  ruleId: string | null;
};

export type IlliquidLoanTipAsset = {
  id: string;
  name: string;
  yourValue: number;
  remaining: number;
  net: number;
  loanName: string | null;
  /** ISO date. Manual Restschuld only — a bank loan has no typed as-of. */
  loanAsOf: string | null;
  contracts: IlliquidLoanTipContract[];
};

export type IlliquidLoanTip = {
  assets: IlliquidLoanTipAsset[];
  /** Contributing Sachwerte of this type that the sheet does not itemize. */
  moreNet: number;
};

function finite(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value);
}

function remainingBase(loan: IlliquidLoanTipAccount): number | null {
  if (loan.aisRemoteKind === "loan") {
    return finite(loan.loanClosingBase) ? Math.abs(loan.loanClosingBase) : null;
  }
  const typed = finite(loan.remainingPrincipalBase)
    ? loan.remainingPrincipalBase
    : finite(loan.remainingPrincipal)
      ? loan.remainingPrincipal
      : null;
  return typed == null ? null : Math.abs(typed);
}

function equation(
  net: number,
  asset: IlliquidLoanTipAccount | undefined,
  loan: IlliquidLoanTipAccount | undefined,
): { yourValue: number; remaining: number } {
  const your = finite(asset?.yourValueBase) ? asset.yourValueBase : null;
  const remaining = loan ? remainingBase(loan) : null;
  if (
    your != null &&
    remaining != null &&
    Math.abs(your - remaining - net) <= EQUATION_TOLERANCE
  ) {
    return { yourValue: your, remaining };
  }
  if (remaining != null) return { yourValue: net + remaining, remaining };
  if (your != null) return { yourValue: your, remaining: your - net };
  return { yourValue: net, remaining: 0 };
}

function loanAsOf(loan: IlliquidLoanTipAccount | undefined): string | null {
  if (!loan || loan.aisRemoteKind === "loan") return null;
  const raw = loan.remainingPrincipalAsOf?.trim() ?? "";
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
}

function ruleMatchForContract(
  name: string,
  amount: number | null,
  rules: readonly IlliquidLoanTipRule[],
): { id: string | null; label: string } | null {
  const ranked = [...rules].sort((a, b) => b.priority - a.priority);
  for (const rule of ranked) {
    if (rule.flow !== "expense") continue;
    const needle = normalizePayeeNeedle(rule.payeeContains);
    if (needle.length < 4 || isCashWithdrawalRuleNeedle(needle)) continue;
    if (!payeeMatchesRule(name, rule.payeeContains)) continue;
    const banded = rule.amountMin != null || rule.amountMax != null;
    if (
      amount != null &&
      banded &&
      !amountMatchesRule(
        Math.abs(amount),
        rule.amountMin ?? null,
        rule.amountMax ?? null,
      )
    ) {
      continue;
    }
    const display = normalizeBudgetRuleDisplayPayee(rule.displayPayee);
    const label =
      display && !display.startsWith("enc:")
        ? display
        : rule.payeeContains.trim();
    if (!label) continue;
    return { id: rule.id?.trim() || null, label };
  }
  return null;
}

/** Vertrag rows for a loan, with the paying Giro name and a matched rule. */
export function indexLoanContracts(
  accounts: readonly { id: string; name: string }[],
  contracts: readonly IlliquidLoanTipContractInput[],
  rules: readonly IlliquidLoanTipRule[],
): Map<string, IlliquidLoanTipContract[]> {
  const accountsById = new Map(accounts.map((row) => [row.id, row]));
  const contractsByLoan = new Map<string, IlliquidLoanTipContract[]>();
  for (const contract of contracts) {
    const mapped: IlliquidLoanTipContract = {
      id: contract.id,
      name: contract.name.trim(),
      status: contract.status,
      cadence: contract.cadence,
      amount: contract.amount,
      paymentAccountName: contract.paymentAccountId
        ? (accountsById.get(contract.paymentAccountId)?.name.trim() ?? null)
        : null,
      ruleLabel: null,
      ruleId: null,
    };
    const match = ruleMatchForContract(contract.name, contract.amount, rules);
    if (match) {
      mapped.ruleLabel = match.label;
      mapped.ruleId = match.id;
    }
    const list = contractsByLoan.get(contract.loanAccountId) ?? [];
    list.push(mapped);
    contractsByLoan.set(contract.loanAccountId, list);
  }
  for (const list of contractsByLoan.values()) {
    list.sort((a, b) => {
      if (a.status !== b.status) return a.status === "active" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }
  return contractsByLoan;
}

/**
 * One sheet per Sachwerte type row that contains a linked Darlehen.
 * Net is your value minus Restschuld. A Vertrag rate is listed beside that,
 * not subtracted again.
 */
export function bridgeIlliquidLoanTips(input: {
  footnotes: readonly IlliquidLoanTipFootnote[];
  accounts: readonly IlliquidLoanTipAccount[];
  contracts: readonly IlliquidLoanTipContractInput[];
  rules: readonly IlliquidLoanTipRule[];
}): Partial<Record<BridgeAccountSummaryId, IlliquidLoanTip>> {
  const accountsById = new Map(input.accounts.map((row) => [row.id, row]));
  const buckets = new Map<
    BridgeAccountSummaryId,
    {
      note: IlliquidLoanTipFootnote;
      asset: IlliquidLoanTipAccount | undefined;
      loan: IlliquidLoanTipAccount | undefined;
      loanId: string | null;
      linked: boolean;
    }[]
  >();

  for (const note of input.footnotes) {
    if (!Number.isFinite(note.net)) continue;
    const asset = accountsById.get(note.accountId);
    const loanId = asset?.linkedLoanAccountId?.trim() || null;
    const list =
      buckets.get(illiquidSummaryId(note.accountType, note.itemKind)) ?? [];
    list.push({
      note,
      asset,
      loan: loanId ? accountsById.get(loanId) : undefined,
      loanId,
      linked: Boolean(note.linkedLoan && loanId),
    });
    buckets.set(illiquidSummaryId(note.accountType, note.itemKind), list);
  }

  const contractsByLoan = indexLoanContracts(
    input.accounts,
    input.contracts,
    input.rules,
  );

  const tips: Partial<Record<BridgeAccountSummaryId, IlliquidLoanTip>> = {};
  for (const [id, rows] of buckets) {
    if (!rows.some((row) => row.linked)) continue;
    const linkedRows = rows.filter((row) => row.linked);
    const shown = new Set(linkedRows.slice(0, MAX_SHOWN_ASSETS));
    let moreNet = 0;
    for (const row of rows) {
      if (shown.has(row)) continue;
      const net = row.note.net;
      moreNet += net;
    }
    if (Math.abs(moreNet) < 0.005) moreNet = 0;
    tips[id] = {
      moreNet,
      assets: [...shown].map((row) => {
        const note = row.note;
        const net = note.net;
        const parts = equation(net, row.asset, row.loan);
        const loanName = row.loan?.name.trim() || null;
        return {
          id: note.accountId,
          name: note.name.trim() || row.asset?.name.trim() || "",
          yourValue: parts.yourValue,
          remaining: parts.remaining,
          net,
          loanName,
          loanAsOf: loanAsOf(row.loan),
          contracts: row.loanId ? (contractsByLoan.get(row.loanId) ?? []) : [],
        };
      }),
    };
  }
  return tips;
}

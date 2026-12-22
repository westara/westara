/** Kredit ↔ Darlehensvertrag ↔ Schuldenrückzahlung rule. Client-safe. */

import { normalizeBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  accountsForContractLoanPicker,
  parseContractKind,
  resolveContractKind,
} from "@/lib/captain/contracts/contracts-shared";

/** Built-in expense category. DE label is Schuldenrückzahlung. */
export const LOAN_INSTALLMENT_CATEGORY = "Debt Repayment";

export const LOAN_OBLIGATION_CHANGED_EVENT = "captain-loan-obligation-changed";

const LINKABLE_CONTRACT_STATUS = new Set(["active", "paused", "suggested"]);

export type LoanObligationAccount = {
  id: string;
  name: string;
  isActive: boolean;
  accountType: string;
  aisRemoteKind?: string | null;
};

export type LoanObligationContract = {
  id: string;
  displayName: string;
  category: string | null;
  kind: string | null;
  status: string;
  linkedLoanAccountId: string | null;
};

export type LoanObligationRule = {
  id: string;
  payeeContains: string;
  displayPayee?: string | null;
  category: string;
  linkedContractId: string | null;
};

export type LoanObligationRef = {
  id: string;
  label: string;
};

export type LoanObligationAnchorKind = "loan" | "contract" | "rule";

export type LoanObligationView = {
  loan: LoanObligationRef | null;
  contracts: LoanObligationRef[];
  rules: LoanObligationRef[];
  loanChoices: LoanObligationRef[];
  contractChoices: LoanObligationRef[];
  ruleChoices: LoanObligationRef[];
  /** Linked contracts a new rule on this Kredit can file. */
  ruleContractChoices: LoanObligationRef[];
};

export function categoryIsLoanInstallment(
  category: string | null | undefined,
): boolean {
  const raw = category?.trim() ?? "";
  if (!raw) return false;
  if (normalizeBudgetCategory(raw, "expense") === LOAN_INSTALLMENT_CATEGORY) {
    return true;
  }
  return raw.toLowerCase() === "debt repayment";
}

export function contractKindIsLoan(input: {
  category: string | null | undefined;
  kind: string | null | undefined;
}): boolean {
  return (
    resolveContractKind(input.category, parseContractKind(input.kind)) ===
    "loan"
  );
}

/** Show the links section on a rule that files a loan installment, or still has a link. */
export function ruleShowsLoanObligation(input: {
  category: string | null | undefined;
  linkedContractId?: string | null;
}): boolean {
  if (categoryIsLoanInstallment(input.category)) return true;
  return Boolean(input.linkedContractId?.trim());
}

/** Debt-repayment rules keep a contract id. Every other category clears it. */
export function resolvedRuleLinkedContractId(input: {
  category: string;
  linkedContractId?: string | null;
}): string | null {
  if (!categoryIsLoanInstallment(input.category)) return null;
  const id = input.linkedContractId?.trim() ?? "";
  return id || null;
}

export function loanObligationAccountName(name: string): string {
  return name.trim().slice(0, 128);
}

export function loanObligationContractName(name: string): string {
  return name.trim().slice(0, 200);
}

/** Rule needles are 2–64 characters. Shorter names stay blank for the captain. */
export function loanObligationRulePayee(name: string): string {
  const trimmed = name.trim().slice(0, 64);
  return trimmed.length >= 2 ? trimmed : "";
}

export function loanObligationRuleLabel(
  rule: Pick<LoanObligationRule, "payeeContains" | "displayPayee">,
): string {
  const display = rule.displayPayee?.trim() ?? "";
  return display || rule.payeeContains;
}

function byLabel(a: LoanObligationRef, b: LoanObligationRef): number {
  return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
}

function contractRef(row: LoanObligationContract): LoanObligationRef {
  return { id: row.id, label: row.displayName.trim() };
}

function ruleRef(row: LoanObligationRule): LoanObligationRef {
  return { id: row.id, label: loanObligationRuleLabel(row) };
}

function loanRef(
  accounts: readonly LoanObligationAccount[],
  loanId: string | null,
): LoanObligationRef | null {
  const id = loanId?.trim() || null;
  if (!id) return null;
  const account = accounts.find((row) => row.id === id);
  return { id, label: account?.name.trim() ?? "" };
}

export function resolveLoanObligationView(input: {
  anchor: LoanObligationAnchorKind;
  loanId: string | null;
  contractId: string | null;
  ruleId: string | null;
  accounts: readonly LoanObligationAccount[];
  contracts: readonly LoanObligationContract[];
  rules: readonly LoanObligationRule[];
}): LoanObligationView {
  const loanId = input.loanId?.trim() || null;
  const contractId = input.contractId?.trim() || null;
  const ruleId = input.ruleId?.trim() || null;

  const linkedContracts = loanId
    ? input.contracts.filter((row) => row.linkedLoanAccountId === loanId)
    : [];
  const selfContract = contractId
    ? (input.contracts.find((row) => row.id === contractId) ?? null)
    : null;
  const contractIds = new Set(
    input.anchor === "loan"
      ? linkedContracts.map((row) => row.id)
      : contractId
        ? [contractId]
        : [],
  );
  const linkedRules = input.rules.filter(
    (row) =>
      row.linkedContractId != null && contractIds.has(row.linkedContractId),
  );

  const loanChoices = accountsForContractLoanPicker(input.accounts, loanId)
    .filter((row) => row.id !== loanId)
    .map((row) => ({ id: row.id, label: row.name.trim() }))
    .sort(byLabel);

  const contractChoices = input.contracts
    .filter(
      (row) =>
        contractKindIsLoan(row) &&
        !row.linkedLoanAccountId &&
        LINKABLE_CONTRACT_STATUS.has(row.status) &&
        row.id !== contractId,
    )
    .map(contractRef)
    .sort(byLabel);

  const ruleChoices = input.rules
    .filter(
      (row) =>
        categoryIsLoanInstallment(row.category) &&
        !row.linkedContractId &&
        row.id !== ruleId,
    )
    .map(ruleRef)
    .sort(byLabel);

  const ruleContractChoices = linkedContracts.map(contractRef).sort(byLabel);

  if (input.anchor === "loan") {
    return {
      loan: null,
      contracts: linkedContracts.map(contractRef).sort(byLabel),
      rules: linkedRules.map(ruleRef).sort(byLabel),
      loanChoices: [],
      contractChoices,
      ruleChoices,
      ruleContractChoices,
    };
  }

  if (input.anchor === "contract") {
    return {
      loan: loanRef(input.accounts, loanId),
      contracts: [],
      rules: linkedRules.map(ruleRef).sort(byLabel),
      loanChoices,
      contractChoices: [],
      ruleChoices,
      ruleContractChoices: [],
    };
  }

  const ruleContract = selfContract ? [contractRef(selfContract)] : [];
  const ruleLoanId = selfContract?.linkedLoanAccountId ?? loanId;
  return {
    loan: loanRef(input.accounts, ruleLoanId),
    contracts: ruleContract,
    rules: [],
    loanChoices: accountsForContractLoanPicker(input.accounts, ruleLoanId)
      .filter((row) => row.id !== ruleLoanId)
      .map((row) => ({ id: row.id, label: row.name.trim() }))
      .sort(byLabel),
    contractChoices,
    ruleChoices: [],
    ruleContractChoices: [],
  };
}

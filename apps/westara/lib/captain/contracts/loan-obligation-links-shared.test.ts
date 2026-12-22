import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  categoryIsLoanInstallment,
  type LoanObligationAccount,
  type LoanObligationContract,
  type LoanObligationRule,
  loanObligationRulePayee,
  resolvedRuleLinkedContractId,
  resolveLoanObligationView,
  ruleShowsLoanObligation,
} from "@/lib/captain/contracts/loan-obligation-links-shared";

const loan: LoanObligationAccount = {
  id: "loan-1",
  name: "Darlehen B",
  isActive: true,
  accountType: "loan",
};

const giro: LoanObligationAccount = {
  id: "giro-1",
  name: "Giro",
  isActive: true,
  accountType: "bank_cash",
};

const contract: LoanObligationContract = {
  id: "contract-1",
  displayName: "Rate B",
  category: "Debt Repayment",
  kind: "loan",
  status: "active",
  linkedLoanAccountId: "loan-1",
};

const looseContract: LoanObligationContract = {
  id: "contract-2",
  displayName: "Rate ohne Kredit",
  category: "Debt Repayment",
  kind: null,
  status: "active",
  linkedLoanAccountId: null,
};

const rent: LoanObligationContract = {
  id: "contract-rent",
  displayName: "Miete",
  category: "Rent",
  kind: "rent",
  status: "active",
  linkedLoanAccountId: null,
};

const rule: LoanObligationRule = {
  id: "rule-1",
  payeeContains: "rate b",
  displayPayee: "Rate B",
  category: "Debt Repayment",
  linkedContractId: "contract-1",
};

const looseRule: LoanObligationRule = {
  id: "rule-2",
  payeeContains: "bank",
  category: "Debt Repayment",
  linkedContractId: null,
};

const groceryRule: LoanObligationRule = {
  id: "rule-3",
  payeeContains: "aldi",
  category: "Groceries",
  linkedContractId: null,
};

describe("loan obligation links", () => {
  it("treats Schuldenrückzahlung as the loan installment category", () => {
    expect(categoryIsLoanInstallment("Debt Repayment")).toBe(true);
    expect(categoryIsLoanInstallment("debt repayment")).toBe(true);
    expect(categoryIsLoanInstallment("Rent")).toBe(false);
    expect(ruleShowsLoanObligation({ category: "Groceries" })).toBe(false);
    expect(
      ruleShowsLoanObligation({
        category: "Groceries",
        linkedContractId: "contract-1",
      }),
    ).toBe(true);
  });

  it("clears a rule link when the category leaves Schuldenrückzahlung", () => {
    expect(
      resolvedRuleLinkedContractId({
        category: "Debt Repayment",
        linkedContractId: "contract-1",
      }),
    ).toBe("contract-1");
    expect(
      resolvedRuleLinkedContractId({
        category: "Groceries",
        linkedContractId: "contract-1",
      }),
    ).toBeNull();
  });

  it("keeps a short payee blank so the rule form stays editable", () => {
    expect(loanObligationRulePayee("A")).toBe("");
    expect(loanObligationRulePayee("Darlehen B")).toBe("Darlehen B");
  });

  it("from a Kredit, offers the missing contract and rule", () => {
    const view = resolveLoanObligationView({
      anchor: "loan",
      loanId: loan.id,
      contractId: null,
      ruleId: null,
      accounts: [loan, giro],
      contracts: [looseContract, rent],
      rules: [looseRule, groceryRule],
    });
    expect(view.contracts).toEqual([]);
    expect(view.rules).toEqual([]);
    expect(view.contractChoices.map((row) => row.id)).toEqual(["contract-2"]);
    expect(view.ruleChoices.map((row) => row.id)).toEqual(["rule-2"]);
    expect(view.loanChoices).toEqual([]);
  });

  it("from a Kredit, lists the contract and the rule already attached", () => {
    const view = resolveLoanObligationView({
      anchor: "loan",
      loanId: loan.id,
      contractId: null,
      ruleId: null,
      accounts: [loan],
      contracts: [contract, looseContract],
      rules: [rule, looseRule],
    });
    expect(view.contracts.map((row) => row.id)).toEqual(["contract-1"]);
    expect(view.rules.map((row) => row.label)).toEqual(["Rate B"]);
    expect(view.contractChoices.map((row) => row.id)).toEqual(["contract-2"]);
    expect(view.ruleContractChoices.map((row) => row.id)).toEqual([
      "contract-1",
    ]);
  });

  it("from a contract, shows its Kredit and unlinked rules", () => {
    const view = resolveLoanObligationView({
      anchor: "contract",
      loanId: "loan-1",
      contractId: "contract-1",
      ruleId: null,
      accounts: [loan, giro],
      contracts: [contract],
      rules: [rule, looseRule, groceryRule],
    });
    expect(view.loan).toEqual({ id: "loan-1", label: "Darlehen B" });
    expect(view.rules.map((row) => row.id)).toEqual(["rule-1"]);
    expect(view.ruleChoices.map((row) => row.id)).toEqual(["rule-2"]);
    expect(view.loanChoices.map((row) => row.id)).toEqual([]);
    expect(view.contracts).toEqual([]);
  });

  it("from a rule, shows the contract and the Kredit on that contract", () => {
    const view = resolveLoanObligationView({
      anchor: "rule",
      loanId: null,
      contractId: "contract-1",
      ruleId: "rule-1",
      accounts: [loan, giro],
      contracts: [contract, looseContract, rent],
      rules: [rule, looseRule],
    });
    expect(view.contracts.map((row) => row.id)).toEqual(["contract-1"]);
    expect(view.loan).toEqual({ id: "loan-1", label: "Darlehen B" });
    expect(view.contractChoices.map((row) => row.id)).toEqual(["contract-2"]);
    expect(view.rules).toEqual([]);
    expect(view.ruleChoices).toEqual([]);
  });

  it("mounts one links section on the Kredit, the contract, and the rule", () => {
    const layout = readFileSync(
      path.join(process.cwd(), "app/(captain)/layout.tsx"),
      "utf8",
    );
    expect(layout).toContain("LoanObligationHost");
    for (const file of [
      "components/captain/accounts/account-detail-sheet.tsx",
      "components/captain/contracts/budget-contracts-form-sheet.tsx",
      "components/captain/budget/budget-rule-form-sheet.tsx",
    ]) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source).toContain("LoanObligationLinks");
    }
  });
});

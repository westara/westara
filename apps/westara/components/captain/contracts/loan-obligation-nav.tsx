"use client";

import { createContext, type ReactNode, useContext } from "react";

export type LoanObligationDraft =
  | {
      kind: "create-loan";
      name: string;
      /** Saved Darlehensvertrag that should point at the new Kredit. */
      contractId: string | null;
      /** Opens the contract sheet after the Kredit is saved. */
      followUpContract: {
        name: string;
        amount: number | null;
        attachRuleId: string | null;
        onCreated?: (contractId: string) => void;
      } | null;
      onCreated?: (accountId: string) => void;
    }
  | { kind: "open-loan"; accountId: string }
  | {
      kind: "create-contract";
      displayName: string;
      linkedLoanAccountId: string | null;
      lastAmount: number | null;
      attachRuleId: string | null;
      /** After save, open a Schuldenrückzahlung rule for the new contract. */
      thenRule: boolean;
      onCreated?: (contractId: string) => void;
    }
  | { kind: "open-contract"; contractId: string }
  | {
      kind: "create-rule";
      payee: string;
      linkedContractId: string;
      amount: number | null;
    }
  | { kind: "open-rule"; ruleId: string };

type LoanObligationNavValue = {
  openDraft: (draft: LoanObligationDraft) => void;
};

const LoanObligationNavContext = createContext<LoanObligationNavValue | null>(
  null,
);

export function LoanObligationNavProvider({
  value,
  children,
}: {
  value: LoanObligationNavValue;
  children: ReactNode;
}) {
  return (
    <LoanObligationNavContext.Provider value={value}>
      {children}
    </LoanObligationNavContext.Provider>
  );
}

export function useLoanObligationNav(): LoanObligationNavValue {
  return (
    useContext(LoanObligationNavContext) ?? {
      openDraft: () => {},
    }
  );
}

"use client";

import { useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useState } from "react";

import {
  CashCreatedSheet,
  type CashCreatedWallet,
} from "@/components/captain/cash/cash-created-sheet";
import { accountListIsPortemonnaie } from "@/lib/captain/accounts/account-type-mark-shared";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";

/** Confirms a new account when it is the Portemonnaie. Others keep the toast. */
export function useCashCreatedSheet(onChanged: () => Promise<void> | void): {
  confirmWallet: (account: {
    id: string;
    accountType?: string | null;
    isPortemonnaie?: boolean | null;
  }) => void;
  walletSheet: ReactNode;
} {
  const person = useSearchParams()?.get(HOUSEHOLD_PERSON_QUERY) ?? null;
  const [created, setCreated] = useState<CashCreatedWallet | null>(null);
  const confirmWallet = useCallback(
    (
      account: Parameters<typeof accountListIsPortemonnaie>[0] & { id: string },
    ) => {
      if (accountListIsPortemonnaie(account)) {
        setCreated({ accountId: account.id, undo: null });
      }
    },
    [],
  );
  return {
    confirmWallet,
    walletSheet: created ? (
      <CashCreatedSheet
        created={created}
        person={person}
        onOpenChange={(open) => {
          if (!open) setCreated(null);
        }}
        onChanged={onChanged}
      />
    ) : null,
  };
}

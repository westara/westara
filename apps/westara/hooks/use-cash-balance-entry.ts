"use client";

/**
 * One typed account balance: the field value, its error and the save.
 * Used where a bank account has bookings but nobody knows what is on it.
 */

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { applyBankImportFleetCashSnapshot } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import { parseSignedGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

export type CashBalanceEntryTarget = {
  accountId: string;
  /** Day the figure is for (ISO). */
  asOfDate: string;
};

export type CashBalanceEntrySaved = CashBalanceEntryTarget & {
  amount: number;
  message?: string;
};

export function useCashBalanceEntry(
  onSaved: (saved: CashBalanceEntrySaved) => void | Promise<void>,
) {
  const t = useTranslations("accounts.balance");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const valueRef = useRef("");

  const change = (next: string) => {
    const prevAmount = parseSignedGermanMoneyInput(valueRef.current);
    const nextAmount = parseSignedGermanMoneyInput(next);
    valueRef.current = next;
    setValue(next);
    // Tidying "4200" to "4200,00" keeps a failed save in view.
    if (prevAmount == null || nextAmount !== prevAmount) setError(null);
  };

  const reset = (initial = "") => {
    valueRef.current = initial;
    setValue(initial);
    setError(null);
  };

  const submit = async (target: CashBalanceEntryTarget) => {
    if (busy) return;
    const amount = parseSignedGermanMoneyInput(value);
    if (amount == null) {
      setError(t("invalid"));
      return;
    }
    await withBusy(setBusy, async () => {
      const res = await applyBankImportFleetCashSnapshot({
        accountId: target.accountId,
        balanceEur: amount,
        asOfDate: target.asOfDate,
        notesKind: "snapshot",
        fallbackError: t("saveFailed"),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await onSaved({ ...target, amount, message: res.message });
    });
  };

  return { value, change, reset, error, busy, submit };
}

export type CashBalanceEntry = ReturnType<typeof useCashBalanceEntry>;

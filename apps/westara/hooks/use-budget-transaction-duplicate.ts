"use client";

import { useEffect, useState } from "react";
import { localTodayIso } from "@/components/captain/budget/budget-transaction-mini-sheet-state";

/**
 * Duplicate mode for the booking mini-sheet. The copy starts today (not on
 * the original's date), and focus moves to the amount field because the
 * Duplicate button unmounts — keyboard and screen-reader users stay in the form.
 */
export function useBudgetTransactionDuplicate(
  formId: string,
  setDate: (value: string) => void,
) {
  const [duplicating, setDuplicating] = useState(false);
  useEffect(() => {
    if (duplicating) document.getElementById(`${formId}-amount`)?.focus();
  }, [duplicating, formId]);
  const startDuplicate = () => {
    setDate(localTodayIso());
    setDuplicating(true);
  };
  return { duplicating, startDuplicate };
}

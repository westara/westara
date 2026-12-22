"use client";

import { useQueryClient } from "@tanstack/react-query";

import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import { LOAN_OBLIGATION_CHANGED_EVENT } from "@/lib/captain/contracts/loan-obligation-links-shared";

export function publishLoanObligationChange(
  queryClient: ReturnType<typeof useQueryClient>,
): void {
  void queryClient.invalidateQueries({ queryKey: ["loan-obligation-graph"] });
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(LOAN_OBLIGATION_CHANGED_EVENT));
  dispatchAccountsRowsRefresh();
}

export function usePublishLoanObligationChange(): () => void {
  const queryClient = useQueryClient();
  return () => publishLoanObligationChange(queryClient);
}

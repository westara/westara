import type { ContractWindowStatus } from "@/lib/billing/contract-request-shared";

/** Billing settings: withdrawal-window hint (informational, never a gate). */
export type ContractWindowSnapshot = {
  hasPaidContract: boolean;
  status: ContractWindowStatus;
  /** Default 14-day end (the real period can run longer). */
  endsAt: string | null;
};

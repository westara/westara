/**
 * One-shot “this payee is a contract” offer after Actuals flag.
 * Not an Autopilot Then — attach matching bookings on that person's book.
 */

import { cleanPayeeCore } from "@/lib/captain/budget/budget-rules-shared";

export type ContractLearnOnEditOffer = {
  payeeContains: string;
  matchingUnlinkedCount: number;
};

/** SessionStorage key — one toast per cleaned payee per browser session. */
export function contractLearnOnEditSessionKey(payeeContains: string): string {
  return `captain.contracts.learn-on-edit.${payeeContains.trim().toLowerCase()}`;
}

export function wasContractLearnOnEditOfferedThisSession(key: string): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markContractLearnOnEditOfferedThisSession(key: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // private mode / quota
  }
}

export function buildContractLearnOnEditOffer(input: {
  payee: string;
  matchingUnlinkedCount: number;
}): ContractLearnOnEditOffer | null {
  if (input.matchingUnlinkedCount < 1) return null;
  const payeeContains = cleanPayeeCore(input.payee) || input.payee.trim();
  if (payeeContains.length < 2) return null;
  return {
    payeeContains,
    matchingUnlinkedCount: input.matchingUnlinkedCount,
  };
}

/** Free keeps two open receivables. Trial, Solo, Family, and Sovereign do not. */

export const FREE_OPEN_RECEIVABLES = 2;

export function openReceivablesLimit(input: {
  planId: string;
  billingMode?: string | null;
}): number | null {
  if (input.planId === "saas_free" && input.billingMode !== "trial") {
    return FREE_OPEN_RECEIVABLES;
  }
  return null;
}

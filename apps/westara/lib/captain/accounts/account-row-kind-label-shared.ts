import { accountListIsPortemonnaie } from "@/lib/captain/accounts/accounts-settings-shared";

/** Konten type word that replaces Bargeld. Land and misc stay in the list. */
export function accountRowKindLabel(row: {
  accountType?: string | null;
  aisRemoteKind?: string | null;
  isPortemonnaie?: boolean | null;
}): "portemonnaie" | "savings" | "bausparen" | null {
  if (accountListIsPortemonnaie(row)) return "portemonnaie";
  if (row.accountType !== "bank_cash") return null;
  const kind = row.aisRemoteKind?.trim().toLowerCase() ?? "";
  if (kind === "savings") return "savings";
  if (kind === "bausparen") return "bausparen";
  return null;
}

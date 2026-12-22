import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";

/**
 * Designated Portemonnaie is still `bank_cash`. The Konten list names it
 * Portemonnaie so it does not scan as another Giro.
 */
export function accountListIsPortemonnaie(row: {
  accountType?: string | null;
  isPortemonnaie?: boolean | null;
}): boolean {
  return row.accountType === "bank_cash" && row.isPortemonnaie === true;
}

/** Open-Banking card shell (Kreditkarte). New rows are `credit_card`; legacy rows may still be `bank_cash`. */
export function isCardAccount(input: {
  aisRemoteKind?: string | null;
}): boolean {
  return input.aisRemoteKind?.trim().toLowerCase() === "card";
}

/** Leading list mark — cash / depot / chain / illiquid / fallback. */
export type AccountTypeMarkKind =
  | "cash"
  | "cashOnHand"
  | "card"
  | "portfolio"
  /** Depot marked as an end value, not a trade book. */
  | "statement"
  | "btc"
  | "illiquid"
  | "land"
  | "vehicle"
  | "valuable"
  | "misc"
  | "loan"
  | "membership"
  | "other";

export function isStatementBookDepot(account: {
  accountType?: string | null;
  statementBook?: boolean | null;
}): boolean {
  return (
    account.accountType === "bank_portfolio" && account.statementBook === true
  );
}

export function accountTypeMarkKind(
  type: string | null | undefined,
  options?: { cashOnHand?: boolean; card?: boolean; statementBook?: boolean },
): AccountTypeMarkKind {
  if (type === "credit_card") return "card";
  if (type === "bank_cash") {
    if (options?.card) return "card";
    return options?.cashOnHand ? "cashOnHand" : "cash";
  }
  if (type === "bank_portfolio") {
    return options?.statementBook ? "statement" : "portfolio";
  }
  if (type === "btc_wallet" || type === "btc_exchange") return "btc";
  if (type === "land") return "land";
  if (type === "vehicle") return "vehicle";
  if (type === "valuable") return "valuable";
  if (type === "misc") return "misc";
  if (type === "loan" || type === "receivable") return "loan";
  if (type === "membership") return "membership";
  if (isIlliquidAccountType(type)) return "illiquid";
  return "other";
}

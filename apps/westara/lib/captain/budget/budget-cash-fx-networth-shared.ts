/**
 * Portemonnaie S4-c (D4): manual non-EUR cash wallets are shown
 * dimmed and never counted in net worth or the Konten total. Pure.
 */

export type FxWalletCandidate = {
  id: string;
  accountType?: string | null;
  nativeCurrency?: string | null;
  connectionStatus?: string | null;
  isActive?: boolean | null;
  hasBankLink: boolean;
  /** accounts.is_portemonnaie (the member's Portemonnaie). */
  isPortemonnaie?: boolean | null;
  /** Target of a cash_wallet_links row. */
  isLinkedWallet?: boolean;
};

/**
 * A real Portemonnaie (is_portemonnaie or wallet-linked), manual, non-EUR.
 * Any other hand-kept non-EUR bank_cash (Sparkonto, Giro, card) stays in net
 * worth.
 */
export function isFxCashWallet(account: FxWalletCandidate): boolean {
  if (!account.isPortemonnaie && !account.isLinkedWallet) return false;
  if (account.accountType !== "bank_cash") return false;
  if (account.hasBankLink) return false;
  const connection = account.connectionStatus?.trim();
  if (connection === "connected" || connection === "error") return false;
  const currency = account.nativeCurrency?.trim().toUpperCase() || "EUR";
  return currency !== "EUR";
}

/** Flag off: the very same array (main unchanged). */
export function withoutFxCashWalletRows<T extends { accountId: string }>(
  rows: T[],
  excludedAccountIds: ReadonlySet<string>,
  enabled: boolean,
): T[] {
  if (!enabled || excludedAccountIds.size === 0) return rows;
  return rows.filter((row) => !excludedAccountIds.has(row.accountId));
}

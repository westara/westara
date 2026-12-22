/**
 * Public rows for `get_cash_wallets`.
 *
 * Portemonnaie / Bargeld only: a flagged cash wallet, a linked EUR wallet,
 * or a manual non-EUR Portemonnaie. A Giro, a savings book, and open banking
 * stay out — those balances are bank money, not Bargeld.
 *
 * Own and joint accounts the token holder may see. Partner-private wallets
 * stay out. The row is the balance, currency, ownership and last activity.
 * Notes, receipts and booking lines are not fields on this row.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import { isFxCashWallet } from "@/lib/captain/budget/budget-cash-fx-networth-shared";
import {
  isBankBookAccountName,
  isDesignatedPortemonnaie,
  isOpenBankingCashAccount,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  mcpTextHitsArt9,
  mcpUnreadableBookField,
  roundMcpAmount,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpHouseholdAccountVisible,
} from "@/lib/captain/mcp/mcp-data-filters";
import { normalizeAccountAttribution } from "@/lib/household/attribution-shared";

/** Name used when the stored title would reveal a special category or did not decrypt. */
export const MCP_CASH_WALLET_MASKED_NAME = "Cash wallet";

const NAME_MAX = 80;

export type McpCashWalletOwnership = "own" | "joint";

/** One cash wallet before the public projection. */
export type McpCashWalletSource = {
  id: string;
  userId: string;
  householdId: string | null;
  /** Decrypted account name. */
  name: string;
  /** Name as stored, so a sealed field can fail closed. */
  rawName?: string | null;
  attribution: string;
  accountType: string | null;
  connectionStatus: string | null;
  nativeCurrency: string | null;
  isActive: boolean;
  isPortemonnaie: boolean;
  statementBook: boolean;
  hasBankLink: boolean;
  /** Target of a `cash_wallet_links` row. */
  isLinkedWallet: boolean;
  balance: number;
  /** `YYYY-MM-DD`, or null when the wallet has no cash-ledger activity. */
  lastActivity: string | null;
};

export type McpCashWalletPublic = {
  id: string;
  name: string;
  currency: string;
  balance: number;
  ownership: McpCashWalletOwnership;
  lastActivity: string | null;
};

/**
 * True for the wallets the Bargeld card lists.
 * Statement books (Fonds) and bank books are not cash wallets.
 */
export function isMcpCashWalletAccount(
  account: Pick<
    McpCashWalletSource,
    | "id"
    | "name"
    | "accountType"
    | "connectionStatus"
    | "nativeCurrency"
    | "isActive"
    | "isPortemonnaie"
    | "statementBook"
    | "hasBankLink"
    | "isLinkedWallet"
  >,
): boolean {
  if (account.statementBook) return false;
  if (account.isActive === false) return false;
  if (account.accountType !== "bank_cash") return false;
  const shape = {
    id: account.id,
    name: account.name,
    accountType: account.accountType,
    isActive: account.isActive,
    hasBankLink: account.hasBankLink,
    connectionStatus: account.connectionStatus,
    nativeCurrency: account.nativeCurrency,
    isPortemonnaie: account.isPortemonnaie,
  };
  if (isDesignatedPortemonnaie(shape)) return true;
  if (
    isFxCashWallet({
      ...shape,
      isLinkedWallet: account.isLinkedWallet,
    })
  ) {
    return true;
  }
  if (!account.isLinkedWallet) return false;
  if (isOpenBankingCashAccount(shape)) return false;
  if (isBankBookAccountName(account.name)) return false;
  const currency = account.nativeCurrency?.trim().toUpperCase() || "EUR";
  return currency === "EUR";
}

export function mcpCashWalletOwnership(
  attribution: string | null | undefined,
): McpCashWalletOwnership {
  return normalizeAccountAttribution(attribution) === "joint" ? "joint" : "own";
}

function publicCurrency(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() || "EUR";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function publicActivity(value: string | null): string | null {
  if (!value) return null;
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/**
 * Wallet title. An Art. 9 hit stays masked unless this token's consent is
 * on and the wallet is the holder's own (mine or unassigned). Joint stays
 * masked. A sealed name that did not decrypt is masked.
 */
export function mcpCashWalletPublicName(input: {
  name: string;
  rawName?: string | null;
  userId: string;
  actorUserId: string;
  attribution: string;
  unmaskOwn: boolean;
}): string {
  if (mcpUnreadableBookField(input.rawName, input.name)) {
    return MCP_CASH_WALLET_MASKED_NAME;
  }
  const cleaned = redactIbanLikeTokens(input.name)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  if (!cleaned) return MCP_CASH_WALLET_MASKED_NAME;
  if (!mcpTextHitsArt9(cleaned)) return cleaned;
  const attribution = normalizeAccountAttribution(input.attribution);
  const own =
    input.userId === input.actorUserId &&
    (attribution === "mine" || attribution === "unassigned");
  if (input.unmaskOwn && own) return cleaned;
  return MCP_CASH_WALLET_MASKED_NAME;
}

function compareWallets(
  a: McpCashWalletPublic,
  b: McpCashWalletPublic,
): number {
  if (a.ownership !== b.ownership) return a.ownership === "own" ? -1 : 1;
  const byName = a.name.localeCompare(b.name);
  if (byName !== 0) return byName;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Visible Portemonnaie rows. Partner-private and bank books are dropped.
 * The cap counts shown wallets.
 */
export function projectMcpCashWallets(input: {
  scope: McpHouseholdBookingScope;
  wallets: readonly McpCashWalletSource[];
  unmaskOwn?: boolean;
  limit: number;
}): { wallets: McpCashWalletPublic[]; truncated: boolean; total: number } {
  const unmaskOwn = input.unmaskOwn === true;
  const shown: McpCashWalletPublic[] = [];
  for (const wallet of input.wallets) {
    if (!isMcpCashWalletAccount(wallet)) continue;
    if (
      !mcpHouseholdAccountVisible(
        {
          id: wallet.id,
          userId: wallet.userId,
          householdId: wallet.householdId,
          attribution: wallet.attribution,
          connectionStatus: wallet.connectionStatus,
        },
        input.scope,
      )
    ) {
      continue;
    }
    shown.push({
      id: wallet.id,
      name: mcpCashWalletPublicName({
        name: wallet.name,
        rawName: wallet.rawName,
        userId: wallet.userId,
        actorUserId: input.scope.actorUserId,
        attribution: wallet.attribution,
        unmaskOwn,
      }),
      currency: publicCurrency(wallet.nativeCurrency),
      balance: roundMcpAmount(wallet.balance),
      ownership: mcpCashWalletOwnership(wallet.attribution),
      lastActivity: publicActivity(wallet.lastActivity),
    });
  }
  shown.sort(compareWallets);
  const total = shown.length;
  const limit = Math.max(0, input.limit);
  if (total <= limit) {
    return { wallets: shown, truncated: false, total };
  }
  return { wallets: shown.slice(0, limit), truncated: true, total };
}

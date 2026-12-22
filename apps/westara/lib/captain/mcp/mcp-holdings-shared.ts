/**
 * Public rows for `list_holdings`.
 *
 * Finanzwerte positions the Fleet page shows: a depot, a manual book, or a
 * read-key book, including Bitcoin the app already lists. Own and joint
 * only. Partner-private accounts stay out.
 *
 * A statement book (Fonds) is not a row. Sachwerte account types are not
 * rows. A Portemonnaie stays on `get_cash_wallets`. Notes are not a field.
 *
 * A name that would reveal a special category is replaced. Quantity and
 * the home-currency value stay. Joint names stay replaced.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
import {
  mcpTextHitsArt9,
  mcpUnreadableBookField,
  roundMcpAmount,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import { isMcpCashWalletAccount } from "@/lib/captain/mcp/mcp-cash-wallets-shared";
import {
  type McpHouseholdBookingScope,
  mcpHouseholdAccountVisible,
} from "@/lib/captain/mcp/mcp-data-filters";
import { isHoldingPriceUnavailable } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { computePriceFeedStatus } from "@/lib/captain/pricing/instrument-feed-status-shared";
import type { PriceFeedStatus } from "@/lib/captain/pricing/instrument-identity-shared";
import { normalizeAccountAttribution } from "@/lib/household/attribution-shared";

/** Name used when the stored title would reveal a special category or did not decrypt. */
export const MCP_HOLDING_MASKED_NAME = "Holding";

/** Symbol used when the stored symbol itself would reveal a special category. */
export const MCP_HOLDING_MASKED_SYMBOL = "HOLDING";

const NAME_MAX = 80;
const SYMBOL_MAX = 32;

/** How the position is kept. Read key wins over a depot link. */
export type McpHoldingSource = "manual" | "read_key" | "depot";

export type McpHoldingOwnership = "own" | "joint";

/** Last price word the Fleet page can show. Cash has none. */
export type McpHoldingPriceStatus = Exclude<PriceFeedStatus, "na">;

const ILLIQUID_ACCOUNT_TYPES = new Set([
  "home",
  "property",
  "vehicle",
  "valuable",
]);

const NON_POSITION_ACCOUNT_TYPES = new Set([
  "credit_card",
  "loan",
  "membership",
  "receivable",
]);

const POSITION_ACCOUNT_TYPES = new Set([
  "bank_portfolio",
  "btc_wallet",
  "btc_exchange",
  "other",
  "bank_cash",
]);

/** One Finanzwerte position before the public projection. */
export type McpHoldingSourceRow = {
  id: string;
  userId: string;
  householdId: string | null;
  accountId: string;
  /** Decrypted or stored position title. */
  name: string | null;
  /** Title as stored, so a sealed field can fail closed. */
  rawName?: string | null;
  symbol: string;
  accountName: string;
  accountType: string | null;
  attribution: string;
  connectionStatus: string | null;
  nativeCurrency: string | null;
  isActive: boolean;
  isPortemonnaie: boolean;
  statementBook: boolean;
  /** `user_instruments.quote_mode`. Market when the instrument row is absent. */
  quoteMode: "market" | "statement";
  hasBankLink: boolean;
  /** Target of a `cash_wallet_links` row. */
  isLinkedWallet: boolean;
  /** eToro read key or IBKR flex on this account. */
  hasReadKey: boolean;
  /** Bank or broker depot link that is not only a read key. */
  hasDepotLink: boolean;
  /** Active eToro read key. Used only to match the Fleet price word. */
  etoroConnected: boolean;
  assetClass: string;
  quantity: number;
  /** Home-currency value the portfolio summary would show. Null when unknown. */
  value: number | null;
  /** Home currency of that value. */
  currency: string;
  hasInstrument: boolean;
  pricingTicker: string | null;
  instrumentIsin: string | null;
  instrumentCoingeckoId: string | null;
  institutionName: string | null;
  lastPrice: number | null;
  priceUpdatedAt: string | Date | null;
};

/** Public Bitcoin label for MCP. Never returns the forbidden asterisk spelling. */
export function mcpHoldingDisplayName(symbol: string): string | null {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;
  if (normalized === "BTCB2") return "Bitcoin XBT";
  if (
    normalized === "BTC" ||
    normalized === "XBT" ||
    normalized === "BITCOIN"
  ) {
    return "Bitcoin BTC";
  }
  return null;
}

export type McpHoldingPublic = {
  id: string;
  symbol: string;
  /** Bitcoin BTC / Bitcoin XBT when the book symbol maps; otherwise null. */
  displayName: string | null;
  name: string | null;
  quantity: number;
  value: number | null;
  currency: string;
  source: McpHoldingSource;
  ownership: McpHoldingOwnership;
  priceStatus: McpHoldingPriceStatus | null;
};

export function mcpHoldingSourceKind(input: {
  hasReadKey: boolean;
  hasDepotLink: boolean;
}): McpHoldingSource {
  if (input.hasReadKey) return "read_key";
  if (input.hasDepotLink) return "depot";
  return "manual";
}

export function mcpHoldingOwnership(
  attribution: string | null | undefined,
): McpHoldingOwnership {
  return normalizeAccountAttribution(attribution) === "joint" ? "joint" : "own";
}

/**
 * True for a position the Finanzwerte list can show.
 * Fonds, Sachwerte, loans, and a Portemonnaie are not holdings here.
 * Broker cash on a read-key or depot account stays, because the Fleet
 * cash sleeve shows it. A plain Giro does not.
 */
export function isMcpHoldingAccount(
  row: Pick<
    McpHoldingSourceRow,
    | "id"
    | "accountId"
    | "accountName"
    | "accountType"
    | "connectionStatus"
    | "nativeCurrency"
    | "isActive"
    | "isPortemonnaie"
    | "statementBook"
    | "quoteMode"
    | "hasBankLink"
    | "isLinkedWallet"
    | "hasReadKey"
    | "hasDepotLink"
    | "quantity"
  >,
): boolean {
  if (row.isActive === false) return false;
  if (row.statementBook) return false;
  if (row.quoteMode === "statement") return false;
  if (Math.abs(row.quantity) <= POSITION_QTY_EPSILON) return false;
  const accountType = row.accountType ?? "";
  if (ILLIQUID_ACCOUNT_TYPES.has(accountType)) return false;
  if (NON_POSITION_ACCOUNT_TYPES.has(accountType)) return false;
  if (!POSITION_ACCOUNT_TYPES.has(accountType)) return false;
  if (
    isMcpCashWalletAccount({
      id: row.accountId,
      name: row.accountName,
      accountType: row.accountType,
      connectionStatus: row.connectionStatus,
      nativeCurrency: row.nativeCurrency,
      isActive: row.isActive,
      isPortemonnaie: row.isPortemonnaie,
      statementBook: row.statementBook,
      hasBankLink: row.hasBankLink,
      isLinkedWallet: row.isLinkedWallet,
    })
  ) {
    return false;
  }
  if (accountType === "bank_cash" && !row.hasReadKey && !row.hasDepotLink) {
    return false;
  }
  return true;
}

function publicCurrency(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() || "EUR";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e8) / 1e8;
}

/**
 * Position title. An Art. 9 hit stays masked unless this token's consent
 * is on and the account is the holder's own. Joint stays masked.
 */
export function mcpHoldingPublicName(input: {
  name: string | null;
  rawName?: string | null;
  userId: string;
  actorUserId: string;
  attribution: string;
  unmaskOwn: boolean;
}): string | null {
  const raw = input.rawName ?? input.name;
  if (mcpUnreadableBookField(raw, input.name)) return MCP_HOLDING_MASKED_NAME;
  const cleaned = redactIbanLikeTokens(input.name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  if (!cleaned) return null;
  if (!mcpTextHitsArt9(cleaned)) return cleaned;
  const attribution = normalizeAccountAttribution(input.attribution);
  const own =
    input.userId === input.actorUserId &&
    (attribution === "mine" || attribution === "unassigned");
  if (input.unmaskOwn && own) return cleaned;
  return MCP_HOLDING_MASKED_NAME;
}

export function mcpHoldingPublicSymbol(input: {
  symbol: string;
  userId: string;
  actorUserId: string;
  attribution: string;
  unmaskOwn: boolean;
}): string | null {
  const cleaned = redactIbanLikeTokens(input.symbol)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SYMBOL_MAX);
  if (!cleaned) return null;
  if (!mcpTextHitsArt9(cleaned)) return cleaned;
  const attribution = normalizeAccountAttribution(input.attribution);
  const own =
    input.userId === input.actorUserId &&
    (attribution === "mine" || attribution === "unassigned");
  if (input.unmaskOwn && own) return cleaned;
  return MCP_HOLDING_MASKED_SYMBOL;
}

/** Fleet price word, or null when the app has no quote status (cash). */
export function mcpHoldingPriceStatus(
  row: Pick<
    McpHoldingSourceRow,
    | "assetClass"
    | "symbol"
    | "accountType"
    | "accountName"
    | "institutionName"
    | "hasInstrument"
    | "pricingTicker"
    | "instrumentIsin"
    | "instrumentCoingeckoId"
    | "etoroConnected"
    | "lastPrice"
    | "priceUpdatedAt"
    | "quoteMode"
  >,
): McpHoldingPriceStatus | null {
  if (row.quoteMode === "statement") return null;
  const unavailable = isHoldingPriceUnavailable({
    symbol: row.symbol,
    assetClass: row.assetClass,
    accountType: row.accountType,
    accountName: row.accountName,
    institutionName: row.institutionName,
    instrumentCoingeckoId: row.instrumentCoingeckoId,
    instrumentIsin: row.instrumentIsin,
    pricingTicker: row.pricingTicker,
    etoroConnected: row.etoroConnected,
  });
  if (unavailable) return "unresolved";
  const status = computePriceFeedStatus({
    assetClass: row.assetClass,
    hasInstrument: row.hasInstrument,
    priceUpdatedAt: row.priceUpdatedAt,
    lastPrice: row.lastPrice,
    pricingTicker: row.pricingTicker,
  });
  if (status === "na") return null;
  return status;
}

function compareHoldings(a: McpHoldingPublic, b: McpHoldingPublic): number {
  if (a.ownership !== b.ownership) return a.ownership === "own" ? -1 : 1;
  const bySymbol = a.symbol.localeCompare(b.symbol);
  if (bySymbol !== 0) return bySymbol;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Visible Finanzwerte rows. Partner-private, Fonds, and Sachwerte are
 * dropped. The cap counts shown positions.
 */
export function projectMcpHoldings(input: {
  scope: McpHouseholdBookingScope;
  holdings: readonly McpHoldingSourceRow[];
  unmaskOwn?: boolean;
  limit: number;
}): { holdings: McpHoldingPublic[]; truncated: boolean; total: number } {
  const unmaskOwn = input.unmaskOwn === true;
  const shown: McpHoldingPublic[] = [];
  for (const row of input.holdings) {
    if (!isMcpHoldingAccount(row)) continue;
    if (
      !mcpHouseholdAccountVisible(
        {
          id: row.accountId,
          userId: row.userId,
          householdId: row.householdId,
          attribution: row.attribution,
          connectionStatus: row.connectionStatus,
        },
        input.scope,
      )
    ) {
      continue;
    }
    const symbol = mcpHoldingPublicSymbol({
      symbol: row.symbol,
      userId: row.userId,
      actorUserId: input.scope.actorUserId,
      attribution: row.attribution,
      unmaskOwn,
    });
    if (!symbol) continue;
    const value =
      row.value == null || !Number.isFinite(row.value)
        ? null
        : roundMcpAmount(row.value);
    shown.push({
      id: row.id,
      symbol,
      displayName: mcpHoldingDisplayName(symbol),
      name: mcpHoldingPublicName({
        name: row.name,
        rawName: row.rawName,
        userId: row.userId,
        actorUserId: input.scope.actorUserId,
        attribution: row.attribution,
        unmaskOwn,
      }),
      quantity: roundQuantity(row.quantity),
      value,
      currency: publicCurrency(row.currency),
      source: mcpHoldingSourceKind(row),
      ownership: mcpHoldingOwnership(row.attribution),
      priceStatus: mcpHoldingPriceStatus(row),
    });
  }
  shown.sort(compareHoldings);
  const total = shown.length;
  const limit = Math.max(0, input.limit);
  if (total <= limit) {
    return { holdings: shown, truncated: false, total };
  }
  return { holdings: shown.slice(0, limit), truncated: true, total };
}

import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { computeOpenPurchaseLotsFromEvents } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import { mcpArt9ResponseNote } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import type { McpHouseholdBookingScope } from "@/lib/captain/mcp/mcp-data-filters";
import {
  type McpHoldingLotSourceRow,
  type McpHoldingLotsPositionPublic,
  mcpHoldingLotQuerySymbols,
  projectMcpHoldingLots,
} from "@/lib/captain/mcp/mcp-holding-lots-shared";
import { MCP_TOOL_ROW_CAP } from "@/lib/captain/mcp/mcp-shared";
import {
  calculatePortfolioSummary,
  type HoldingInput,
} from "@/lib/captain/portfolio/calculations";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import {
  accounts,
  etoroConnectCashAccounts,
  etoroConnectConnections,
  holdings,
  ibkrConnectConnections,
  transactions,
  userInstruments,
  wealthapiConnectConnections,
} from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";

export type McpHoldingLotsPage = {
  positions: McpHoldingLotsPositionPublic[];
  /** Home currency of costBasis / currentValue / unrealizedGain. */
  currency: string;
  note: string;
  truncated: boolean;
  total: number;
};

type McpHoldingLotsCall = {
  userId: string;
  includeArt9: boolean;
  locale?: string | null;
};

const LIVE_LINK = ["active", "error"] as const;

function art9Note(context: McpHoldingLotsCall): string {
  return mcpArt9ResponseNote({
    unmaskOwn: context.includeArt9,
    locale: context.locale,
  });
}

function emptyPage(note: string, currency: string): McpHoldingLotsPage {
  return { positions: [], currency, note, truncated: false, total: 0 };
}

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function homeCurrency(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() || "EUR";
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

/**
 * `list_holding_lots` — open purchase lots plus Unrealisiert figures.
 *
 * Same household and Art. 9 rules as `list_holdings`. Scope
 * `wealth.holdings.read` (no new consent). Lots come from the logbook under
 * FIFO; position cost basis and unrealised gain match the holdings row the
 * Fleet Unrealisiert sleeve uses.
 */
export async function mcpListHoldingLots(
  context: McpHoldingLotsCall,
): Promise<McpHoldingLotsPage> {
  const note = art9Note(context);
  const [scope, profile] = await Promise.all([
    resolveHouseholdLedgerScope(context.userId, { kind: "all" }),
    getCaptainProfile(context.userId),
  ]);
  const currency = homeCurrency(profile.baseCurrency);
  if (scope.filterUserIds.length === 0) return emptyPage(note, currency);

  const bookingScope: McpHouseholdBookingScope = {
    actorUserId: scope.actorUserId,
    householdId: scope.householdId,
    memberUserIds: scope.filterUserIds,
  };

  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({
        id: holdings.id,
        userId: holdings.userId,
        symbol: holdings.symbol,
        name: holdings.name,
        assetClass: holdings.assetClass,
        currency: holdings.currency,
        quantity: holdings.quantity,
        avgCost: holdings.avgCost,
        costBasis: holdings.costBasis,
        costBasisBase: holdings.costBasisBase,
        lastPrice: holdings.lastPrice,
        lastPriceNative: holdings.lastPriceNative,
        marketValue: holdings.marketValue,
        unrealizedPnl: holdings.unrealizedPnl,
        unrealizedPct: holdings.unrealizedPct,
        weightPct: holdings.weightPct,
        priceUpdatedAt: holdings.priceUpdatedAt,
        accountId: accounts.id,
        accountUserId: accounts.userId,
        householdId: accounts.householdId,
        accountName: accounts.name,
        accountType: accounts.accountType,
        attribution: accounts.attribution,
        connectionStatus: accounts.connectionStatus,
        nativeCurrency: accounts.nativeCurrency,
        isActive: accounts.isActive,
        isPortemonnaie: accounts.isPortemonnaie,
        statementBook: accounts.statementBook,
        institutionName: accounts.institutionName,
        quoteMode: userInstruments.quoteMode,
        pricingTicker: userInstruments.pricingTicker,
        instrumentIsin: userInstruments.isin,
        instrumentCoingeckoId: userInstruments.coingeckoId,
      })
      .from(holdings)
      .innerJoin(accounts, eq(holdings.accountId, accounts.id))
      .leftJoin(
        userInstruments,
        and(
          eq(userInstruments.userId, holdings.userId),
          eq(userInstruments.symbol, holdings.symbol),
        ),
      )
      .where(
        and(
          ledgerUserIdPredicate(holdings.userId, scope.filterUserIds),
          eq(accounts.isActive, true),
        ),
      );
    if (rows.length === 0) return emptyPage(note, currency);

    const accountIds = [...new Set(rows.map((row) => row.accountId))];
    const lotSymbols = mcpHoldingLotQuerySymbols(
      rows.map((row) => String(row.symbol ?? "")),
    );
    const [etoroRows, ibkrRows, etoroCashRows, wealthRows, linkRows, txRows] =
      await Promise.all([
        db
          .select({ accountId: etoroConnectConnections.accountId })
          .from(etoroConnectConnections)
          .where(
            and(
              ledgerUserIdPredicate(
                etoroConnectConnections.userId,
                scope.filterUserIds,
              ),
              inArray(etoroConnectConnections.accountId, accountIds),
              inArray(etoroConnectConnections.status, [...LIVE_LINK]),
            ),
          ),
        db
          .select({ accountId: ibkrConnectConnections.accountId })
          .from(ibkrConnectConnections)
          .where(
            and(
              ledgerUserIdPredicate(
                ibkrConnectConnections.userId,
                scope.filterUserIds,
              ),
              inArray(ibkrConnectConnections.accountId, accountIds),
              inArray(ibkrConnectConnections.status, [...LIVE_LINK]),
            ),
          ),
        db
          .select({ accountId: etoroConnectCashAccounts.accountId })
          .from(etoroConnectCashAccounts)
          .innerJoin(
            etoroConnectConnections,
            eq(
              etoroConnectConnections.id,
              etoroConnectCashAccounts.connectionId,
            ),
          )
          .where(
            and(
              ledgerUserIdPredicate(
                etoroConnectCashAccounts.userId,
                scope.filterUserIds,
              ),
              inArray(etoroConnectCashAccounts.accountId, accountIds),
              inArray(etoroConnectConnections.status, [...LIVE_LINK]),
            ),
          ),
        db
          .select({ accountId: wealthapiConnectConnections.accountId })
          .from(wealthapiConnectConnections)
          .where(
            and(
              ledgerUserIdPredicate(
                wealthapiConnectConnections.userId,
                scope.filterUserIds,
              ),
              inArray(wealthapiConnectConnections.accountId, accountIds),
              inArray(wealthapiConnectConnections.status, [...LIVE_LINK]),
            ),
          ),
        db
          .select({ walletAccountId: cashWalletLinks.walletAccountId })
          .from(cashWalletLinks)
          .where(
            and(
              ledgerUserIdPredicate(
                cashWalletLinks.userId,
                scope.filterUserIds,
              ),
              inArray(cashWalletLinks.walletAccountId, accountIds),
            ),
          ),
        db
          .select({
            userId: transactions.userId,
            accountId: transactions.accountId,
            symbol: transactions.symbol,
            transactionType: transactions.transactionType,
            quantity: transactions.quantity,
            price: transactions.price,
            amountEur: transactions.amountEur,
            fee: transactions.fee,
            feeBase: transactions.feeBase,
            currency: transactions.currency,
            transactionDate: transactions.transactionDate,
            createdAt: transactions.createdAt,
            notes: transactions.notes,
          })
          .from(transactions)
          .where(
            and(
              ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
              inArray(transactions.accountId, accountIds),
              lotSymbols.length > 0
                ? sql`upper(${transactions.symbol}) in (${sql.join(
                    lotSymbols.map((symbol) => sql`${symbol}`),
                    sql`, `,
                  )})`
                : sql`false`,
            ),
          ),
      ]);

    const etoroIds = new Set(etoroRows.map((row) => row.accountId));
    const etoroCashIds = new Set(etoroCashRows.map((row) => row.accountId));
    const readKeyIds = new Set<string>([
      ...etoroIds,
      ...etoroCashIds,
      ...ibkrRows.map((row) => row.accountId),
    ]);
    const wealthIds = new Set(wealthRows.map((row) => row.accountId));
    const linkedWalletIds = new Set(linkRows.map((row) => row.walletAccountId));

    const txByKey = new Map<string, typeof txRows>();
    for (const tx of txRows) {
      const symbol = String(tx.symbol ?? "")
        .trim()
        .toUpperCase();
      if (!symbol) continue;
      const key = `${tx.accountId}|${symbol}`;
      const list = txByKey.get(key);
      if (list) list.push(tx);
      else txByKey.set(key, [tx]);
    }

    const inputs: HoldingInput[] = rows.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      name: row.name,
      accountId: row.accountId,
      assetClass: String(row.assetClass),
      currency: String(row.currency ?? currency),
      quantity: num(row.quantity) ?? 0,
      avgCost: num(row.avgCost),
      costBasis: num(row.costBasis),
      costBasisBase: num(row.costBasisBase),
      lastPrice: num(row.lastPrice),
      lastPriceNative: num(row.lastPriceNative) ?? num(row.lastPrice),
      marketValue: num(row.marketValue),
      unrealizedPnl: num(row.unrealizedPnl),
      unrealizedPct: num(row.unrealizedPct),
      weightPct: num(row.weightPct),
    }));
    const summary = await calculatePortfolioSummary(inputs, currency);
    const valueById = new Map(
      summary.enrichedHoldings.map((row) => [
        row.id,
        row.fxMissing ? null : row.marketValueBase,
      ]),
    );

    const sources: McpHoldingLotSourceRow[] = rows.map((row) => {
      const hasReadKey = readKeyIds.has(row.accountId);
      const linkedDepot =
        row.accountType === "bank_portfolio" &&
        (row.connectionStatus === "connected" ||
          row.connectionStatus === "error");
      const symbol = String(row.symbol ?? "")
        .trim()
        .toUpperCase();
      const events = (txByKey.get(`${row.accountId}|${symbol}`) ?? []).map(
        (tx) => ({
          transactionType: String(tx.transactionType),
          quantity: num(tx.quantity) ?? 0,
          price: num(tx.price),
          amountEur: num(tx.amountEur) ?? 0,
          fee: num(tx.fee) ?? 0,
          feeBase: num(tx.feeBase) ?? num(tx.fee) ?? undefined,
          currency: tx.currency,
          transactionDate: normalizeLedgerEventDate(tx.transactionDate),
          createdAt: tx.createdAt,
          notes: tx.notes,
        }),
      );
      const openLots = isLogbookCashSymbol(symbol)
        ? []
        : computeOpenPurchaseLotsFromEvents(events);
      return {
        id: row.id,
        userId: row.accountUserId,
        householdId: row.householdId,
        accountId: row.accountId,
        name: row.name,
        rawName: row.name,
        symbol: row.symbol,
        accountName: row.accountName ?? "",
        accountType: row.accountType,
        attribution: row.attribution,
        connectionStatus: row.connectionStatus,
        nativeCurrency: row.nativeCurrency,
        isActive: row.isActive,
        isPortemonnaie: row.isPortemonnaie,
        statementBook: row.statementBook,
        quoteMode: row.quoteMode === "statement" ? "statement" : "market",
        hasBankLink: false,
        isLinkedWallet: linkedWalletIds.has(row.accountId),
        hasReadKey,
        hasDepotLink: wealthIds.has(row.accountId) || linkedDepot,
        etoroConnected:
          etoroIds.has(row.accountId) || etoroCashIds.has(row.accountId),
        assetClass: String(row.assetClass),
        quantity: num(row.quantity) ?? 0,
        value: valueById.get(row.id) ?? null,
        currency,
        hasInstrument: row.quoteMode != null,
        pricingTicker: row.pricingTicker,
        instrumentIsin: row.instrumentIsin,
        instrumentCoingeckoId: row.instrumentCoingeckoId,
        institutionName: row.institutionName,
        lastPrice: num(row.lastPrice),
        priceUpdatedAt: row.priceUpdatedAt,
        costBasisBase: num(row.costBasisBase),
        unrealizedPnl: num(row.unrealizedPnl),
        lotCurrency: String(row.currency ?? currency),
        openLots,
      };
    });

    const page = projectMcpHoldingLots({
      scope: bookingScope,
      holdings: sources,
      unmaskOwn: context.includeArt9,
      limit: MCP_TOOL_ROW_CAP,
    });
    return { ...page, currency, note };
  });
}

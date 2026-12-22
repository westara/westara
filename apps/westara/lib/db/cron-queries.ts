import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";
import type { WatchlistPulseCandidate } from "@/lib/captain/radar/watchlist-pulse-cron-shared";
import { userSettings, users } from "@/lib/db/auth-schema";
import {
  accounts,
  alerts,
  etoroConnectConnections,
  holdings,
  userInstruments,
  watchlist,
  watchlistStockScans,
} from "@/lib/db/domain-schema";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";

import { withOwnerDb } from "./with-user";

/** Cross-tenant reads for cron — requires owner/service connection (bypasses RLS). */
export async function listFleetUserIds(): Promise<string[]> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .selectDistinct({ userId: holdings.userId })
      .from(holdings)
      .where(notDemoUserSql(sql`${holdings.userId}`));
    return rows.map((r) => r.userId);
  });
}

export type ActiveAlertRow = {
  id: string;
  userId: string;
  symbol: string | null;
  alertType: string;
  threshold: string;
  lastTriggeredAt: Date | null;
};

export async function listContractNoticeEmailUsers(): Promise<
  Array<{ userId: string; email: string | null }>
> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .select({
        userId: userSettings.userId,
        email: users.email,
      })
      .from(userSettings)
      .innerJoin(users, eq(users.id, userSettings.userId))
      .where(
        and(
          ne(userSettings.captainFocus, "portfolio"),
          eq(userSettings.alertEmail, true),
          notDemoUserSql(sql`${userSettings.userId}`),
        ),
      );
    return rows;
  });
}

export async function listActiveAlerts(): Promise<ActiveAlertRow[]> {
  return withOwnerDb((db) =>
    db
      .select({
        id: alerts.id,
        userId: alerts.userId,
        symbol: alerts.symbol,
        alertType: alerts.alertType,
        threshold: alerts.threshold,
        lastTriggeredAt: alerts.lastTriggeredAt,
      })
      .from(alerts)
      .where(
        and(eq(alerts.isActive, true), notDemoUserSql(sql`${alerts.userId}`)),
      ),
  );
}

export async function listDistinctFleetSymbols(): Promise<
  Array<{ symbol: string; assetClass: string }>
> {
  const instruments = await listDistinctFleetInstruments();
  return instruments.map(({ symbol, assetClass }) => ({ symbol, assetClass }));
}

/**
 * One row per holding with the context the scheduled price refresh needs to
 * send the same hints as a user refresh: name, cost, currency, account type and
 * label (eToro coins), and the user's instrument (listing, CoinGecko id).
 *
 * The instrument's CoinGecko id and listing are household free text. They must
 * never decide a shared price_cache / price_history row: see
 * `buildPricingRefreshPlan` (shared coin rows use the allowlist id only, a
 * listing becomes its own self-identifying key, a user id is household-only).
 */
export async function listFleetPricingHoldingRows(): Promise<
  Array<{
    /** Holding owner: a user's own CoinGecko id may only price this user. */
    userId: string;
    symbol: string;
    assetClass: string;
    name: string | null;
    avgCost: string | null;
    currency: string | null;
    accountType: string | null;
    accountName: string | null;
    institutionName: string | null;
    etoroConnected: boolean;
    pricingTicker: string | null;
    instrumentName: string | null;
    instrumentCoingeckoId: string | null;
    instrumentIsin: string | null;
  }>
> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .select({
        userId: holdings.userId,
        symbol: holdings.symbol,
        assetClass: holdings.assetClass,
        name: holdings.name,
        avgCost: holdings.avgCost,
        currency: holdings.currency,
        accountType: accounts.accountType,
        accountName: accounts.name,
        institutionName: accounts.institutionName,
        // EXISTS, not a join: an account with two active connections must
        // not emit the holding twice.
        etoroConnected: sql<boolean>`exists (
          select 1 from ${etoroConnectConnections}
          where ${etoroConnectConnections.accountId} = ${accounts.id}
            and ${etoroConnectConnections.status} = 'active'
        )`,
        pricingTicker: userInstruments.pricingTicker,
        quoteMode: userInstruments.quoteMode,
        instrumentName: userInstruments.name,
        instrumentCoingeckoId: userInstruments.coingeckoId,
        instrumentIsin: userInstruments.isin,
      })
      .from(holdings)
      .leftJoin(accounts, eq(accounts.id, holdings.accountId))
      .leftJoin(
        userInstruments,
        and(
          eq(userInstruments.userId, holdings.userId),
          eq(userInstruments.symbol, holdings.symbol),
        ),
      );

    return rows
      .filter((row) => row.quoteMode !== "statement")
      .map((row) => ({
        userId: row.userId,
        symbol: row.symbol,
        assetClass: String(row.assetClass),
        name: row.name,
        avgCost: row.avgCost,
        currency: row.currency != null ? String(row.currency) : null,
        accountType: row.accountType != null ? String(row.accountType) : null,
        accountName: row.accountName,
        institutionName: row.institutionName,
        etoroConnected: Boolean(row.etoroConnected),
        pricingTicker: row.pricingTicker,
        instrumentName: row.instrumentName,
        instrumentCoingeckoId: row.instrumentCoingeckoId,
        instrumentIsin: row.instrumentIsin,
      }));
  });
}

export async function listDistinctFleetInstruments(): Promise<
  Array<{ symbol: string; assetClass: string; pricingTicker: string | null }>
> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .select({
        symbol: holdings.symbol,
        assetClass: holdings.assetClass,
        pricingTicker: sql<
          string | null
        >`max(${userInstruments.pricingTicker})`,
      })
      .from(holdings)
      .leftJoin(
        userInstruments,
        and(
          eq(userInstruments.userId, holdings.userId),
          eq(userInstruments.symbol, holdings.symbol),
        ),
      )
      .groupBy(holdings.symbol, holdings.assetClass);

    return rows.map((row) => ({
      symbol: row.symbol,
      assetClass: row.assetClass,
      pricingTicker: row.pricingTicker,
    }));
  });
}

/**
 * Cross-tenant watchlist + last scan timestamps for daily L1 pulse.
 * Filtering (unscanned / stale) happens in planWatchlistPulseCronBatches.
 */
export async function listWatchlistPulseCandidates(): Promise<
  WatchlistPulseCandidate[]
> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .select({
        userId: watchlist.userId,
        symbol: watchlist.symbol,
        scannedAt: watchlistStockScans.scannedAt,
      })
      .from(watchlist)
      .where(notDemoUserSql(sql`${watchlist.userId}`))
      .leftJoin(
        watchlistStockScans,
        and(
          eq(watchlistStockScans.userId, watchlist.userId),
          eq(watchlistStockScans.symbol, watchlist.symbol),
        ),
      );

    return rows.map((row) => ({
      userId: row.userId,
      symbol: row.symbol,
      scannedAt: row.scannedAt ? row.scannedAt.toISOString() : null,
    }));
  });
}

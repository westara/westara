/**
 * Server: upsert instruments on portfolio import and backfill blank ISINs from
 * the known WKN catalog (also invoked on Fleet heal/rebuild).
 */
import "server-only";

import { eq } from "drizzle-orm";

import type { AssetClass } from "@/lib/captain/core/types";
import {
  buildImportInstrumentSetup,
  collectImportInstrumentCandidates,
  matchExistingImportInstrument,
  planIsinBackfillFromKnownWkn,
} from "@/lib/captain/import/import-instruments-shared";
import { cleanupOrphanWknInstrumentsWithDb } from "@/lib/captain/pricing/instrument-orphan-wkn";
import { upsertUserInstrumentInDb } from "@/lib/captain/pricing/instruments";
import {
  knownIsinForWkn,
  knownTickerForWkn,
} from "@/lib/captain/pricing/wkn-ticker-shared";
import { userInstruments } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

export async function upsertImportInstrumentsWithDb(
  db: CaptainDb,
  userId: string,
  input: Parameters<typeof collectImportInstrumentCandidates>[0],
): Promise<number> {
  const candidates = collectImportInstrumentCandidates(input);
  if (candidates.length === 0) {
    return backfillMissingIsinsFromKnownWknWithDb(db, userId);
  }

  const existingRows = await db
    .select({
      symbol: userInstruments.symbol,
      name: userInstruments.name,
      assetClass: userInstruments.assetClass,
      pricingTicker: userInstruments.pricingTicker,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
      coingeckoId: userInstruments.coingeckoId,
    })
    .from(userInstruments)
    .where(eq(userInstruments.userId, userId));

  let created = 0;
  for (const candidate of candidates) {
    const setup = buildImportInstrumentSetup(candidate);
    if (!setup) continue;

    const current = matchExistingImportInstrument(setup, existingRows);
    if (current) {
      const nextIsin =
        setup.isin ??
        current.isin ??
        knownIsinForWkn(setup.wkn ?? current.wkn ?? setup.symbol);
      const nextWkn = setup.wkn ?? current.wkn;
      const needsIdentifierPatch =
        (nextIsin && nextIsin !== current.isin) ||
        (nextWkn && nextWkn !== current.wkn);
      if (needsIdentifierPatch) {
        await upsertUserInstrumentInDb(db, userId, {
          symbol: current.symbol,
          name: setup.name ?? current.name,
          assetClass: current.assetClass as AssetClass,
          pricingTicker: current.pricingTicker || setup.pricingTicker,
          isin: nextIsin,
          wkn: nextWkn,
          // Preserve feed metadata — partial ID patches must not wipe coingecko.
          coingeckoId: current.coingeckoId,
        });
        current.isin = nextIsin;
        current.wkn = nextWkn;
      }
      continue;
    }

    // Prefer setup (already EU-alias-resolved); fall back to catalog bare ticker.
    const pricingTicker =
      setup.pricingTicker || knownTickerForWkn(setup.wkn ?? setup.symbol) || "";
    // Need a pricing ticker to create a row (schema / upsert requirement).
    if (!pricingTicker) continue;

    await upsertUserInstrumentInDb(db, userId, {
      symbol: setup.symbol,
      name: setup.name,
      assetClass: setup.assetClass,
      pricingTicker,
      isin: setup.isin,
      wkn: setup.wkn,
      coingeckoId: setup.coingeckoId,
    });
    existingRows.push({
      symbol: setup.symbol,
      name: setup.name,
      assetClass: setup.assetClass,
      pricingTicker,
      isin: setup.isin,
      wkn: setup.wkn,
      coingeckoId: setup.coingeckoId,
    });
    created += 1;
  }

  const backfilled = await backfillMissingIsinsFromKnownWknWithDb(db, userId);
  // After remapped Symbols land as captain tickers, drop leftover WKN instrument rows.
  const orphansCleaned = await cleanupOrphanWknInstrumentsWithDb(db, userId);
  return created + backfilled + orphansCleaned;
}

/**
 * Fill blank ISIN on existing user instruments when WKN is in the known catalog.
 * Safe / idempotent — never overwrites a non-empty ISIN.
 */
export async function backfillMissingIsinsFromKnownWknWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const rows = await db
    .select({
      symbol: userInstruments.symbol,
      name: userInstruments.name,
      assetClass: userInstruments.assetClass,
      pricingTicker: userInstruments.pricingTicker,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
      coingeckoId: userInstruments.coingeckoId,
    })
    .from(userInstruments)
    .where(eq(userInstruments.userId, userId));

  const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
  const patches = planIsinBackfillFromKnownWkn(rows);
  let patched = 0;

  for (const patch of patches) {
    const row = bySymbol.get(patch.symbol);
    if (!row?.pricingTicker?.trim()) continue;

    await upsertUserInstrumentInDb(db, userId, {
      symbol: row.symbol,
      name: row.name,
      assetClass: row.assetClass as AssetClass,
      pricingTicker: row.pricingTicker,
      isin: patch.isin,
      wkn: patch.wkn ?? row.wkn,
      coingeckoId: row.coingeckoId,
    });
    patched += 1;
  }

  return patched;
}

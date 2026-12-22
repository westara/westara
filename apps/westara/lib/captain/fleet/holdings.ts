import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";
import type { AssetClass } from "@/lib/captain/core/types";
import { loadFleetRowsFromDb } from "@/lib/captain/fleet";
import {
  mergeConsolidationMarker,
  parseConsolidatedAccountIds,
} from "@/lib/captain/fleet/fleet-consolidation-shared";
import {
  normalizeHoldingSymbol,
  toDecimalString,
} from "@/lib/captain/fleet/fleet-holdings-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  deletePositionTransactions,
  rebuildHoldingForSymbol,
} from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import {
  listingCommitFollowUpAfterUpsert,
  parseVerifiedInstrumentQuote,
} from "@/lib/captain/pricing/instrument-shared";
import {
  getUserInstrumentsBySymbols,
  rekeyPriceHistoryAfterListingCommit,
  stampHoldingsMarkForSymbolInDb,
  upsertUserInstrumentInDb,
} from "@/lib/captain/pricing/instruments";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { holdings } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

export type UpdateHoldingMetadataInput = {
  name?: string | null;
  assetClass?: AssetClass;
  sector?: string | null;
  roic?: number | null;
  ev?: number | null;
  ebitda?: number | null;
  notes?: string | null;
  pricingTicker?: string;
  isin?: string | null;
  wkn?: string | null;
  coingeckoId?: string | null;
  verifyQuote?: boolean;
  verifiedQuote?: unknown;
};

export async function updateFleetHoldingMetadata(
  actorUserId: string,
  holdingId: string,
  patch: UpdateHoldingMetadataInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<FleetRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const committed = await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select({
        id: holdings.id,
        userId: holdings.userId,
        accountId: holdings.accountId,
        symbol: holdings.symbol,
        name: holdings.name,
        assetClass: holdings.assetClass,
        quantity: holdings.quantity,
        avgCost: holdings.avgCost,
        lastPrice: holdings.lastPrice,
        sector: holdings.sector,
        roic: holdings.roic,
        ev: holdings.ev,
        ebitda: holdings.ebitda,
        notes: holdings.notes,
      })
      .from(holdings)
      .where(
        and(
          eq(holdings.id, holdingId),
          ledgerUserIdPredicate(holdings.userId, scope.filterUserIds),
        ),
      )
      .limit(1);

    if (!existing) return null;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: existing.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    const userId = existing.userId;

    const nextName =
      patch.name !== undefined ? patch.name?.trim() || null : existing.name;

    await db
      .update(holdings)
      .set({
        name: nextName,
        assetClass: (patch.assetClass ?? existing.assetClass) as AssetClass,
        sector: patch.sector !== undefined ? patch.sector : existing.sector,
        roic: toDecimalString(
          patch.roic !== undefined ? patch.roic : Number(existing.roic ?? null),
        ),
        ev: toDecimalString(
          patch.ev !== undefined ? patch.ev : Number(existing.ev ?? null),
        ),
        ebitda: toDecimalString(
          patch.ebitda !== undefined
            ? patch.ebitda
            : Number(existing.ebitda ?? null),
        ),
        notes:
          patch.notes !== undefined
            ? mergeConsolidationMarker(
                patch.notes?.trim() || null,
                parseConsolidatedAccountIds(existing.notes),
              )
            : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(holdings.id, holdingId));

    if (patch.name !== undefined) {
      const symbolKey = normalizeHoldingSymbol(existing.symbol);
      await db
        .update(holdings)
        .set({ name: nextName, updatedAt: new Date() })
        .where(
          and(
            eq(holdings.userId, userId),
            sql`upper(${holdings.symbol}) = ${symbolKey}`,
            ne(holdings.id, holdingId),
          ),
        );
    }

    let probeSeededGlobalCache = false;
    let upsertAlreadyApplied = false;
    let rebuiltHolding = false;
    let listingRekey: {
      symbol: string;
      assetClass: AssetClass;
      previousPricingTicker: string | null;
      nextPricingTicker: string;
    } | null = null;

    if (
      patch.pricingTicker ||
      patch.assetClass ||
      patch.isin !== undefined ||
      patch.wkn !== undefined ||
      patch.coingeckoId !== undefined ||
      patch.verifyQuote
    ) {
      const instruments = await getUserInstrumentsBySymbols(db, userId, [
        existing.symbol,
      ]);
      const current = instruments.get(existing.symbol);
      const assetClass = (patch.assetClass ??
        current?.assetClass ??
        existing.assetClass) as AssetClass;
      const commit = await upsertUserInstrumentInDb(db, userId, {
        symbol: existing.symbol,
        name:
          patch.name !== undefined ? patch.name?.trim() || null : existing.name,
        assetClass,
        pricingTicker:
          patch.pricingTicker?.trim() ||
          current?.pricingTicker ||
          existing.symbol,
        isin: patch.isin !== undefined ? patch.isin : (current?.isin ?? null),
        wkn: patch.wkn !== undefined ? patch.wkn : (current?.wkn ?? null),
        coingeckoId:
          patch.coingeckoId !== undefined
            ? patch.coingeckoId
            : (current?.coingeckoId ?? null),
        markQuoteVerified: patch.verifyQuote ?? false,
        verifiedQuote: patch.verifiedQuote,
      });
      probeSeededGlobalCache = commit.probeSeededGlobalCache;
      upsertAlreadyApplied = Boolean(patch.verifyQuote);
      listingRekey = {
        symbol: existing.symbol,
        assetClass,
        previousPricingTicker: commit.previousPricingTicker,
        nextPricingTicker: commit.instrument.pricingTicker,
      };
      // Re-derive book currency when listing / class changes (dual-list EUR vs USD).
      if (patch.pricingTicker || patch.assetClass) {
        await rebuildHoldingForSymbol(
          db,
          userId,
          existing.accountId,
          existing.symbol,
        );
        rebuiltHolding = true;
      }
    }

    const followUp = listingCommitFollowUpAfterUpsert({
      upsertAlreadyApplied,
      rebuiltHolding,
      probeSeededGlobalCache,
    });
    if (followUp.applyCachedPrices) {
      await applyCachedPricesInDb(db, userId);
    }

    // Same probe gate as upsert. Never hard-code onlyUnmarked: a leftover
    // nickname cache row after rebuild+apply must not beat the sheet quote.
    const verifiedQuote = parseVerifiedInstrumentQuote(patch.verifiedQuote);
    if (patch.verifyQuote && verifiedQuote) {
      await stampHoldingsMarkForSymbolInDb(
        db,
        userId,
        existing.symbol,
        verifiedQuote,
        { onlyUnmarked: followUp.stampOnlyUnmarked },
      );
    }

    const rows = await loadFleetRowsFromDb(db, userId);
    return {
      holding: rows.find((r) => r.id === holdingId) ?? null,
      listingRekey,
      userId,
    };
  });

  const holding = committed?.holding ?? null;
  const rowOwnerId = committed?.userId;
  if (holding && rowOwnerId) {
    await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, rowOwnerId);
    if (committed?.listingRekey) {
      await rekeyPriceHistoryAfterListingCommit({
        userId: rowOwnerId,
        ...committed.listingRekey,
      });
    }
  }
  return holding;
}

/** @deprecated Positions are derived from logbook events — use logbook CRUD instead. */
export async function createFleetHolding(): Promise<never> {
  throw new Error("POSITIONS_FROM_LOGBOOK");
}

/** @deprecated Positional fields are derived from logbook — use updateFleetHoldingMetadata. */
export async function updateFleetHolding(): Promise<never> {
  throw new Error("POSITIONS_FROM_LOGBOOK");
}

export async function deleteFleetHolding(
  actorUserId: string,
  holdingId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<boolean> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return false;
  const deleted = await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select({
        id: holdings.id,
        userId: holdings.userId,
        accountId: holdings.accountId,
        symbol: holdings.symbol,
      })
      .from(holdings)
      .where(
        and(
          eq(holdings.id, holdingId),
          ledgerUserIdPredicate(holdings.userId, scope.filterUserIds),
        ),
      )
      .limit(1);

    if (!existing) return null;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: existing.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }

    const userId = existing.userId;
    const symbol = normalizeHoldingSymbol(existing.symbol);
    await deletePositionTransactions(db, userId, existing.accountId, symbol);
    await rebuildHoldingForSymbol(db, userId, existing.accountId, symbol);
    await applyCachedPricesInDb(db, userId);
    return userId;
  });
  if (!deleted) return false;
  await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, deleted);
  return true;
}

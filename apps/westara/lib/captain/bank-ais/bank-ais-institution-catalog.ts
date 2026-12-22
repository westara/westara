import "server-only";

/**
 * Refresh stored AIS institution marks + legal name from the aggregator catalog.
 * Same bank id only — a new vendor id is a new login.
 */

import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { requireAccountAggregationAdapter } from "@/lib/captain/account-aggregation/account-aggregation";
import type { RemoteInstitution } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  aisAccountInstitutionNameFromCatalog,
  aisCatalogInstitutionName,
  aisConnectionInstitutionNameNeedsCatalog,
  sanitizeInstitutionLogoUrl,
} from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { accounts, bankAisConnections } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

const CATALOG_TTL_MS = 2 * 60 * 1000;

type CatalogCacheEntry = {
  at: number;
  institution: RemoteInstitution;
};

const catalogByKey = new Map<string, CatalogCacheEntry>();
const catalogInflight = new Map<string, Promise<RemoteInstitution | null>>();

async function getInstitutionCached(
  provider: string,
  institutionId: string,
): Promise<RemoteInstitution | null> {
  const key = `${provider}\0${institutionId}`;
  const now = Date.now();
  const hit = catalogByKey.get(key);
  if (hit && now - hit.at < CATALOG_TTL_MS) return hit.institution;
  const pending = catalogInflight.get(key);
  if (pending) return pending;

  const load = (async (): Promise<RemoteInstitution | null> => {
    let adapter: ReturnType<typeof requireAccountAggregationAdapter>;
    try {
      adapter = requireAccountAggregationAdapter(provider);
    } catch {
      return null;
    }
    if (!adapter.getInstitution) return null;
    let institution: RemoteInstitution | null = null;
    try {
      institution = await adapter.getInstitution(institutionId);
    } catch {
      institution = null;
    }
    if (institution) {
      catalogByKey.set(key, { at: Date.now(), institution });
      return institution;
    }
    logger.warn("bank_ais.institution_catalog_miss", {
      provider,
      institutionId: institutionId.slice(0, 32),
    });
    return null;
  })();

  catalogInflight.set(key, load);
  try {
    return await load;
  } finally {
    catalogInflight.delete(key);
  }
}

/**
 * Fill institution marks on older links, and follow a catalog legal rename on
 * the same vendor bank id. Catalog HTTP always runs; persist no-ops when logo
 * and legal name already match.
 */
export async function backfillMissingInstitutionLogos(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return;
  const rows = await withHouseholdLedgerDb(scope, async (db) =>
    db
      .select({
        provider: bankAisConnections.provider,
        institutionId: bankAisConnections.institutionId,
        institutionName: bankAisConnections.institutionName,
        institutionLogoUrl: bankAisConnections.institutionLogoUrl,
        accountId: bankAisConnections.accountId,
      })
      .from(bankAisConnections)
      .where(
        and(
          ledgerUserIdPredicate(bankAisConnections.userId, scope.filterUserIds),
          ne(bankAisConnections.status, "revoked"),
        ),
      ),
  );
  const ids = [
    ...new Set(
      rows
        .map((row) => `${row.provider}\0${row.institutionId.trim()}`)
        .filter((key) => !key.endsWith("\0")),
    ),
  ];
  if (ids.length === 0) return;

  const catalogs = await Promise.all(
    ids.map(async (key) => {
      const sep = key.indexOf("\0");
      const provider = key.slice(0, sep);
      const institutionId = key.slice(sep + 1);
      const institution = await getInstitutionCached(provider, institutionId);
      return { provider, institutionId, institution };
    }),
  );

  const touchedOwnerIds = new Set<string>();
  for (const { provider, institutionId, institution } of catalogs) {
    const catalogName = aisCatalogInstitutionName(institution?.name);
    const logo = sanitizeInstitutionLogoUrl(institution?.logo);
    const group = rows.filter(
      (row) =>
        row.provider === provider && row.institutionId.trim() === institutionId,
    );
    const writeName = Boolean(
      catalogName &&
        group.some((row) =>
          aisConnectionInstitutionNameNeedsCatalog(
            row.institutionName,
            catalogName,
          ),
        ),
    );
    const writeLogo = Boolean(
      logo &&
        group.some(
          (row) => !sanitizeInstitutionLogoUrl(row.institutionLogoUrl),
        ),
    );
    if (!writeName && !writeLogo) continue;

    const accountIds = [
      ...new Set(
        group
          .map((row) => row.accountId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const previousNames = group.map((row) => row.institutionName);

    await withHouseholdLedgerWrite(scope, async (db) => {
      if (writeLogo && logo) {
        await db
          .update(bankAisConnections)
          .set({
            institutionLogoUrl: logo,
            updatedAt: sql`now()`,
          })
          .where(
            and(
              ledgerUserIdPredicate(
                bankAisConnections.userId,
                scope.filterUserIds,
              ),
              eq(bankAisConnections.institutionId, institutionId),
              eq(bankAisConnections.provider, provider),
              ne(bankAisConnections.status, "revoked"),
              or(
                isNull(bankAisConnections.institutionLogoUrl),
                eq(bankAisConnections.institutionLogoUrl, ""),
              ),
            ),
          );
      }
      if (writeName && catalogName) {
        await db
          .update(bankAisConnections)
          .set({
            institutionName: catalogName,
            updatedAt: sql`now()`,
          })
          .where(
            and(
              ledgerUserIdPredicate(
                bankAisConnections.userId,
                scope.filterUserIds,
              ),
              eq(bankAisConnections.institutionId, institutionId),
              eq(bankAisConnections.provider, provider),
              ne(bankAisConnections.status, "revoked"),
            ),
          );
      }
      if (!writeName || !catalogName || accountIds.length === 0) return;
      const linked = await db
        .select({
          id: accounts.id,
          userId: accounts.userId,
          institutionName: accounts.institutionName,
        })
        .from(accounts)
        .where(
          and(
            inArray(accounts.id, accountIds),
            ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
          ),
        );
      for (const account of linked) {
        const next = aisAccountInstitutionNameFromCatalog({
          accountName: account.institutionName,
          previousConnectionNames: previousNames,
          catalogName,
        });
        if (!next) continue;
        await db
          .update(accounts)
          .set({
            institutionName: next,
            updatedAt: sql`now()`,
          })
          .where(
            and(
              eq(accounts.id, account.id),
              ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
            ),
          );
        touchedOwnerIds.add(account.userId);
      }
    });
  }

  for (const ownerId of touchedOwnerIds) {
    await revalidateFleetBridgeCachesForActorAndOwner(
      scope.actorUserId,
      ownerId,
    );
  }
}

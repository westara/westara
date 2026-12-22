import "server-only";

import { and, eq } from "drizzle-orm";

import type { HoldingSymbolRef } from "@/lib/captain/import/import-symbol-resolve-shared";
import {
  accounts,
  holdings,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

function refKey(ref: HoldingSymbolRef): string {
  return `${ref.accountName}\0${ref.symbol}\0${ref.isin ?? ""}\0${ref.wkn ?? ""}`;
}

/**
 * Holdings + saved instruments + distinct logbook symbols for WKN/ISIN/name
 * resolution during import preview and commit.
 */
export async function loadImportSymbolRefsFromDb(
  db: CaptainDb,
  userId: string,
): Promise<HoldingSymbolRef[]> {
  const refs: HoldingSymbolRef[] = [];
  const seen = new Set<string>();

  const push = (ref: HoldingSymbolRef) => {
    const key = refKey(ref);
    if (seen.has(key)) return;
    seen.add(key);
    refs.push(ref);
  };

  // Prefer instruments with IDs first in merge consumers by loading them early
  // via holdings join, then bare instruments, then logbook-only symbols.
  const holdingRows = await db
    .select({
      symbol: holdings.symbol,
      name: holdings.name,
      accountName: accounts.name,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
    })
    .from(holdings)
    .innerJoin(accounts, eq(holdings.accountId, accounts.id))
    .leftJoin(
      userInstruments,
      and(
        eq(userInstruments.userId, userId),
        eq(userInstruments.symbol, holdings.symbol),
      ),
    )
    .where(eq(holdings.userId, userId));

  for (const row of holdingRows) {
    push({
      symbol: row.symbol,
      name: row.name,
      accountName: row.accountName,
      isin: row.isin,
      wkn: row.wkn,
    });
  }

  const instrumentRows = await db
    .select({
      symbol: userInstruments.symbol,
      name: userInstruments.name,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
    })
    .from(userInstruments)
    .where(eq(userInstruments.userId, userId));

  for (const row of instrumentRows) {
    push({
      symbol: row.symbol,
      name: row.name,
      accountName: "",
      isin: row.isin,
      wkn: row.wkn,
    });
  }

  // One row per logbook symbol (not every trade) — join instrument IDs for remap.
  // DISTINCT ON (symbol) keeps a single name; account left empty (global identity).
  const logbookRows = await db
    .selectDistinctOn([transactions.symbol], {
      symbol: transactions.symbol,
      name: transactions.name,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
    })
    .from(transactions)
    .leftJoin(
      userInstruments,
      and(
        eq(userInstruments.userId, userId),
        eq(userInstruments.symbol, transactions.symbol),
      ),
    )
    .where(eq(transactions.userId, userId))
    .orderBy(transactions.symbol);

  for (const row of logbookRows) {
    push({
      symbol: row.symbol,
      name: row.name,
      accountName: "",
      isin: row.isin,
      wkn: row.wkn,
    });
  }

  return refs;
}

export function mergeImportSymbolRefs(
  workbookRefs: HoldingSymbolRef[],
  dbRefs: HoldingSymbolRef[],
): HoldingSymbolRef[] {
  const merged: HoldingSymbolRef[] = [];
  const seen = new Set<string>();

  for (const ref of [...workbookRefs, ...dbRefs]) {
    const key = refKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(ref);
  }

  return merged;
}

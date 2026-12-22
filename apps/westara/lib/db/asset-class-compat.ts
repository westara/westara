import "server-only";

import { sql } from "drizzle-orm";

import {
  BITCOIN_ASSET_CLASS,
  normalizeAssetClass,
} from "@/lib/captain/core/asset-class-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import type { CaptainDb } from "@/lib/db/with-user";

let cachedBitcoinLabel: "bitcoin" | "crypto" | null = null;

/** Postgres enum label for BTC rows — `bitcoin` after 0031, `crypto` before. */
export async function bitcoinAssetClassDbLabel(
  db: CaptainDb,
): Promise<"bitcoin" | "crypto"> {
  if (cachedBitcoinLabel) return cachedBitcoinLabel;

  const result = await db.execute<{ enumlabel: string }>(sql`
    SELECT e.enumlabel::text AS enumlabel
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'asset_class'
      AND e.enumlabel::text IN ('bitcoin', 'crypto')
    ORDER BY CASE e.enumlabel::text WHEN 'bitcoin' THEN 0 ELSE 1 END
    LIMIT 1
  `);

  const label = result.rows?.[0]?.enumlabel;
  cachedBitcoinLabel =
    label === "bitcoin" || label === "crypto" ? label : "crypto";
  return cachedBitcoinLabel;
}

export async function assetClassForDbWrite(
  db: CaptainDb,
  assetClass: AssetClass,
): Promise<AssetClass> {
  const normalized = normalizeAssetClass(assetClass) as AssetClass;
  if (normalized !== BITCOIN_ASSET_CLASS) return normalized;
  return (await bitcoinAssetClassDbLabel(db)) as AssetClass;
}

export function assetClassFromDbRow(value: string): AssetClass {
  return normalizeAssetClass(value) as AssetClass;
}

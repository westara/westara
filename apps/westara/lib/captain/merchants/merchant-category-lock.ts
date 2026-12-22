import "server-only";

import { and, eq, isNotNull } from "drizzle-orm";

import {
  isMerchantCategoryLock,
  type MerchantCategoryLock,
} from "@/lib/captain/merchants/merchant-category-lock-shared";
import { merchantLogoLabelText } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { withOwnerDb } from "@/lib/db";
import { merchantLogoNames } from "@/lib/db/schema";
import { logger } from "@/lib/logger";

/** Pinned shops whose category an operator set. A missing column yields none. */
export async function loadMerchantCategoryLocks(): Promise<
  MerchantCategoryLock[]
> {
  try {
    const rows = await withOwnerDb(async (db) => {
      return db
        .select({
          label: merchantLogoNames.label,
          category: merchantLogoNames.category,
          verdict: merchantLogoNames.verdict,
          domain: merchantLogoNames.domain,
        })
        .from(merchantLogoNames)
        .where(
          and(
            isNotNull(merchantLogoNames.category),
            eq(merchantLogoNames.verdict, "pinned"),
            isNotNull(merchantLogoNames.domain),
          ),
        );
    });
    const locks: MerchantCategoryLock[] = [];
    for (const row of rows) {
      if (!row.label || !row.category || !row.domain) continue;
      if (!isMerchantCategoryLock(row.category)) continue;
      const label = merchantLogoLabelText(row.label);
      if (!label) continue;
      locks.push({ label, category: row.category });
    }
    return locks;
  } catch (err) {
    logger.warn("merchant_category_lock.unread", {
      error: err instanceof Error ? err.message : "read failed",
    });
    return [];
  }
}

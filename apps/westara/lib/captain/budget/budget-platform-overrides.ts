import "server-only";

import { eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import {
  type BudgetPlatformCategoryOverride,
  normalizeBudgetPlatformOverrides,
  PLATFORM_BUDGET_SETTINGS_ID,
} from "@/lib/captain/budget/budget-platform-overrides-shared";
import {
  type BudgetSubcategoryRolloutMode,
  normalizeBudgetSubcategoryRollout,
} from "@/lib/captain/budget/budget-subcategories-shared";
import { withOwnerDb } from "@/lib/db";
import { platformBudgetSettings } from "@/lib/db/platform-schema";
import { logger } from "@/lib/logger";

const PLATFORM_BUDGET_OVERRIDES_TAG = "platform-budget-overrides";

async function loadBudgetPlatformOverridesFromDb(): Promise<
  BudgetPlatformCategoryOverride[]
> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({ overrides: platformBudgetSettings.categoryOverrides })
      .from(platformBudgetSettings)
      .where(eq(platformBudgetSettings.id, PLATFORM_BUDGET_SETTINGS_ID))
      .limit(1);

    return normalizeBudgetPlatformOverrides(row?.overrides ?? []);
  });
}

const getCachedBudgetPlatformOverrides = unstable_cache(
  loadBudgetPlatformOverridesFromDb,
  [PLATFORM_BUDGET_OVERRIDES_TAG],
  { revalidate: 300, tags: [PLATFORM_BUDGET_OVERRIDES_TAG] },
);

export async function getBudgetPlatformOverrides(): Promise<
  BudgetPlatformCategoryOverride[]
> {
  try {
    if (process.env.NODE_ENV === "test") {
      return await loadBudgetPlatformOverridesFromDb();
    }
    return await getCachedBudgetPlatformOverrides();
  } catch (error) {
    // Owner/Neon blips must not take down every captain page (layout).
    logger.error("budget.platform_overrides_read_failed", { err: error });
    return [];
  }
}

export async function setBudgetPlatformOverrides(
  overrides: BudgetPlatformCategoryOverride[],
  actorUserId: string,
): Promise<BudgetPlatformCategoryOverride[]> {
  const normalized = normalizeBudgetPlatformOverrides(overrides);
  await withOwnerDb(async (db) => {
    await db
      .insert(platformBudgetSettings)
      .values({
        id: PLATFORM_BUDGET_SETTINGS_ID,
        categoryOverrides: normalized,
        updatedAt: new Date(),
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: platformBudgetSettings.id,
        set: {
          categoryOverrides: normalized,
          updatedAt: new Date(),
          updatedBy: actorUserId,
        },
      });
  });
  try {
    const { revalidateTag } = (await import("next/cache")) as unknown as {
      revalidateTag: (
        tag: string,
        profile?: "max" | "default" | { expire?: number },
      ) => void;
    };
    revalidateTag(PLATFORM_BUDGET_OVERRIDES_TAG, { expire: 0 });
  } catch {
    // Best-effort outside Next request contexts.
  }
  return normalized;
}

/**
 * Ops rollout for the subcategory catalogue.
 * Kept off the captain override read so a missing column cannot blank defaults.
 */
export async function getBudgetSubcategoryRollout(): Promise<BudgetSubcategoryRolloutMode> {
  try {
    return await withOwnerDb(async (db) => {
      const [row] = await db
        .select({
          subcategoryRollout: platformBudgetSettings.subcategoryRollout,
        })
        .from(platformBudgetSettings)
        .where(eq(platformBudgetSettings.id, PLATFORM_BUDGET_SETTINGS_ID))
        .limit(1);

      return normalizeBudgetSubcategoryRollout(row?.subcategoryRollout);
    });
  } catch (error) {
    logger.error("budget.subcategory_rollout_read_failed", { err: error });
    return "off";
  }
}

export async function setBudgetSubcategoryRollout(
  mode: BudgetSubcategoryRolloutMode,
  actorUserId: string,
): Promise<BudgetSubcategoryRolloutMode> {
  const normalized = normalizeBudgetSubcategoryRollout(mode);
  await withOwnerDb(async (db) => {
    await db
      .insert(platformBudgetSettings)
      .values({
        id: PLATFORM_BUDGET_SETTINGS_ID,
        subcategoryRollout: normalized,
        updatedAt: new Date(),
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: platformBudgetSettings.id,
        set: {
          subcategoryRollout: normalized,
          updatedAt: new Date(),
          updatedBy: actorUserId,
        },
      });
  });
  return normalized;
}

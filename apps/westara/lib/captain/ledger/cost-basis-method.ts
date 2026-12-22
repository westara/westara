import "server-only";

import { eq, inArray } from "drizzle-orm";

import {
  type CostBasisMethod,
  normalizeCostBasisMethod,
} from "@/lib/captain/ledger/cost-basis-method-shared";
import { profiles } from "@/lib/db/auth-schema";
import type { CaptainDb } from "@/lib/db/with-user";

/** Load profile cost-basis method (default fifo). */
export async function loadCostBasisMethod(
  db: CaptainDb,
  userId: string,
): Promise<CostBasisMethod> {
  const [row] = await db
    .select({ costBasisMethod: profiles.costBasisMethod })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  return normalizeCostBasisMethod(row?.costBasisMethod);
}

/** Per-person methods for household All — never one method for mixed lots. */
export async function loadCostBasisMethods(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<Map<string, CostBasisMethod>> {
  const methods = new Map<string, CostBasisMethod>();
  for (const userId of userIds) {
    methods.set(userId, normalizeCostBasisMethod(undefined));
  }
  if (userIds.length === 0) return methods;
  const rows = await db
    .select({
      id: profiles.id,
      costBasisMethod: profiles.costBasisMethod,
    })
    .from(profiles)
    .where(inArray(profiles.id, [...userIds]));
  for (const row of rows) {
    methods.set(row.id, normalizeCostBasisMethod(row.costBasisMethod));
  }
  return methods;
}

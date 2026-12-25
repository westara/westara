import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { cache } from "react";

import { withServiceDb } from "@/lib/db";
import { staffRoles } from "@/lib/db/staff-schema";
import {
  hasOpsPermission,
  normalizeStaffRoles,
  type OpsPermission,
} from "@/lib/ops/staff-permissions-shared";
import {
  getLegacyAdminUserIds,
  isStaffRole,
  type StaffRole,
} from "@/lib/ops/staff-roles-shared";

/** Short TTL so hot product writes do not hit staff_roles every time. */
const STAFF_USER_CACHE_TTL_MS = 60_000;
const STAFF_USER_CACHE_MAX = 500;
const staffUserCache = new Map<string, { value: boolean; expiresAt: number }>();
/** In-flight dedupe so concurrent first hits share one staff_roles query. */
const staffUserInflight = new Map<string, Promise<boolean>>();

function setStaffUserCache(userId: string, value: boolean, now: number): void {
  staffUserCache.set(userId, {
    value,
    expiresAt: now + STAFF_USER_CACHE_TTL_MS,
  });
  if (staffUserCache.size <= STAFF_USER_CACHE_MAX) return;
  // Drop expired entries first; if still large, drop oldest insertion order.
  for (const [key, entry] of staffUserCache) {
    if (entry.expiresAt <= now) staffUserCache.delete(key);
  }
  while (staffUserCache.size > STAFF_USER_CACHE_MAX) {
    const oldest = staffUserCache.keys().next().value;
    if (oldest === undefined) break;
    staffUserCache.delete(oldest);
  }
}

const getStaffRolesForUserCached = cache(
  async (userId: string): Promise<StaffRole[]> => {
    const legacy = getLegacyAdminUserIds();
    if (legacy.has(userId)) {
      return ["super_admin"];
    }

    const rows = await withServiceDb(async (db) =>
      db
        .select({ role: staffRoles.role })
        .from(staffRoles)
        .where(
          and(eq(staffRoles.userId, userId), isNull(staffRoles.revokedAt)),
        ),
    );

    return normalizeStaffRoles(rows.map((row) => row.role));
  },
);

export async function getStaffRolesForUser(
  userId: string,
): Promise<StaffRole[]> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    const legacy = getLegacyAdminUserIds();
    if (legacy.has(userId)) {
      return ["super_admin"];
    }
    const rows = await withServiceDb(async (db) =>
      db
        .select({ role: staffRoles.role })
        .from(staffRoles)
        .where(
          and(eq(staffRoles.userId, userId), isNull(staffRoles.revokedAt)),
        ),
    );
    return normalizeStaffRoles(rows.map((row) => row.role));
  }
  return getStaffRolesForUserCached(userId);
}

/**
 * True when the user has any active staff role (or legacy admin UUID).
 * Results are memoized for ~60s so staff dogfood audit on every mutation
 * does not open a service connection per write for non-staff captains.
 */
export async function isStaffUser(userId: string): Promise<boolean> {
  const now = Date.now();
  // Playwright grants/revokes staff_roles in a separate process, so the
  // Next.js in-memory cache would stay stale for the full TTL. E2E already
  // sets E2E_SKIP_RATE_LIMITS on start:e2e.
  const skipCache = process.env.E2E_SKIP_RATE_LIMITS === "true";
  if (!skipCache) {
    const hit = staffUserCache.get(userId);
    if (hit && hit.expiresAt > now) {
      return hit.value;
    }
  }

  const pending = staffUserInflight.get(userId);
  if (pending) return pending;

  const load = (async () => {
    try {
      // Legacy env admin — no DB.
      if (getLegacyAdminUserIds().has(userId)) {
        setStaffUserCache(userId, true, Date.now());
        return true;
      }

      const roles = await getStaffRolesForUser(userId);
      const value = roles.length > 0;
      setStaffUserCache(userId, value, Date.now());
      return value;
    } finally {
      staffUserInflight.delete(userId);
    }
  })();

  staffUserInflight.set(userId, load);
  return load;
}

/** Drop cached staff membership (grant/revoke/reactivate paths). */
export function invalidateStaffUserCache(userId?: string): void {
  if (userId) {
    staffUserCache.delete(userId);
    staffUserInflight.delete(userId);
    return;
  }
  staffUserCache.clear();
  staffUserInflight.clear();
}

export async function staffHasPermission(
  userId: string,
  permission: OpsPermission,
): Promise<boolean> {
  const roles = await getStaffRolesForUser(userId);
  return hasOpsPermission(roles, permission);
}

export async function grantStaffRole(input: {
  userId: string;
  role: StaffRole;
  grantedBy?: string | null;
  note?: string | null;
}): Promise<void> {
  if (!isStaffRole(input.role)) {
    throw new Error("INVALID_STAFF_ROLE");
  }

  await withServiceDb(async (db) => {
    await db
      .insert(staffRoles)
      .values({
        userId: input.userId,
        role: input.role,
        grantedBy: input.grantedBy ?? null,
        note: input.note?.trim() || null,
      })
      .onConflictDoNothing();
  });
  invalidateStaffUserCache(input.userId);
}

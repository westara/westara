import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { staffMfa, staffRoles } from "@/lib/db/staff-schema";
import type { StaffDirectoryRow } from "@/lib/ops/staff-directory-shared";
import type { StaffMfaStatus } from "@/lib/ops/staff-mfa-shared";
import { invalidateStaffUserCache } from "@/lib/ops/staff-roles";
import {
  getLegacyAdminUserIds,
  isStaffRole,
  type StaffRole,
} from "@/lib/ops/staff-roles-shared";

export type { StaffDirectoryRow };

export async function listStaffDirectory(input?: {
  includeRevoked?: boolean;
}): Promise<StaffDirectoryRow[]> {
  const includeRevoked = input?.includeRevoked ?? false;
  const legacyIds = getLegacyAdminUserIds();

  const roleRows = await withServiceDb(async (db) =>
    db
      .select({
        userId: staffRoles.userId,
        role: staffRoles.role,
        note: staffRoles.note,
        revokedAt: staffRoles.revokedAt,
        email: users.email,
        name: users.name,
        lastSeenAt: users.lastSeenAt,
      })
      .from(staffRoles)
      .innerJoin(users, eq(staffRoles.userId, users.id)),
  );

  const mfaRows = await withServiceDb(async (db) =>
    db
      .select({
        userId: staffMfa.userId,
        enabledAt: staffMfa.enabledAt,
      })
      .from(staffMfa),
  );

  const mfaByUser = new Map<string, StaffMfaStatus>();
  for (const row of mfaRows) {
    mfaByUser.set(row.userId, row.enabledAt ? "enabled" : "pending");
  }

  const byUser = new Map<string, StaffDirectoryRow>();

  for (const row of roleRows) {
    if (!isStaffRole(row.role)) continue;

    const revoked = row.revokedAt != null;
    if (!includeRevoked && revoked) continue;

    const existing = byUser.get(row.userId);
    const mfaStatus = mfaByUser.get(row.userId) ?? "disabled";

    if (existing) {
      existing.roles.push(row.role);
      if (row.note?.trim() && !existing.note) {
        existing.note = row.note.trim();
      }
      continue;
    }

    byUser.set(row.userId, {
      userId: row.userId,
      email: row.email,
      name: row.name,
      roles: [row.role],
      note: row.note?.trim() || null,
      mfaStatus,
      lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      legacyEnvFallback: legacyIds.has(row.userId),
      revoked,
      revokedAt: row.revokedAt?.toISOString() ?? null,
    });
  }

  const missingLegacy = [...legacyIds].filter((id) => !byUser.has(id));
  if (missingLegacy.length > 0) {
    const legacyUsers = await withServiceDb(async (db) =>
      db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          lastSeenAt: users.lastSeenAt,
        })
        .from(users)
        .where(inArray(users.id, missingLegacy)),
    );

    for (const user of legacyUsers) {
      byUser.set(user.id, {
        userId: user.id,
        email: user.email,
        name: user.name,
        roles: ["super_admin"],
        note: "ADMIN_USER_IDS env fallback",
        mfaStatus: mfaByUser.get(user.id) ?? "disabled",
        lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
        legacyEnvFallback: true,
        revoked: false,
        revokedAt: null,
      });
    }
  }

  return [...byUser.values()].sort((a, b) => a.email.localeCompare(b.email));
}

export async function resolveStaffUserId(
  emailOrId: string,
): Promise<string | null> {
  const trimmed = emailOrId.trim();
  if (!trimmed) return null;

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidPattern.test(trimmed)) return trimmed;

  const normalizedEmail = trimmed.toLowerCase();
  const row = await withServiceDb(async (db) =>
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1),
  );
  return row[0]?.id ?? null;
}

export async function softRevokeStaffRoles(
  userId: string,
): Promise<string | null> {
  const revokedAt = new Date();
  const rows = await withServiceDb(async (db) =>
    db
      .update(staffRoles)
      .set({ revokedAt })
      .where(and(eq(staffRoles.userId, userId), isNull(staffRoles.revokedAt)))
      .returning({ userId: staffRoles.userId }),
  );
  if (rows.length === 0) return null;
  invalidateStaffUserCache(userId);
  return revokedAt.toISOString();
}

export async function reactivateStaffRoles(userId: string): Promise<boolean> {
  const rows = await withServiceDb(async (db) =>
    db
      .update(staffRoles)
      .set({ revokedAt: null })
      .where(eq(staffRoles.userId, userId))
      .returning({ userId: staffRoles.userId }),
  );
  if (rows.length === 0) return false;
  invalidateStaffUserCache(userId);
  return true;
}

export async function updateStaffRoleNote(input: {
  userId: string;
  role: StaffRole;
  note: string | null;
}): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(staffRoles)
      .set({ note: input.note?.trim() || null })
      .where(eq(staffRoles.userId, input.userId));
  });
}

export async function replaceStaffRoles(input: {
  userId: string;
  role: StaffRole;
  grantedBy: string;
  note?: string | null;
}): Promise<void> {
  await withServiceDb(async (db) => {
    await db.delete(staffRoles).where(eq(staffRoles.userId, input.userId));
    await db.insert(staffRoles).values({
      userId: input.userId,
      role: input.role,
      grantedBy: input.grantedBy,
      note: input.note?.trim() || null,
      revokedAt: null,
    });
  });
  invalidateStaffUserCache(input.userId);
}

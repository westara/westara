import "server-only";

import { randomBytes } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";

import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { withServiceDb } from "@/lib/db";
import { staffMfa, staffMfaRecoveryCodes } from "@/lib/db/staff-schema";
import {
  formatRecoveryCode,
  normalizeRecoveryCodeInput,
  STAFF_MFA_RECOVERY_CODE_COUNT,
} from "@/lib/ops/staff-mfa-recovery-shared";

const RECOVERY_CHARSET = "abcdefghijklmnopqrstuvwxyz23456789";

function randomRecoveryCodeRaw(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out += RECOVERY_CHARSET[bytes[i] % RECOVERY_CHARSET.length];
  }
  return out;
}

export function generatePlainRecoveryCodes(
  count = STAFF_MFA_RECOVERY_CODE_COUNT,
): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    codes.add(formatRecoveryCode(randomRecoveryCodeRaw()));
  }
  return [...codes];
}

export async function deleteRecoveryCodesForUser(
  userId: string,
): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .delete(staffMfaRecoveryCodes)
      .where(eq(staffMfaRecoveryCodes.userId, userId));
  });
}

export async function storeRecoveryCodes(
  userId: string,
  plainCodes: string[],
): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .delete(staffMfaRecoveryCodes)
      .where(eq(staffMfaRecoveryCodes.userId, userId));

    for (const displayCode of plainCodes) {
      const normalized = normalizeRecoveryCodeInput(displayCode);
      const codeHash = await hashPassword(normalized);
      await db.insert(staffMfaRecoveryCodes).values({
        userId,
        codeHash,
      });
    }
  });
}

export async function createRecoveryCodesForUser(
  userId: string,
): Promise<string[]> {
  const plainCodes = generatePlainRecoveryCodes();
  await storeRecoveryCodes(userId, plainCodes);
  return plainCodes;
}

/**
 * Consumes a recovery code, resets MFA (forces re-setup), returns true when valid.
 */
export async function consumeStaffRecoveryCode(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  const normalized = normalizeRecoveryCodeInput(input.code);
  if (normalized.length < 8) return false;

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        id: staffMfaRecoveryCodes.id,
        codeHash: staffMfaRecoveryCodes.codeHash,
      })
      .from(staffMfaRecoveryCodes)
      .where(
        and(
          eq(staffMfaRecoveryCodes.userId, input.userId),
          isNull(staffMfaRecoveryCodes.usedAt),
        ),
      );

    for (const row of rows) {
      const match = await verifyPassword(normalized, row.codeHash);
      if (!match) continue;

      await db
        .update(staffMfaRecoveryCodes)
        .set({ usedAt: new Date() })
        .where(eq(staffMfaRecoveryCodes.id, row.id));

      await db.delete(staffMfa).where(eq(staffMfa.userId, input.userId));
      await db
        .delete(staffMfaRecoveryCodes)
        .where(eq(staffMfaRecoveryCodes.userId, input.userId));

      return true;
    }

    return false;
  });
}

export async function countUnusedRecoveryCodes(
  userId: string,
): Promise<number> {
  const rows = await withServiceDb(async (db) =>
    db
      .select({ id: staffMfaRecoveryCodes.id })
      .from(staffMfaRecoveryCodes)
      .where(
        and(
          eq(staffMfaRecoveryCodes.userId, userId),
          isNull(staffMfaRecoveryCodes.usedAt),
        ),
      ),
  );
  return rows.length;
}

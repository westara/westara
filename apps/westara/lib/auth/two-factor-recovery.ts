import "server-only";

import { randomBytes } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";

import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  CAPTAIN_TOTP_RECOVERY_CODE_COUNT,
  formatRecoveryCode,
  normalizeRecoveryCodeInput,
} from "@/lib/auth/two-factor-shared";
import { withServiceDb } from "@/lib/db";
import { captainTotpRecoveryCodes } from "@/lib/db/two-factor-schema";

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
  count = CAPTAIN_TOTP_RECOVERY_CODE_COUNT,
): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    codes.add(formatRecoveryCode(randomRecoveryCodeRaw()));
  }
  return [...codes];
}

export async function deleteCaptainRecoveryCodesForUser(
  userId: string,
): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .delete(captainTotpRecoveryCodes)
      .where(eq(captainTotpRecoveryCodes.userId, userId));
  });
}

export async function storeCaptainRecoveryCodes(
  userId: string,
  plainCodes: string[],
): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .delete(captainTotpRecoveryCodes)
      .where(eq(captainTotpRecoveryCodes.userId, userId));

    for (const displayCode of plainCodes) {
      const normalized = normalizeRecoveryCodeInput(displayCode);
      const codeHash = await hashPassword(normalized);
      await db.insert(captainTotpRecoveryCodes).values({
        userId,
        codeHash,
      });
    }
  });
}

export async function createCaptainRecoveryCodesForUser(
  userId: string,
): Promise<string[]> {
  const plainCodes = generatePlainRecoveryCodes();
  await storeCaptainRecoveryCodes(userId, plainCodes);
  return plainCodes;
}

/** Consumes one unused code. Does not disable TOTP. */
export async function consumeCaptainRecoveryCode(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  const normalized = normalizeRecoveryCodeInput(input.code);
  if (normalized.length < 8) return false;

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        id: captainTotpRecoveryCodes.id,
        codeHash: captainTotpRecoveryCodes.codeHash,
      })
      .from(captainTotpRecoveryCodes)
      .where(
        and(
          eq(captainTotpRecoveryCodes.userId, input.userId),
          isNull(captainTotpRecoveryCodes.usedAt),
        ),
      );

    for (const row of rows) {
      const match = await verifyPassword(normalized, row.codeHash);
      if (!match) continue;

      const claimed = await db
        .update(captainTotpRecoveryCodes)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(captainTotpRecoveryCodes.id, row.id),
            isNull(captainTotpRecoveryCodes.usedAt),
          ),
        )
        .returning({ id: captainTotpRecoveryCodes.id });

      if (claimed.length === 0) continue;
      return true;
    }

    return false;
  });
}

export async function countUnusedCaptainRecoveryCodes(
  userId: string,
): Promise<number> {
  const rows = await withServiceDb(async (db) =>
    db
      .select({ id: captainTotpRecoveryCodes.id })
      .from(captainTotpRecoveryCodes)
      .where(
        and(
          eq(captainTotpRecoveryCodes.userId, userId),
          isNull(captainTotpRecoveryCodes.usedAt),
        ),
      ),
  );
  return rows.length;
}

import "server-only";

import { eq } from "drizzle-orm";
import { generateSecret, generateURI, verifySync } from "otplib";
import { cache } from "react";

import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  integrationSecretsEncryptionEnabled,
} from "@/lib/crypto/integration-secrets-core";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { staffMfa } from "@/lib/db/staff-schema";
import {
  createRecoveryCodesForUser,
  deleteRecoveryCodesForUser,
} from "@/lib/ops/staff-mfa-recovery";
import type { StaffMfaStatus } from "@/lib/ops/staff-mfa-shared";

const MFA_ISSUER = "Captain Ops";
/** ±1 TOTP period — avoids false rejects from minor device clock drift. */
const TOTP_EPOCH_TOLERANCE = 30;

function verifyTotp(secret: string, token: string): boolean {
  const result = verifySync({
    secret,
    token: token.trim(),
    epochTolerance: TOTP_EPOCH_TOLERANCE,
  });
  return result.valid;
}

async function loadStaffMfaStatusFromDb(
  userId: string,
): Promise<StaffMfaStatus> {
  const row = await withServiceDb(async (db) =>
    db
      .select({ enabledAt: staffMfa.enabledAt })
      .from(staffMfa)
      .where(eq(staffMfa.userId, userId))
      .limit(1),
  );

  if (!row[0]) return "disabled";
  return row[0].enabledAt ? "enabled" : "pending";
}

const getStaffMfaStatusCached = cache(loadStaffMfaStatusFromDb);

export async function getStaffMfaStatus(
  userId: string,
): Promise<StaffMfaStatus> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    return loadStaffMfaStatusFromDb(userId);
  }
  return getStaffMfaStatusCached(userId);
}

export async function isStaffMfaEnabled(userId: string): Promise<boolean> {
  return (await getStaffMfaStatus(userId)) === "enabled";
}

/** Begin MFA setup — returns otpauth URI for QR display. */
export async function beginStaffMfaSetup(input: {
  userId: string;
  email: string;
}): Promise<{ otpauthUri: string }> {
  // encryptIntegrationSecret passes plaintext through when the key is unset.
  if (!integrationSecretsEncryptionEnabled()) {
    throw new Error("MFA_ENCRYPTION_UNAVAILABLE");
  }
  const secret = generateSecret();
  const secretEnc = encryptIntegrationSecret(secret);
  if (!secretEnc || secretEnc === secret) {
    throw new Error("MFA_ENCRYPTION_UNAVAILABLE");
  }

  await deleteRecoveryCodesForUser(input.userId);

  await withServiceDb(async (db) => {
    await db
      .insert(staffMfa)
      .values({
        userId: input.userId,
        secretEnc,
        enabledAt: null,
      })
      .onConflictDoUpdate({
        target: staffMfa.userId,
        set: {
          secretEnc,
          enabledAt: null,
        },
      });
  });

  const otpauthUri = generateURI({
    issuer: MFA_ISSUER,
    label: input.email,
    secret,
  });

  return { otpauthUri };
}

async function loadStaffMfaSecret(userId: string): Promise<string | null> {
  const row = await withServiceDb(async (db) =>
    db
      .select({ secretEnc: staffMfa.secretEnc })
      .from(staffMfa)
      .where(eq(staffMfa.userId, userId))
      .limit(1),
  );
  if (!row[0]) return null;
  return decryptIntegrationSecret(row[0].secretEnc);
}

/** Complete first-time setup after scanning QR. Returns one-time recovery codes. */
export async function completeStaffMfaSetup(input: {
  userId: string;
  code: string;
}): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false }> {
  const secret = await loadStaffMfaSecret(input.userId);
  if (!secret || !verifyTotp(secret, input.code)) return { ok: false };

  await withServiceDb(async (db) => {
    await db
      .update(staffMfa)
      .set({ enabledAt: new Date() })
      .where(eq(staffMfa.userId, input.userId));
  });

  const recoveryCodes = await createRecoveryCodesForUser(input.userId);
  return { ok: true, recoveryCodes };
}

/** Verify TOTP for an existing session. */
export async function verifyStaffMfaSession(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  const status = await getStaffMfaStatus(input.userId);
  if (status !== "enabled") return false;

  const secret = await loadStaffMfaSecret(input.userId);
  if (!secret) return false;
  return verifyTotp(secret, input.code);
}

export async function disableStaffMfa(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  const ok = await verifyStaffMfaSession(input);
  if (!ok) return false;

  await withServiceDb(async (db) => {
    await db.delete(staffMfa).where(eq(staffMfa.userId, input.userId));
  });
  await deleteRecoveryCodesForUser(input.userId);

  return true;
}

export async function getStaffEmail(userId: string): Promise<string | null> {
  const row = await withServiceDb(async (db) =>
    db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  );
  return row[0]?.email ?? null;
}

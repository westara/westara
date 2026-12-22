import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import { generateSecret, generateURI, verifySync } from "otplib";

import { hashPassword } from "@/lib/auth/password";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import {
  consumeCaptainRecoveryCode,
  countUnusedCaptainRecoveryCodes,
  createCaptainRecoveryCodesForUser,
  generatePlainRecoveryCodes,
} from "@/lib/auth/two-factor-recovery";
import {
  type CaptainTwoFactorSettingsSnapshot,
  type CaptainTwoFactorStatus,
  normalizeRecoveryCodeInput,
} from "@/lib/auth/two-factor-shared";
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
  integrationSecretsEncryptionEnabled,
} from "@/lib/crypto/integration-secrets-core";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import {
  captainTotp,
  captainTotpRecoveryCodes,
} from "@/lib/db/two-factor-schema";
import { userHasFeature } from "@/lib/entitlements/access";

const MFA_ISSUER = "Westara";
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

export async function userHasCaptainTwoFactorEntitlement(
  userId: string,
): Promise<boolean> {
  return userHasFeature(userId, "two_factor");
}

export async function getCaptainTwoFactorStatus(
  userId: string,
): Promise<CaptainTwoFactorStatus> {
  const row = await withServiceDb(async (db) =>
    db
      .select({ enabledAt: captainTotp.enabledAt })
      .from(captainTotp)
      .where(eq(captainTotp.userId, userId))
      .limit(1),
  );

  if (!row[0]) return "disabled";
  return row[0].enabledAt ? "enabled" : "pending";
}

export async function isCaptainTwoFactorEnabled(
  userId: string,
): Promise<boolean> {
  return (await getCaptainTwoFactorStatus(userId)) === "enabled";
}

export async function getCaptainTwoFactorSettings(
  userId: string,
): Promise<CaptainTwoFactorSettingsSnapshot> {
  const [entitled, status, unusedRecoveryCodes] = await Promise.all([
    userHasCaptainTwoFactorEntitlement(userId),
    getCaptainTwoFactorStatus(userId),
    countUnusedCaptainRecoveryCodes(userId),
  ]);
  return { entitled, status, unusedRecoveryCodes };
}

async function loadCaptainTotpSecretRow(
  userId: string,
): Promise<{ secretEnc: string; secret: string | null } | null> {
  const row = await withServiceDb(async (db) =>
    db
      .select({ secretEnc: captainTotp.secretEnc })
      .from(captainTotp)
      .where(eq(captainTotp.userId, userId))
      .limit(1),
  );
  if (!row[0]) return null;
  return {
    secretEnc: row[0].secretEnc,
    secret: decryptIntegrationSecret(row[0].secretEnc),
  };
}

async function loadCaptainTotpSecret(userId: string): Promise<string | null> {
  const row = await loadCaptainTotpSecretRow(userId);
  return row?.secret ?? null;
}

const TOTP_ENC_PREFIX = "enc:v1:";

export class CaptainTwoFactorProofError extends Error {
  readonly code: "TWO_FACTOR_REQUIRED" | "INVALID_TWO_FACTOR";

  constructor(code: CaptainTwoFactorProofError["code"]) {
    super(code);
    this.name = "CaptainTwoFactorProofError";
    this.code = code;
  }
}

export async function beginCaptainTwoFactorSetup(input: {
  userId: string;
  email: string;
}): Promise<{ otpauthUri: string }> {
  if (!integrationSecretsEncryptionEnabled()) {
    throw new Error("MFA_ENCRYPTION_UNAVAILABLE");
  }
  const secret = generateSecret();
  const secretEnc = encryptIntegrationSecret(secret);
  if (!secretEnc?.startsWith(TOTP_ENC_PREFIX)) {
    throw new Error("MFA_ENCRYPTION_UNAVAILABLE");
  }

  await withServiceDb(async (db) => {
    try {
      await db.insert(captainTotp).values({
        userId: input.userId,
        secretEnc,
        enabledAt: null,
      });
      return;
    } catch (error) {
      if (!isPostgresUniqueViolation(error)) throw error;
    }
    const updated = await db
      .update(captainTotp)
      .set({
        secretEnc,
        enabledAt: null,
      })
      .where(
        and(
          eq(captainTotp.userId, input.userId),
          isNull(captainTotp.enabledAt),
        ),
      )
      .returning({ userId: captainTotp.userId });
    if (updated.length === 0) {
      throw new Error("TWO_FACTOR_ALREADY_ENABLED");
    }
  });

  const otpauthUri = generateURI({
    issuer: MFA_ISSUER,
    label: input.email,
    secret,
  });

  return { otpauthUri };
}

export async function completeCaptainTwoFactorSetup(input: {
  userId: string;
  code: string;
}): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false }> {
  const loaded = await loadCaptainTotpSecretRow(input.userId);
  if (!loaded?.secret || !verifyTotp(loaded.secret, input.code)) {
    return { ok: false };
  }
  const verifiedSecretEnc = loaded.secretEnc;

  const recoveryCodes = generatePlainRecoveryCodes();
  const hashes = await Promise.all(
    recoveryCodes.map((displayCode) =>
      hashPassword(normalizeRecoveryCodeInput(displayCode)),
    ),
  );

  const committed = await withServiceDbTransaction(async (db) => {
    const enabled = await db
      .update(captainTotp)
      .set({ enabledAt: new Date() })
      .where(
        and(
          eq(captainTotp.userId, input.userId),
          eq(captainTotp.secretEnc, verifiedSecretEnc),
          isNull(captainTotp.enabledAt),
        ),
      )
      .returning({ userId: captainTotp.userId });
    if (enabled.length === 0) return false;

    await db
      .delete(captainTotpRecoveryCodes)
      .where(eq(captainTotpRecoveryCodes.userId, input.userId));
    for (const codeHash of hashes) {
      await db.insert(captainTotpRecoveryCodes).values({
        userId: input.userId,
        codeHash,
      });
    }
    await db
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
      .where(eq(users.id, input.userId));
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    await revokeActiveCaptainSessions(db, input.userId);
    return true;
  });

  if (!committed) return { ok: false };
  invalidateUserTokenVersionCache(input.userId);
  return { ok: true, recoveryCodes };
}

export async function verifyCaptainTwoFactorSession(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  const status = await getCaptainTwoFactorStatus(input.userId);
  if (status !== "enabled") return false;

  const secret = await loadCaptainTotpSecret(input.userId);
  if (!secret) return false;
  return verifyTotp(secret, input.code);
}

export async function proveCaptainTwoFactor(input: {
  userId: string;
  code: string;
  recovery?: boolean;
}): Promise<boolean> {
  if (input.recovery) {
    const status = await getCaptainTwoFactorStatus(input.userId);
    if (status !== "enabled") return false;
    return consumeCaptainRecoveryCode({
      userId: input.userId,
      code: input.code,
    });
  }
  return verifyCaptainTwoFactorSession(input);
}

/** Require a live TOTP or recovery code when 2FA is enrolled (step-up). */
export async function assertCaptainTwoFactorProof(input: {
  userId: string;
  code?: string | null;
  recovery?: boolean;
}): Promise<void> {
  const enabled = await isCaptainTwoFactorEnabled(input.userId);
  if (!enabled) return;
  const code = input.code?.trim() ?? "";
  if (!code) {
    throw new CaptainTwoFactorProofError("TWO_FACTOR_REQUIRED");
  }
  const ok = await proveCaptainTwoFactor({
    userId: input.userId,
    code,
    recovery: input.recovery,
  });
  if (!ok) {
    throw new CaptainTwoFactorProofError("INVALID_TWO_FACTOR");
  }
}

export async function disableCaptainTwoFactor(input: {
  userId: string;
  code: string;
  recovery?: boolean;
}): Promise<boolean> {
  const ok = await proveCaptainTwoFactor(input);
  if (!ok) return false;

  await withServiceDbTransaction(async (db) => {
    await db.delete(captainTotp).where(eq(captainTotp.userId, input.userId));
    await db
      .delete(captainTotpRecoveryCodes)
      .where(eq(captainTotpRecoveryCodes.userId, input.userId));
    await db
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
      .where(eq(users.id, input.userId));
    const { revokeActiveCaptainSessions } = await import(
      "@/lib/auth/captain-sessions"
    );
    await revokeActiveCaptainSessions(db, input.userId);
  });
  invalidateUserTokenVersionCache(input.userId);
  return true;
}

export async function regenerateCaptainRecoveryCodes(input: {
  userId: string;
  code: string;
}): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false }> {
  const ok = await verifyCaptainTwoFactorSession(input);
  if (!ok) return { ok: false };
  const recoveryCodes = await createCaptainRecoveryCodesForUser(input.userId);
  return { ok: true, recoveryCodes };
}

export async function verifyCaptainTwoFactorLogin(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  return verifyCaptainTwoFactorSession(input);
}

export async function verifyCaptainTwoFactorLoginRecovery(input: {
  userId: string;
  code: string;
}): Promise<boolean> {
  const status = await getCaptainTwoFactorStatus(input.userId);
  if (status !== "enabled") return false;
  return consumeCaptainRecoveryCode(input);
}

export async function getCaptainEmailForTwoFactor(
  userId: string,
): Promise<string | null> {
  const row = await withServiceDb(async (db) =>
    db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  );
  return row[0]?.email ?? null;
}

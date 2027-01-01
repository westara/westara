import "server-only";

import {
  type AuthenticatorTransport,
  generateRegistrationOptions,
  type PublicKeyCredentialCreationOptionsJSON,
  type RegistrationResponseJSON,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { and, asc, count, eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  consumePasskeyChallenge,
  deletePasskeyConfirmGrants,
  storePasskeyChallenge,
} from "@/lib/auth/passkey-challenge";
import type { PasskeyRelyingParty } from "@/lib/auth/passkey-relying-party";
import {
  PASSKEY_CHALLENGE_TTL_MS,
  PASSKEYS_PER_CAPTAIN_MAX,
  type PasskeyListItem,
} from "@/lib/auth/passkey-shared";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { logger } from "@/lib/logger";
import type { PasskeyAddResponse } from "@/lib/validations/passkeys";

/** The account id as 16 raw bytes: opaque, and the same for every passkey. */
export function passkeyUserHandle(userId: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.from(userId.replaceAll("-", ""), "hex"));
}

export async function listPasskeys(userId: string): Promise<PasskeyListItem[]> {
  const rows = await withServiceDb((db) =>
    db
      .select({
        id: captainPasskeys.id,
        name: captainPasskeys.name,
        createdAt: captainPasskeys.createdAt,
        lastUsedAt: captainPasskeys.lastUsedAt,
      })
      .from(captainPasskeys)
      .where(eq(captainPasskeys.userId, userId))
      .orderBy(asc(captainPasskeys.createdAt), asc(captainPasskeys.id)),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));
}

/** What the browser needs to make a passkey. The challenge is stored. */
export async function startPasskeyRegistration(input: {
  userId: string;
  browserKey: string;
  rp: PasskeyRelyingParty;
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const { userId, rp } = input;
  const [user, existing] = await withServiceDb(async (db) => {
    const [row] = await db
      .select({ email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const passkeys = await db
      .select({
        credentialId: captainPasskeys.credentialId,
        transports: captainPasskeys.transports,
      })
      .from(captainPasskeys)
      .where(eq(captainPasskeys.userId, userId));
    return [row, passkeys] as const;
  });
  if (!user) throw new DomainError("PASSKEY_INVALID");
  if (existing.length >= PASSKEYS_PER_CAPTAIN_MAX) {
    throw new DomainError("PASSKEY_LIMIT");
  }

  const options = await generateRegistrationOptions({
    rpID: rp.id,
    rpName: rp.name,
    userID: passkeyUserHandle(userId),
    userName: user.email,
    userDisplayName: givenDisplayName(user.name) || user.email,
    timeout: PASSKEY_CHALLENGE_TTL_MS,
    // No device make or model: we neither need nor store it.
    attestationType: "none",
    // Stored on the device with the account, so sign-in needs no address.
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    excludeCredentials: existing.map((row) => ({
      id: row.credentialId,
      transports: row.transports as AuthenticatorTransport[],
    })),
  });
  await storePasskeyChallenge({
    challenge: options.challenge,
    purpose: { kind: "register", userId },
    browserKey: input.browserKey,
  });
  return options;
}

/** Checks the new passkey and stores it. Throws a `PASSKEY_…` DomainError. */
export async function finishPasskeyRegistration(input: {
  userId: string;
  name: string;
  response: PasskeyAddResponse;
  browserKey: string | undefined;
  rp: PasskeyRelyingParty;
}): Promise<PasskeyListItem> {
  const { userId, name, rp } = input;
  let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
  try {
    verification = await verifyRegistrationResponse({
      response: input.response as RegistrationResponseJSON,
      expectedChallenge: (challenge) =>
        consumePasskeyChallenge({
          challenge,
          purpose: { kind: "register", userId },
          browserKey: input.browserKey,
        }),
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: true,
    });
  } catch (error) {
    logger.warn("auth.passkey.add_refused", {
      userId,
      reason: error instanceof Error ? error.message : String(error),
    });
    throw new DomainError("PASSKEY_INVALID");
  }
  if (!verification.verified || !verification.registrationInfo.userVerified) {
    throw new DomainError("PASSKEY_INVALID");
  }
  const { credential } = verification.registrationInfo;

  const row = await withServiceDbTransaction(async (db) => {
    // One add at a time per person, so the limit holds. The same lock waits
    // for an email change, which takes every passkey with it.
    const [account] = await db
      .select({ emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!account || (isSaaS() && !account.emailVerified)) {
      throw new DomainError("PASSKEY_INVALID");
    }
    const [owned] = await db
      .select({ n: count() })
      .from(captainPasskeys)
      .where(eq(captainPasskeys.userId, userId));
    if ((owned?.n ?? 0) >= PASSKEYS_PER_CAPTAIN_MAX) {
      throw new DomainError("PASSKEY_LIMIT");
    }
    const [inserted] = await db
      .insert(captainPasskeys)
      .values({
        userId,
        name,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString("base64url"),
        counter: credential.counter,
        transports: credential.transports ?? [],
      })
      .onConflictDoNothing({ target: captainPasskeys.credentialId })
      .returning({
        id: captainPasskeys.id,
        name: captainPasskeys.name,
        createdAt: captainPasskeys.createdAt,
      });
    return inserted;
  });
  if (!row) throw new DomainError("PASSKEY_INVALID");
  logger.info("auth.passkey.added", { userId, passkeyId: row.id });
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: null,
  };
}

export async function renamePasskey(input: {
  userId: string;
  passkeyId: string;
  name: string;
}): Promise<boolean> {
  const rows = await withServiceDb((db) =>
    db
      .update(captainPasskeys)
      .set({ name: input.name })
      .where(
        and(
          eq(captainPasskeys.id, input.passkeyId),
          eq(captainPasskeys.userId, input.userId),
        ),
      )
      .returning({ id: captainPasskeys.id }),
  );
  return rows.length > 0;
}

/** Returns the name for the notice, or null when it is not this person's. */
export async function removePasskey(input: {
  userId: string;
  passkeyId: string;
}): Promise<string | null> {
  const [row] = await withServiceDb((db) =>
    db
      .delete(captainPasskeys)
      .where(
        and(
          eq(captainPasskeys.id, input.passkeyId),
          eq(captainPasskeys.userId, input.userId),
        ),
      )
      .returning({ name: captainPasskeys.name }),
  );
  if (!row) return null;
  // A lost device may have confirmed a moment ago. Its passkey is gone now.
  await deletePasskeyConfirmGrants(input.userId);
  logger.info("auth.passkey.removed", {
    userId: input.userId,
    passkeyId: input.passkeyId,
  });
  return row.name;
}

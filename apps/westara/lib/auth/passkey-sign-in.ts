import "server-only";

import {
  generateAuthenticationOptions,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/server";
import { eq } from "drizzle-orm";

import {
  accountMaySignIn,
  checkPasskeyAnswer,
  passkeyAnswerColumns,
} from "@/lib/auth/passkey-answer";
import {
  consumePasskeySignInToken,
  issuePasskeySignInToken,
  storePasskeyChallenge,
} from "@/lib/auth/passkey-challenge";
import type { PasskeyRelyingParty } from "@/lib/auth/passkey-relying-party";
import { PASSKEY_CHALLENGE_TTL_MS } from "@/lib/auth/passkey-shared";
import { resolvePasskeysEnabled } from "@/lib/auth/passkey-switch";
import { passkeyUserHandle } from "@/lib/auth/passkeys";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { logger } from "@/lib/logger";
import type { PasskeySignInResponse } from "@/lib/validations/passkeys";

/**
 * Passkey sign-in, first half: check the device's answer and swap it for a
 * one-time token. The `passkey` provider spends that token.
 *
 * The device picks the account, so nobody types an address here and no answer
 * says whether one exists.
 */

export async function startPasskeySignIn(input: {
  browserKey: string;
  rp: PasskeyRelyingParty;
}): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const options = await generateAuthenticationOptions({
    rpID: input.rp.id,
    timeout: PASSKEY_CHALLENGE_TTL_MS,
    userVerification: "required",
  });
  await storePasskeyChallenge({
    challenge: options.challenge,
    purpose: { kind: "sign-in" },
    browserKey: input.browserKey,
  });
  return options;
}

/** A one-time sign-in token, or null for every kind of refusal. */
export async function verifyPasskeySignIn(input: {
  response: PasskeySignInResponse;
  browserKey: string | undefined;
  rp: PasskeyRelyingParty;
}): Promise<string | null> {
  const { response, rp } = input;
  const [passkey] = await withServiceDb((db) =>
    db
      .select(passkeyAnswerColumns)
      .from(captainPasskeys)
      .innerJoin(users, eq(users.id, captainPasskeys.userId))
      .where(eq(captainPasskeys.credentialId, response.id))
      .limit(1),
  );
  if (!passkey) {
    logger.info("auth.passkey.refused", { reason: "unknown_passkey" });
    return null;
  }
  const refuse = (reason: string) => {
    logger.warn("auth.passkey.refused", { userId: passkey.userId, reason });
    return null;
  };

  const answer = await checkPasskeyAnswer({
    response,
    passkey,
    purpose: { kind: "sign-in" },
    browserKey: input.browserKey,
    rp,
  });
  if (!answer.ok) return refuse(answer.reason);
  // Nobody typed an address, so the device must name the account itself.
  const owner = Buffer.from(passkeyUserHandle(passkey.userId));
  if (response.response.userHandle !== owner.toString("base64url")) {
    return refuse("other_account");
  }
  if (!accountMaySignIn(passkey)) return refuse("account_closed");

  await withServiceDb((db) =>
    db
      .update(captainPasskeys)
      .set({ counter: answer.counter })
      .where(eq(captainPasskeys.id, passkey.id)),
  );
  return issuePasskeySignInToken(passkey.id);
}

/**
 * Second half: the account behind a one-time token. Reads the account again,
 * so a passkey removed or a login disabled in between does not get in. The
 * same goes for passkeys turned off in between.
 */
export async function redeemPasskeySignIn(
  token: unknown,
): Promise<{ id: string; email: string; name: string | null } | null> {
  if (typeof token !== "string") return null;
  if (!(await resolvePasskeysEnabled())) return null;
  const passkeyId = await consumePasskeySignInToken(token);
  if (!passkeyId) return null;
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        passwordHash: users.passwordHash,
        emailVerified: users.emailVerified,
      })
      .from(captainPasskeys)
      .innerJoin(users, eq(users.id, captainPasskeys.userId))
      .where(eq(captainPasskeys.id, passkeyId))
      .limit(1);
    if (!row || !accountMaySignIn(row)) return null;
    await db
      .update(captainPasskeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(captainPasskeys.id, passkeyId));
    return { id: row.id, email: row.email, name: row.name };
  });
}

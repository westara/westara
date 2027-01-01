import "server-only";

import {
  type AuthenticatorTransport,
  generateAuthenticationOptions,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/server";
import { and, eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  accountMaySignIn,
  checkPasskeyAnswer,
  passkeyAnswerColumns,
} from "@/lib/auth/passkey-answer";
import {
  issuePasskeyConfirmGrant,
  type PasskeyConfirmer,
  storePasskeyChallenge,
} from "@/lib/auth/passkey-challenge";
import type { PasskeyRelyingParty } from "@/lib/auth/passkey-relying-party";
import { PASSKEY_CHALLENGE_TTL_MS } from "@/lib/auth/passkey-shared";
import { passkeyUserHandle } from "@/lib/auth/passkeys";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { logger } from "@/lib/logger";
import type { PasskeySignInResponse } from "@/lib/validations/passkeys";

/**
 * "Confirm with passkey": someone signed in for a while shows that it is still
 * them. This is not a sign-in. Only this account's own passkeys count, and the
 * session keeps its account, its device row and its sign-in time.
 */
export async function startPasskeyConfirm(input: {
  who: PasskeyConfirmer;
  browserKey: string;
  rp: PasskeyRelyingParty;
}): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const { who, rp } = input;
  const own = await withServiceDb((db) =>
    db
      .select({
        id: captainPasskeys.credentialId,
        transports: captainPasskeys.transports,
      })
      .from(captainPasskeys)
      .where(eq(captainPasskeys.userId, who.userId)),
  );
  // An empty list would let the device offer every passkey it has.
  if (own.length === 0) throw new DomainError("PASSKEY_UNAVAILABLE");
  const options = await generateAuthenticationOptions({
    rpID: rp.id,
    timeout: PASSKEY_CHALLENGE_TTL_MS,
    userVerification: "required",
    allowCredentials: own.map((row) => ({
      id: row.id,
      transports: row.transports as AuthenticatorTransport[],
    })),
  });
  await storePasskeyChallenge({
    challenge: options.challenge,
    purpose: { kind: "confirm", ...who },
    browserKey: input.browserKey,
  });
  return options;
}

/** A grant for one change, or null for every kind of refusal. */
export async function finishPasskeyConfirm(input: {
  who: PasskeyConfirmer;
  response: PasskeySignInResponse;
  browserKey: string | undefined;
  rp: PasskeyRelyingParty;
}): Promise<string | null> {
  const { who, response, rp } = input;
  const { userId } = who;
  const refuse = (reason: string) => {
    logger.warn("auth.passkey.confirm_refused", { userId, reason });
    return null;
  };
  const [passkey] = await withServiceDb((db) =>
    db
      .select(passkeyAnswerColumns)
      .from(captainPasskeys)
      .innerJoin(users, eq(users.id, captainPasskeys.userId))
      .where(
        and(
          eq(captainPasskeys.credentialId, response.id),
          eq(captainPasskeys.userId, userId),
        ),
      )
      .limit(1),
  );
  if (!passkey) return refuse("not_own_passkey");
  const answer = await checkPasskeyAnswer({
    response,
    passkey,
    purpose: { kind: "confirm", ...who },
    browserKey: input.browserKey,
    rp,
  });
  if (!answer.ok) return refuse(answer.reason);
  // Asked for by name, a device may leave the account out. It may not name
  // another one.
  const named = response.response.userHandle;
  const owner = Buffer.from(passkeyUserHandle(userId)).toString("base64url");
  if (named && named !== owner) return refuse("other_account");
  if (!accountMaySignIn(passkey)) return refuse("account_closed");

  const grant = await issuePasskeyConfirmGrant(who, {
    id: passkey.id,
    counter: answer.counter,
  });
  if (!grant) return refuse("passkey_removed");
  logger.info("auth.passkey.confirmed", { userId, passkeyId: passkey.id });
  return grant;
}

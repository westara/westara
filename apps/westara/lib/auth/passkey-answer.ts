import "server-only";

import {
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

import { isDisabledPasswordHash } from "@/lib/auth/account-disabled-shared";
import {
  consumePasskeyChallenge,
  type PasskeyChallengePurpose,
} from "@/lib/auth/passkey-challenge";
import type { PasskeyRelyingParty } from "@/lib/auth/passkey-relying-party";
import { users } from "@/lib/db/auth-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { isSaaS } from "@/lib/deployment/mode";
import type { PasskeySignInResponse } from "@/lib/validations/passkeys";

/** What both checks read: the saved passkey and the state of its account. */
export const passkeyAnswerColumns = {
  id: captainPasskeys.id,
  userId: captainPasskeys.userId,
  credentialId: captainPasskeys.credentialId,
  publicKey: captainPasskeys.publicKey,
  counter: captainPasskeys.counter,
  transports: captainPasskeys.transports,
  passwordHash: users.passwordHash,
  emailVerified: users.emailVerified,
};

type PasskeyAccount = {
  passwordHash: string | null;
  emailVerified: Date | null;
};

export type StoredPasskey = PasskeyAccount & {
  id: string;
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: string[];
};

/** The same doors as a password sign-in. */
export function accountMaySignIn(account: PasskeyAccount): boolean {
  if (isDisabledPasswordHash(account.passwordHash)) return false;
  return !isSaaS() || account.emailVerified != null;
}

/**
 * The device's answer against one saved passkey. Spends the challenge, which
 * must have been handed out for this purpose. The caller decides whose passkey
 * may answer.
 */
export async function checkPasskeyAnswer(input: {
  response: PasskeySignInResponse;
  passkey: StoredPasskey;
  purpose: PasskeyChallengePurpose;
  browserKey: string | undefined;
  rp: PasskeyRelyingParty;
}): Promise<{ ok: true; counter: number } | { ok: false; reason: string }> {
  const { passkey, rp } = input;
  let result: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
  try {
    result = await verifyAuthenticationResponse({
      response: input.response as AuthenticationResponseJSON,
      expectedChallenge: (challenge) =>
        consumePasskeyChallenge({
          challenge,
          purpose: input.purpose,
          browserKey: input.browserKey,
        }),
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")),
        // A counter that moves must keep moving. 0 means "not used": synced
        // passkeys always report it, so it never locks anyone out.
        counter: passkey.counter,
        transports: passkey.transports as AuthenticatorTransport[],
      },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, reason };
  }
  // The passkey stands for the person only if the device checked them.
  if (!result.verified || !result.authenticationInfo.userVerified) {
    return { ok: false, reason: "not_verified" };
  }
  return { ok: true, counter: result.authenticationInfo.newCounter };
}

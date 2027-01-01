import "server-only";

import {
  type PasskeyRelyingParty,
  passkeyRelyingParty,
} from "@/lib/auth/passkey-relying-party";
import { isSovereign } from "@/lib/deployment/mode";
import { policyPasskeysEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

/**
 * The Ops switch on `/ops/auth`. Self-hosted installs have no Ops pages, so
 * nobody there could turn it back on: always true.
 */
export async function resolvePasskeysEnabled(): Promise<boolean> {
  if (isSovereign()) return true;
  return withPlatformPolicy(() => policyPasskeysEnabled());
}

/**
 * The host to sign in or add a passkey with. Null where passkeys cannot work
 * and while Ops has them off. Renaming and removing never ask for it.
 */
export async function activePasskeyHost(): Promise<PasskeyRelyingParty | null> {
  const rp = passkeyRelyingParty();
  if (!rp) return null;
  return (await resolvePasskeysEnabled()) ? rp : null;
}

import "server-only";

import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { logger } from "@/lib/logger";

/** Longest name the profile takes. */
const NAME_MAX_LENGTH = 80;

/**
 * Someone without a name linked Google or Apple. Apple sends the name this
 * one time, so take it now. A name that is already there stays, and the link
 * never fails over it.
 */
export async function keepNameFromLinkedProvider(
  userId: string,
  name: string | null | undefined,
): Promise<void> {
  const given = givenDisplayName(name).slice(0, NAME_MAX_LENGTH).trim();
  if (!given) return;
  try {
    const { getCaptainProfile, updateCaptainProfile } = await import(
      "@/lib/captain/profile"
    );
    const { displayName } = await getCaptainProfile(userId);
    if (givenDisplayName(displayName)) return;
    await updateCaptainProfile(userId, { displayName: given });
  } catch (error) {
    logger.warn("auth.link_account.name_failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

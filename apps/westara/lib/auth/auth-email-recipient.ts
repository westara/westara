import "server-only";

import { eq } from "drizzle-orm";

import { captainMailGreetingName } from "@/lib/auth/auth-email-copy-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { logger } from "@/lib/logger";

export type AuthEmailRecipient = {
  /** `null` when the lookup failed, so the caller must not guess. */
  exists: boolean | null;
  /** Real name for the greeting, or null. */
  name: string | null;
};

/**
 * Who a transactional letter goes to. A failed read never blocks the letter.
 */
export async function lookupAuthEmailRecipient(
  email: string,
): Promise<AuthEmailRecipient> {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) return { exists: null, name: null };
  try {
    const [row] = await withServiceDb((db) =>
      db
        .select({ name: users.name, displayName: profiles.displayName })
        .from(users)
        .leftJoin(profiles, eq(profiles.id, users.id))
        .where(eq(users.email, normalized))
        .limit(1),
    );
    return { exists: Boolean(row), name: captainMailGreetingName(row ?? {}) };
  } catch (error) {
    logger.warn("auth.email_greeting_lookup_failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { exists: null, name: null };
  }
}

/** Real name for a transactional greeting, or null. */
export async function lookupAuthEmailGreetingName(
  email: string,
): Promise<string | null> {
  return (await lookupAuthEmailRecipient(email)).name;
}

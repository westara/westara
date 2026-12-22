import "server-only";

import { eq } from "drizzle-orm";

import { captainMailGreetingName } from "@/lib/auth/auth-email-copy-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { logger } from "@/lib/logger";

/**
 * Real name for a transactional greeting. A missing row or a failed read
 * returns null so the letter still sends.
 */
export async function lookupAuthEmailGreetingName(
  email: string,
): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@")) return null;
  try {
    const [row] = await withServiceDb((db) =>
      db
        .select({ name: users.name, displayName: profiles.displayName })
        .from(users)
        .leftJoin(profiles, eq(profiles.id, users.id))
        .where(eq(users.email, normalized))
        .limit(1),
    );
    return captainMailGreetingName(row ?? {});
  } catch (error) {
    logger.warn("auth.email_greeting_lookup_failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

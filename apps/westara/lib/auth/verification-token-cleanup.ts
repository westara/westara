import "server-only";

import { eq } from "drizzle-orm";

import { verificationTokens } from "@/lib/db/auth-schema";
import type { CaptainDb } from "@/lib/db/connection";

/**
 * Drops outstanding magic-link and email-verification rows for this address.
 * Consumed markers use `verified:${email}` and are left in place.
 */
export async function deleteOutstandingVerificationTokens(
  db: CaptainDb,
  email: string,
): Promise<void> {
  const identifier = email.trim().toLowerCase();
  if (!identifier) return;
  await db
    .delete(verificationTokens)
    .where(eq(verificationTokens.identifier, identifier));
}

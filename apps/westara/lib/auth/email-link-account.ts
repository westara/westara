import "server-only";

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";

import type { EmailLinkRequest } from "@/lib/auth/email-link-handoff-shared";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { isHouseholdInviteJoinCallback } from "@/lib/household/household-invite-auth-shared";
import { logger } from "@/lib/logger";

/**
 * Drop a password that was set before anyone proved the mailbox.
 *
 * Anyone can register someone else's address with a password of their own. If
 * the real owner later signs in by link, NextAuth marks the address verified,
 * and that foreign password would start to work. The link is the first proof of
 * ownership, so everything set before it goes. The owner can set a new one.
 *
 * SaaS only: self-hosted accounts may sign in without a verified address.
 */
export async function dropUnprovenPassword(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !isSaaS()) return false;
  const [dropped] = await withServiceDb((db) =>
    db
      .update(users)
      .set({
        passwordHash: null,
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(
        and(
          eq(users.email, normalized),
          isNull(users.emailVerified),
          isNotNull(users.passwordHash),
        ),
      )
      .returning({ id: users.id }),
  );
  if (!dropped) return false;
  invalidateUserTokenVersionCache(dropped.id);
  logger.info("auth.magic_link.unproven_password_dropped", {
    userId: dropped.id,
  });
  return true;
}

/** Invitation code from the link. A household invite is not a referral. */
export function invitationCodeFromEmailLink(
  link: EmailLinkRequest | undefined,
): string | null {
  if (!link || isHouseholdInviteJoinCallback(link.callbackPath)) return null;
  return link.signup?.invitationCode ?? null;
}

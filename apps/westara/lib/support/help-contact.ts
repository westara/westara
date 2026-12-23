import "server-only";

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  supportTicketMessages,
  supportTickets,
} from "@/lib/db/support-tickets-schema";
import {
  getHouseholdForDataScope,
  getPrimaryHouseholdForUser,
} from "@/lib/entitlements/household";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import { logger } from "@/lib/logger";
import { sendHelpContactConfirmation } from "@/lib/support/help-contact-email";
import {
  type HelpContactInput,
  helpContactIdempotencySeed,
  helpContactSlaDueAt,
  isContractRelevantCategory,
} from "@/lib/support/help-contact-shared";

export type HelpContactPrefill = {
  name: string | null;
  email: string;
  planId: string | null;
};

/** Signed-in requester facts for the form header and the ticket row. */
export async function getHelpContactPrefill(
  userId: string,
): Promise<HelpContactPrefill | null> {
  const [user, entitlements] = await Promise.all([
    withServiceDb(async (db) => {
      const [row] = await db
        .select({ name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row ?? null;
    }),
    getEntitlementsForUser(userId).catch(() => null),
  ]);
  if (!user) return null;
  return {
    name: givenDisplayName(user.name) || null,
    email: user.email,
    planId: entitlements?.planId ?? null,
  };
}

export type HelpContactResult = { ref: string; duplicate: boolean };

export async function createHelpContactTicket(
  userId: string,
  input: HelpContactInput,
  locale: string,
  now: Date = new Date(),
): Promise<HelpContactResult | null> {
  const prefill = await getHelpContactPrefill(userId);
  if (!prefill) return null;
  const household =
    (await getHouseholdForDataScope(userId).catch(() => null)) ??
    (await getPrimaryHouseholdForUser(userId).catch(() => null));
  const idempotencyKey = createHash("sha256")
    .update(helpContactIdempotencySeed(userId, input, now))
    .digest("hex");

  const result = await withServiceDb(async (db) => {
    const [created] = await db
      .insert(supportTickets)
      .values({
        category: input.category,
        source: "in_app",
        subject: input.subject,
        email: prefill.email,
        name: prefill.name,
        locale,
        userId,
        householdId: household?.id ?? null,
        idempotencyKey,
        slaDueAt: helpContactSlaDueAt(now),
        contractRelevant: isContractRelevantCategory(input.category),
        planHint: prefill.planId,
      })
      .onConflictDoNothing({ target: supportTickets.idempotencyKey })
      .returning({ id: supportTickets.id, ref: supportTickets.ref });

    if (!created) {
      const [existing] = await db
        .select({ ref: supportTickets.ref })
        .from(supportTickets)
        .where(eq(supportTickets.idempotencyKey, idempotencyKey))
        .limit(1);
      return existing ? { ref: existing.ref, duplicate: true } : null;
    }

    await db.insert(supportTicketMessages).values({
      ticketId: created.id,
      kind: "inbound",
      bodyText: input.message,
    });
    return { ref: created.ref, duplicate: false };
  });

  if (!result || result.duplicate) return result;
  try {
    const sent = await sendHelpContactConfirmation({
      ref: result.ref,
      to: prefill.email,
      locale,
      message: input.message,
      userId,
    });
    if (sent) {
      await withServiceDb(async (db) => {
        await db
          .update(supportTickets)
          .set({ confirmationSentAt: new Date() })
          .where(eq(supportTickets.ref, result.ref));
      });
    }
  } catch (err) {
    logger.warn("support.confirmation.failed", {
      ref: result.ref,
      error: err instanceof Error ? err.message : "unknown",
    });
  }
  return result;
}

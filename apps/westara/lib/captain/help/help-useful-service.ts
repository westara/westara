import "server-only";

import { withUserDb } from "@/lib/db";
import { helpArticleVotes } from "@/lib/db/domain-schema";

import type { HelpUsefulValue } from "./help-useful-shared";

/**
 * Persist a captain's yes/no vote for a Help & Learn guide.
 * Idempotent upsert on (user_id, item_id).
 */
export async function upsertHelpArticleVote(input: {
  userId: string;
  itemId: string;
  value: HelpUsefulValue;
}): Promise<void> {
  const now = new Date();
  await withUserDb(input.userId, async (db) => {
    await db
      .insert(helpArticleVotes)
      .values({
        userId: input.userId,
        itemId: input.itemId,
        value: input.value,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [helpArticleVotes.userId, helpArticleVotes.itemId],
        set: {
          value: input.value,
          updatedAt: now,
        },
      });
  });
}

import "server-only";

import { getPublicChangelogSource } from "@captain/marketing-shared/changelog-shared";
import { and, eq } from "drizzle-orm";

import {
  selectCurrentWhatsNewRelease,
  validateWhatsNewDismiss,
  validateWhatsNewVote,
} from "@/lib/captain/whats-new/whats-new-shared";
import type {
  WhatsNewSavedVote,
  WhatsNewSheetModel,
  WhatsNewVoteValue,
} from "@/lib/captain/whats-new/whats-new-sheet-shared";
import { withUserDb } from "@/lib/db";
import { profiles } from "@/lib/db/auth-schema";
import { whatsNewDismissals, whatsNewVotes } from "@/lib/db/domain-schema";

function asVoteValue(value: string): WhatsNewVoteValue | null {
  return value === "up" || value === "down" ? value : null;
}

/**
 * Newest unseen LIVE release for this captain, or null.
 * Does not read or log vote comments until a release is selected,
 * and the returned comment is only that captain's own text.
 */
export async function loadWhatsNewRelease(
  userId: string,
  locale: string,
): Promise<WhatsNewSheetModel | null> {
  return withUserDb(userId, async (db) => {
    const [[profile], dismissed] = await Promise.all([
      db
        .select({ createdAt: profiles.createdAt })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1),
      db
        .select({ releaseId: whatsNewDismissals.releaseId })
        .from(whatsNewDismissals)
        .where(eq(whatsNewDismissals.userId, userId)),
    ]);

    if (!profile?.createdAt) return null;

    const model = selectCurrentWhatsNewRelease(
      locale,
      profile.createdAt,
      dismissed.map((row) => row.releaseId),
    );
    if (!model) return null;

    const votes = await db
      .select({
        releaseId: whatsNewVotes.releaseId,
        updateId: whatsNewVotes.updateId,
        value: whatsNewVotes.value,
        comment: whatsNewVotes.comment,
      })
      .from(whatsNewVotes)
      .where(eq(whatsNewVotes.userId, userId));

    const saved = new Map<string, WhatsNewSavedVote>();
    for (const row of votes) {
      if (row.releaseId !== model.releaseId) continue;
      const value = asVoteValue(row.value);
      if (!value) continue;
      saved.set(row.updateId, { value, comment: row.comment });
    }
    return {
      ...model,
      updates: model.updates.map((update) => ({
        ...update,
        saved: saved.get(update.id) ?? null,
      })),
    };
  });
}

/** Insert or update the one row for this captain, release, and bullet. */
export async function upsertWhatsNewVote(input: {
  userId: string;
  releaseId: string;
  updateId: string;
  value: WhatsNewVoteValue;
  comment: string | null;
}): Promise<void> {
  const now = new Date();
  try {
    await withUserDb(input.userId, async (db) => {
      await db
        .insert(whatsNewVotes)
        .values({
          userId: input.userId,
          releaseId: input.releaseId,
          updateId: input.updateId,
          value: input.value,
          comment: input.comment,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            whatsNewVotes.userId,
            whatsNewVotes.releaseId,
            whatsNewVotes.updateId,
          ],
          set: {
            value: input.value,
            comment: input.comment,
            updatedAt: now,
          },
        });
    });
  } catch {
    throw new Error("Could not save vote");
  }
}

/** Whether this captain closed one note for good. */
export async function hasDismissedNotice(
  userId: string,
  releaseId: string,
): Promise<boolean> {
  const [row] = await withUserDb(userId, (db) =>
    db
      .select({ id: whatsNewDismissals.id })
      .from(whatsNewDismissals)
      .where(
        and(
          eq(whatsNewDismissals.userId, userId),
          eq(whatsNewDismissals.releaseId, releaseId),
        ),
      )
      .limit(1),
  );
  return row != null;
}

export async function dismissWhatsNewRelease(input: {
  userId: string;
  releaseId: string;
}): Promise<void> {
  const now = new Date();
  try {
    await withUserDb(input.userId, async (db) => {
      await db
        .insert(whatsNewDismissals)
        .values({
          userId: input.userId,
          releaseId: input.releaseId,
          dismissedAt: now,
        })
        .onConflictDoNothing({
          target: [whatsNewDismissals.userId, whatsNewDismissals.releaseId],
        });
    });
  } catch {
    throw new Error("Could not dismiss release");
  }
}

export function voteFromPublicChangelog(
  input: unknown,
): ReturnType<typeof validateWhatsNewVote> {
  return validateWhatsNewVote(getPublicChangelogSource(), input);
}

export function dismissFromPublicChangelog(
  input: unknown,
): ReturnType<typeof validateWhatsNewDismiss> {
  return validateWhatsNewDismiss(getPublicChangelogSource(), input);
}

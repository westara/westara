import "server-only";

import { getPublicChangelogSource } from "@captain/marketing-shared/changelog-shared";
import { eq } from "drizzle-orm";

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
  const snapshot = await withUserDb(userId, async (db) => {
    const [profile] = await db
      .select({ createdAt: profiles.createdAt })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);
    const dismissed = await db
      .select({ releaseId: whatsNewDismissals.releaseId })
      .from(whatsNewDismissals)
      .where(eq(whatsNewDismissals.userId, userId));
    const votes = await db
      .select({
        releaseId: whatsNewVotes.releaseId,
        updateId: whatsNewVotes.updateId,
        value: whatsNewVotes.value,
        comment: whatsNewVotes.comment,
      })
      .from(whatsNewVotes)
      .where(eq(whatsNewVotes.userId, userId));
    return {
      createdAt: profile?.createdAt ?? null,
      dismissedReleaseIds: dismissed.map((row) => row.releaseId),
      votes,
    };
  });
  if (!snapshot.createdAt) return null;
  const model = selectCurrentWhatsNewRelease(
    locale,
    snapshot.createdAt,
    snapshot.dismissedReleaseIds,
  );
  if (!model) return null;
  const saved = new Map<string, WhatsNewSavedVote>();
  for (const row of snapshot.votes) {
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

import "server-only";

import { and, asc, count, eq, gte, inArray, lte } from "drizzle-orm";

import {
  addCalendarMonthsUtc,
  RETENTION_PURGE_BATCH,
  RETENTION_PURGE_MAX_BATCHES,
} from "@/lib/captain/feedback/feedback-retention-shared";
import {
  HELP_PUBLIC_VOTE_RETENTION_MONTHS,
  hashHelpPublicVoter,
  helpPublicVoteDecision,
} from "@/lib/captain/help/help-public-vote-shared";
import type { HelpUsefulValue } from "@/lib/captain/help/help-useful-shared";
import { withServiceDb } from "@/lib/db";
import { helpPublicVotes } from "@/lib/db/schema";

function limitsSkipped(): boolean {
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  );
}

function helpVotePepper(): string {
  const dedicated = process.env.HELP_PUBLIC_VOTE_PEPPER?.trim();
  if (dedicated) return dedicated;
  const auth = (process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET)?.trim();
  if (auth) return auth;
  if (process.env.NODE_ENV === "production") {
    throw new Error("HELP_PUBLIC_VOTE_PEPPER or NEXTAUTH_SECRET is required");
  }
  return "development-help-vote-pepper";
}

/** HMAC of the visitor IP. An unsalted hash of an IPv4 address is reversible. */
export function helpPublicVoterHash(ip: string): string {
  return hashHelpPublicVoter(ip, helpVotePepper());
}

export type HelpPublicVoteResult = "saved" | "rate";

/**
 * Upsert one public help vote for this visitor and article.
 * A later vote on the same article replaces the value.
 */
export async function saveHelpPublicVote(input: {
  voterHash: string;
  itemId: string;
  value: HelpUsefulValue;
  now?: Date;
}): Promise<HelpPublicVoteResult> {
  const now = input.now ?? new Date();
  const sinceHour = new Date(now.getTime() - 60 * 60_000);

  return withServiceDb(async (db) => {
    const [existing] = await db
      .select({ id: helpPublicVotes.id })
      .from(helpPublicVotes)
      .where(
        and(
          eq(helpPublicVotes.voterHash, input.voterHash),
          eq(helpPublicVotes.itemId, input.itemId),
        ),
      )
      .limit(1);

    const [hourRow] = limitsSkipped()
      ? [{ value: 0 }]
      : await db
          .select({ value: count() })
          .from(helpPublicVotes)
          .where(
            and(
              eq(helpPublicVotes.voterHash, input.voterHash),
              gte(helpPublicVotes.createdAt, sinceHour),
            ),
          );

    const decision = helpPublicVoteDecision({
      alreadyVoted: Boolean(existing),
      createdThisHour: Number(hourRow?.value ?? 0),
    });
    if (decision === "rate") return "rate";

    await db
      .insert(helpPublicVotes)
      .values({
        itemId: input.itemId,
        value: input.value,
        voterHash: input.voterHash,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [helpPublicVotes.voterHash, helpPublicVotes.itemId],
        set: { value: input.value, updatedAt: now },
      });

    return "saved";
  });
}

/** Delete public help votes whose last change is past the retention horizon. */
export async function purgeExpiredHelpPublicVotes(
  now = new Date(),
): Promise<{ deleted: number }> {
  const before = addCalendarMonthsUtc(now, -HELP_PUBLIC_VOTE_RETENTION_MONTHS);
  let deleted = 0;
  for (let batch = 0; batch < RETENTION_PURGE_MAX_BATCHES; batch++) {
    const removed = await withServiceDb(async (db) => {
      const due = await db
        .select({ id: helpPublicVotes.id })
        .from(helpPublicVotes)
        .where(lte(helpPublicVotes.updatedAt, before))
        .orderBy(asc(helpPublicVotes.updatedAt))
        .limit(RETENTION_PURGE_BATCH);
      if (due.length === 0) return 0;
      const rows = await db
        .delete(helpPublicVotes)
        .where(
          inArray(
            helpPublicVotes.id,
            due.map((row) => row.id),
          ),
        )
        .returning({ id: helpPublicVotes.id });
      return rows.length;
    });
    deleted += removed;
    if (removed < RETENTION_PURGE_BATCH) break;
  }
  return { deleted };
}

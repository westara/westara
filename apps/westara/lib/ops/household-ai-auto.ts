import "server-only";

import { eq } from "drizzle-orm";
import { withOwnerDb } from "@/lib/db";
import { households } from "@/lib/db/domain-schema";
import {
  type HouseholdAiAutoState,
  householdAiAutoAuditMetadata,
} from "@/lib/ops/household-ai-auto-shared";

export class HouseholdAiAutoError extends Error {
  readonly code: "not_found" | "unchanged";

  constructor(code: "not_found" | "unchanged", message: string) {
    super(message);
    this.name = "HouseholdAiAutoError";
    this.code = code;
  }
}

const EMPTY_AI_AUTO: HouseholdAiAutoState = {
  aiAutoDisabled: false,
  aiAutoDisabledAt: null,
  aiAutoDisabledBy: null,
  aiAutoDisabledReason: null,
};

export async function readHouseholdAiAuto(
  householdId: string,
): Promise<HouseholdAiAutoState> {
  const rows = await withOwnerDb((db) =>
    db
      .select({
        aiAutoDisabled: households.aiAutoDisabled,
        aiAutoDisabledAt: households.aiAutoDisabledAt,
        aiAutoDisabledBy: households.aiAutoDisabledBy,
        aiAutoDisabledReason: households.aiAutoDisabledReason,
      })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1),
  );
  const row = rows[0];
  if (!row) return EMPTY_AI_AUTO;
  return {
    aiAutoDisabled: row.aiAutoDisabled,
    aiAutoDisabledAt: row.aiAutoDisabledAt?.toISOString() ?? null,
    aiAutoDisabledBy: row.aiAutoDisabledBy,
    aiAutoDisabledReason: row.aiAutoDisabledReason,
  };
}

export async function setHouseholdAiAutoDisabled(input: {
  actorUserId: string;
  householdId: string;
  aiAutoDisabled: boolean;
  reason: string;
}): Promise<{
  previous: boolean;
  next: boolean;
  metadata: Record<string, unknown>;
}> {
  const reason = input.reason.trim();
  return withOwnerDb(async (db) => {
    const rows = await db
      .select({
        aiAutoDisabled: households.aiAutoDisabled,
        aiAutoDisabledReason: households.aiAutoDisabledReason,
      })
      .from(households)
      .where(eq(households.id, input.householdId))
      .limit(1);
    const current = rows[0];
    if (!current) {
      throw new HouseholdAiAutoError("not_found", "Household not found");
    }
    if (
      current.aiAutoDisabled === input.aiAutoDisabled &&
      (current.aiAutoDisabledReason ?? "") === reason
    ) {
      throw new HouseholdAiAutoError("unchanged", "No change");
    }
    const changedAt = new Date();
    await db
      .update(households)
      .set({
        aiAutoDisabled: input.aiAutoDisabled,
        aiAutoDisabledAt: changedAt,
        aiAutoDisabledBy: input.actorUserId,
        aiAutoDisabledReason: reason,
      })
      .where(eq(households.id, input.householdId));
    return {
      previous: current.aiAutoDisabled,
      next: input.aiAutoDisabled,
      metadata: householdAiAutoAuditMetadata({
        previous: current.aiAutoDisabled,
        next: input.aiAutoDisabled,
        reason,
        previousReason: current.aiAutoDisabledReason,
      }),
    };
  });
}

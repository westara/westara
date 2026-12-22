import "server-only";

import { and, gte, inArray } from "drizzle-orm";
import type { AiUsageReport } from "@/lib/captain/ai/ai-usage-admin-shared";
import { aggregateAiUsageReport } from "@/lib/captain/ai/ai-usage-aggregate-shared";
import { withOwnerDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { auditLog, householdMembers, households } from "@/lib/db/schema";
import { policyPlatformGrokEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

const MAX_WINDOW_DAYS = 90;
const DEFAULT_WINDOW_DAYS = 30;

export function normalizeAiUsageWindowDays(days: number | undefined): number {
  if (!days || !Number.isFinite(days)) return DEFAULT_WINDOW_DAYS;
  return Math.min(MAX_WINDOW_DAYS, Math.max(1, Math.floor(days)));
}

export async function buildPlatformAiUsageReport(
  windowDaysInput?: number,
): Promise<AiUsageReport> {
  const windowDays = normalizeAiUsageWindowDays(windowDaysInput);
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - windowDays);
  since.setUTCHours(0, 0, 0, 0);

  const platformGrokEnabled = await withPlatformPolicy(() =>
    policyPlatformGrokEnabled(),
  );

  return withOwnerDb(async (db) => {
    const [auditRows, householdRows, memberRows, billingRows] =
      await Promise.all([
        db
          .select({
            userId: auditLog.userId,
            action: auditLog.action,
            metadata: auditLog.metadata,
            createdAt: auditLog.createdAt,
          })
          .from(auditLog)
          .where(
            and(
              inArray(auditLog.action, ["ai_chat", "ai_chat_failed"]),
              gte(auditLog.createdAt, since),
            ),
          ),
        db
          .select({
            id: households.id,
            name: households.name,
            ownerId: households.ownerId,
          })
          .from(households),
        db
          .select({
            userId: householdMembers.userId,
            householdId: householdMembers.householdId,
          })
          .from(householdMembers),
        db
          .select({
            householdId: householdBilling.householdId,
            planId: householdBilling.planId,
          })
          .from(householdBilling),
      ]);

    const planByHousehold = new Map(
      billingRows.map((row) => [row.householdId, row.planId]),
    );

    return aggregateAiUsageReport({
      windowDays,
      platformGrokEnabled,
      generatedAt: new Date(),
      auditRows: auditRows
        .filter((row): row is typeof row & { userId: string } =>
          Boolean(row.userId),
        )
        .map((row) => ({
          userId: row.userId,
          action:
            row.action === "ai_chat_failed" ? "ai_chat_failed" : "ai_chat",
          metadata: row.metadata,
          createdAt: row.createdAt,
        })),
      households: householdRows.map((row) => ({
        id: row.id,
        name: row.name,
        ownerId: row.ownerId,
        planId: planByHousehold.get(row.id) ?? null,
      })),
      memberships: memberRows.map((row) => ({
        userId: row.userId,
        householdId: row.householdId,
      })),
    });
  });
}

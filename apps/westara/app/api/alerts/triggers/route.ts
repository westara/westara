import { and, eq, gte, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";

import { alertTypeLabel } from "@/lib/captain/alerts/alerts-shared";
import { withUserDb } from "@/lib/db";
import { alerts } from "@/lib/db/domain-schema";

/** Recent alert firings for in-app toast notifications. */
export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const { searchParams } = new URL(request.url);
  const hours = Math.min(
    24,
    Math.max(1, Number(searchParams.get("hours")) || 1),
  );
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);

  const rows = await withUserDb(userId, (db) =>
    db
      .select({
        id: alerts.id,
        symbol: alerts.symbol,
        alertType: alerts.alertType,
        threshold: alerts.threshold,
        lastTriggeredAt: alerts.lastTriggeredAt,
      })
      .from(alerts)
      .where(
        and(
          eq(alerts.userId, userId),
          eq(alerts.isActive, true),
          isNotNull(alerts.lastTriggeredAt),
          gte(alerts.lastTriggeredAt, since),
        ),
      )
      .orderBy(alerts.lastTriggeredAt),
  );

  return NextResponse.json({
    ok: true,
    triggers: rows.map((row) => {
      const triggeredAt = row.lastTriggeredAt?.toISOString() ?? null;
      return {
        id: row.id,
        triggerKey: triggeredAt ? `${row.id}:${triggeredAt}` : row.id,
        symbol: row.symbol,
        alertType: row.alertType,
        alertLabel: alertTypeLabel(
          row.alertType as Parameters<typeof alertTypeLabel>[0],
        ),
        threshold: Number(row.threshold),
        triggeredAt,
      };
    }),
  });
}

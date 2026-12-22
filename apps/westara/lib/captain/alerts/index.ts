import "server-only";

import { and, desc, eq } from "drizzle-orm";
import type { AlertRow, AlertType } from "@/lib/captain/alerts/alerts-shared";
import { withUserDb } from "@/lib/db";
import { alerts } from "@/lib/db/domain-schema";

export type { AlertRow, AlertType } from "@/lib/captain/alerts/alerts-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function getAlertRows(userId: string): Promise<AlertRow[]> {
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select({
        id: alerts.id,
        symbol: alerts.symbol,
        alertType: alerts.alertType,
        threshold: alerts.threshold,
        isActive: alerts.isActive,
        lastTriggeredAt: alerts.lastTriggeredAt,
        createdAt: alerts.createdAt,
      })
      .from(alerts)
      .where(eq(alerts.userId, userId))
      .orderBy(desc(alerts.createdAt));

    return rows.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      alertType: row.alertType as AlertType,
      threshold: num(row.threshold) ?? 0,
      isActive: row.isActive,
      lastTriggeredAt: row.lastTriggeredAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
  });
}

export async function createAlert(
  userId: string,
  input: {
    symbol?: string | null;
    alertType: AlertType;
    threshold: number;
  },
): Promise<AlertRow> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .insert(alerts)
      .values({
        userId,
        symbol: input.symbol?.trim().toUpperCase() || null,
        alertType: input.alertType,
        threshold: String(input.threshold),
      })
      .returning({
        id: alerts.id,
        symbol: alerts.symbol,
        alertType: alerts.alertType,
        threshold: alerts.threshold,
        isActive: alerts.isActive,
        lastTriggeredAt: alerts.lastTriggeredAt,
        createdAt: alerts.createdAt,
      });

    return {
      id: row.id,
      symbol: row.symbol,
      alertType: row.alertType as AlertType,
      threshold: num(row.threshold) ?? 0,
      isActive: row.isActive,
      lastTriggeredAt: row.lastTriggeredAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function updateAlert(
  userId: string,
  alertId: string,
  patch: { isActive?: boolean },
): Promise<boolean> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .update(alerts)
      .set(patch)
      .where(and(eq(alerts.id, alertId), eq(alerts.userId, userId)))
      .returning({ id: alerts.id });
    return row != null;
  });
}

export async function deleteAlert(
  userId: string,
  alertId: string,
): Promise<boolean> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .delete(alerts)
      .where(and(eq(alerts.id, alertId), eq(alerts.userId, userId)))
      .returning({ id: alerts.id });
    return row != null;
  });
}

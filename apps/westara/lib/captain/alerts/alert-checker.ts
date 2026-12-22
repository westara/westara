import "server-only";

import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { sendAlertEmails } from "@/lib/captain/alerts/alert-email";
import {
  evaluateAlertTrigger,
  isAlertInCooldown,
} from "@/lib/captain/alerts/alert-eval";
import type { AlertType } from "@/lib/captain/alerts/alerts-shared";
import { sendDueContractNoticeEmails } from "@/lib/captain/contracts/contracts-notice";
import { type CaptainDb, withOwnerDb, withUserDb } from "@/lib/db";
import { listActiveAlerts } from "@/lib/db/cron-queries";
import {
  alerts,
  aumSnapshots,
  holdings,
  momentumSignals,
} from "@/lib/db/domain-schema";

export type TriggeredAlert = {
  alertId: string;
  userId: string;
  symbol: string | null;
  alertType: AlertType;
  threshold: number;
  observed: number;
};

const ALERT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

type ActiveAlert = Awaited<ReturnType<typeof listActiveAlerts>>[number];

type UserAlertInputs = {
  aumChangePct: number | null;
  priceBySymbol: Map<string, number | null>;
  scoreBySymbol: Map<string, number | null>;
};

function firstPerSymbol<T extends { symbol: string }>(
  rows: T[],
  value: (row: T) => number | null,
): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const row of rows) {
    if (!out.has(row.symbol)) out.set(row.symbol, value(row));
  }
  return out;
}

async function loadUserAlertInputs(
  db: CaptainDb,
  userId: string,
  userAlerts: ActiveAlert[],
): Promise<UserAlertInputs> {
  const priceSymbols = new Set<string>();
  const scoreSymbols = new Set<string>();
  let needsAum = false;
  for (const alert of userAlerts) {
    if (alert.alertType === "aum_change") needsAum = true;
    if (!alert.symbol) continue;
    if (alert.alertType.startsWith("price_")) priceSymbols.add(alert.symbol);
    if (alert.alertType.startsWith("score_")) scoreSymbols.add(alert.symbol);
  }

  let aumChangePct: number | null = null;
  if (needsAum) {
    const [snap] = await db
      .select({ dayChangePct: aumSnapshots.dayChangePct })
      .from(aumSnapshots)
      .where(eq(aumSnapshots.userId, userId))
      .orderBy(desc(aumSnapshots.snapshotDate))
      .limit(1);
    aumChangePct = num(snap?.dayChangePct);
  }

  let priceBySymbol = new Map<string, number | null>();
  if (priceSymbols.size > 0) {
    const rows = await db
      .select({ symbol: holdings.symbol, lastPrice: holdings.lastPrice })
      .from(holdings)
      .where(
        and(
          eq(holdings.userId, userId),
          inArray(holdings.symbol, [...priceSymbols]),
        ),
      );
    priceBySymbol = firstPerSymbol(rows, (row) => num(row.lastPrice));
  }

  let scoreBySymbol = new Map<string, number | null>();
  if (scoreSymbols.size > 0) {
    const rows = await db
      .select({
        symbol: holdings.symbol,
        score: sql<string>`coalesce(${momentumSignals.compositeScore}, ${holdings.momentumScore})`,
      })
      .from(holdings)
      .leftJoin(
        momentumSignals,
        and(
          eq(momentumSignals.userId, userId),
          eq(momentumSignals.symbol, holdings.symbol),
          eq(momentumSignals.assetClass, holdings.assetClass),
        ),
      )
      .where(
        and(
          eq(holdings.userId, userId),
          inArray(holdings.symbol, [...scoreSymbols]),
        ),
      );
    scoreBySymbol = firstPerSymbol(rows, (row) => num(row.score));
  }

  return { aumChangePct, priceBySymbol, scoreBySymbol };
}

export async function checkAllAlerts(): Promise<{
  checked: number;
  triggered: TriggeredAlert[];
  emailsSent: number;
  skippedCooldown: number;
}> {
  const active = await listActiveAlerts();

  const triggered: TriggeredAlert[] = [];
  let skippedCooldown = 0;

  const byUser = new Map<string, typeof active>();
  for (const row of active) {
    const list = byUser.get(row.userId) ?? [];
    list.push(row);
    byUser.set(row.userId, list);
  }

  for (const [userId, userAlerts] of byUser) {
    const pending = userAlerts.filter((alert) => {
      if (!isAlertInCooldown(alert.lastTriggeredAt, ALERT_COOLDOWN_MS)) {
        return true;
      }
      skippedCooldown++;
      return false;
    });
    if (pending.length === 0) continue;

    await withUserDb(userId, async (db) => {
      const inputs = await loadUserAlertInputs(db, userId, pending);

      for (const alert of pending) {
        const price =
          alert.symbol && alert.alertType.startsWith("price_")
            ? (inputs.priceBySymbol.get(alert.symbol) ?? null)
            : null;
        const score =
          alert.symbol && alert.alertType.startsWith("score_")
            ? (inputs.scoreBySymbol.get(alert.symbol) ?? null)
            : null;

        const type = alert.alertType as AlertType;
        const threshold = num(alert.threshold) ?? 0;
        const result = evaluateAlertTrigger(
          type,
          threshold,
          price,
          score,
          inputs.aumChangePct,
        );
        if (!result.triggered) continue;

        const cooldownBefore = new Date(Date.now() - ALERT_COOLDOWN_MS);
        const claimed = await db
          .update(alerts)
          .set({ lastTriggeredAt: new Date() })
          .where(
            and(
              eq(alerts.id, alert.id),
              or(
                isNull(alerts.lastTriggeredAt),
                lt(alerts.lastTriggeredAt, cooldownBefore),
              ),
            ),
          )
          .returning({ id: alerts.id });

        if (claimed.length === 0) {
          skippedCooldown++;
          continue;
        }

        triggered.push({
          alertId: alert.id,
          userId,
          symbol: alert.symbol,
          alertType: type,
          threshold,
          observed: result.observed,
        });
      }
    });
  }

  let emailsSent = await notifyTriggeredAlerts(triggered);
  const notice = await sendDueContractNoticeEmails();
  emailsSent += notice.emailed;
  return {
    checked: active.length,
    triggered,
    emailsSent,
    skippedCooldown,
  };
}

async function notifyTriggeredAlerts(
  triggered: TriggeredAlert[],
): Promise<number> {
  if (!triggered.length) return 0;

  const { users } = await import("@/lib/db/auth-schema");
  const byUser = new Map<string, TriggeredAlert[]>();
  for (const t of triggered) {
    const list = byUser.get(t.userId) ?? [];
    list.push(t);
    byUser.set(t.userId, list);
  }

  const emailRows = await withOwnerDb((db) =>
    db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(inArray(users.id, [...byUser.keys()])),
  );
  const emailByUser = new Map(emailRows.map((row) => [row.id, row.email]));

  let emailsSent = 0;
  for (const [userId, userTriggered] of byUser) {
    emailsSent += await sendAlertEmails(
      userId,
      emailByUser.get(userId),
      userTriggered,
    );
  }
  return emailsSent;
}

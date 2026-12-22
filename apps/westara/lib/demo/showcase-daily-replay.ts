import "server-only";

import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";

import {
  householdMembers,
  households,
  priceHistory,
} from "@/lib/db/domain-schema";
import { budgetTransactions } from "@/lib/db/domain-schema-budget";
import { aumSnapshots } from "@/lib/db/domain-schema-market";
import { withCronTenantDb, withOwnerDb } from "@/lib/db/with-user";

import {
  planShowcaseDailySnapshots,
  type ShowcaseDailySkipReason,
  showcaseActivityPair,
  showcaseBerlinToday,
} from "./showcase-daily-replay-shared";
import { showcaseClosesFromRows } from "./showcase-live-marks";
import { showcasePriceInstruments } from "./showcase-price-plan";
import {
  SHOWCASE,
  SHOWCASE_CLOCK,
  showcaseSalaryCategory,
} from "./showcase-tenant-config";
import { buildShowcasePlan } from "./showcase-tenant-plan";

export type ShowcaseDailyReplayResult =
  | {
      ok: true;
      skipped: true;
      reason: ShowcaseDailySkipReason | "no_tenant";
      date: string;
    }
  | {
      ok: true;
      skipped: false;
      date: string;
      snapshotsWritten: number;
      activityMoved: number;
    };

function money(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * Write today's Berlin snapshot for the Showcase household only.
 * Upserts on (user, date); never touches another date or another tenant.
 */
export async function runShowcaseDailyReplay(
  now: Date = new Date(),
): Promise<ShowcaseDailyReplayResult> {
  const today = showcaseBerlinToday(now);
  const plan = buildShowcasePlan(now);
  const instruments = showcasePriceInstruments(plan.holdings);
  const rows = await withOwnerDb((db) =>
    db
      .select({
        symbol: priceHistory.symbol,
        asset_class: sql<string>`${priceHistory.assetClass}::text`,
        price_date: sql<string>`${priceHistory.priceDate}::text`,
        close: sql<string>`${priceHistory.close}::text`,
      })
      .from(priceHistory)
      .where(
        and(
          inArray(
            priceHistory.symbol,
            instruments.map((row) => row.storageSymbol),
          ),
          lte(priceHistory.priceDate, today),
        ),
      ),
  );
  const result = planShowcaseDailySnapshots({
    plan,
    closes: showcaseClosesFromRows(instruments, rows),
    today,
  });
  if (result.status === "skipped") {
    return { ok: true, skipped: true, reason: result.reason, date: today };
  }

  let snapshotsWritten = 0;
  let activityMoved = 0;
  const jointOwner = plan.accounts.find((row) => row.key === "joint");
  const joint = jointOwner
    ? { id: jointOwner.id, owner: jointOwner.owner }
    : null;
  for (const person of plan.people) {
    const mine = result.snapshots.filter((row) => row.owner === person.key);
    const written = await withCronTenantDb(person.id, async (db) => {
      const demo = await db
        .select({ id: households.id })
        .from(householdMembers)
        .innerJoin(households, eq(householdMembers.householdId, households.id))
        .where(
          and(
            eq(householdMembers.userId, person.id),
            eq(households.isDemo, true),
            eq(households.name, SHOWCASE.householdName),
          ),
        );
      if (demo.length === 0) return { snapshots: 0, moved: 0 };
      let snapshots = 0;
      for (const row of mine) {
        await db
          .insert(aumSnapshots)
          .values({
            userId: person.id,
            snapshotDate: row.date,
            totalAum: money(row.totalCents),
            btcWeight: row.btcWeight.toFixed(4),
            breakdown: row.breakdown,
          })
          .onConflictDoUpdate({
            target: [aumSnapshots.userId, aumSnapshots.snapshotDate],
            set: {
              totalAum: money(row.totalCents),
              btcWeight: row.btcWeight.toFixed(4),
              breakdown: row.breakdown,
            },
          });
        snapshots += 1;
      }
      let moved = 0;
      if (joint && joint.owner === person.key) {
        moved = await moveActivityPair(db, person.id, joint.id, today);
      }
      return { snapshots, moved };
    });
    snapshotsWritten += written.snapshots;
    activityMoved += written.moved;
  }
  if (snapshotsWritten === 0) {
    return { ok: true, skipped: true, reason: "no_tenant", date: today };
  }
  return {
    ok: true,
    skipped: false,
    date: today,
    snapshotsWritten,
    activityMoved,
  };
}

type TenantDb = Parameters<Parameters<typeof withCronTenantDb>[1]>[0];

/**
 * Move this month's horizon pair to today (same cents, same month). When the
 * month has no pair yet, book the cash-neutral pair under fixed ids.
 */
async function moveActivityPair(
  db: TenantDb,
  userId: string,
  accountId: string,
  today: string,
): Promise<number> {
  if (today <= SHOWCASE_CLOCK) return 0;
  const pair = showcaseActivityPair(today, showcaseSalaryCategory("full"));
  const amount = money(pair.cents);
  let moved = 0;
  for (const [flow, row] of [
    ["income", pair.income],
    ["expense", pair.expense],
  ] as const) {
    const updated = await db
      .update(budgetTransactions)
      .set({ date: today })
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.accountId, accountId),
          eq(budgetTransactions.flow, flow),
          eq(budgetTransactions.payee, row.payee),
          eq(budgetTransactions.amount, amount),
          gte(budgetTransactions.date, pair.monthStart),
          lte(budgetTransactions.date, pair.monthEnd),
        ),
      )
      .returning({ id: budgetTransactions.id });
    if (updated.length > 0) {
      moved += updated.length;
      continue;
    }
    await db
      .insert(budgetTransactions)
      .values({
        id: row.id,
        userId,
        accountId,
        date: today,
        payee: row.payee,
        amount,
        flow,
        category: row.category,
        cleared: false,
      })
      .onConflictDoUpdate({
        target: budgetTransactions.id,
        set: { date: today },
      });
    moved += 1;
  }
  return moved;
}

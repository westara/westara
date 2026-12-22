import "server-only";

import { sql } from "drizzle-orm";

import {
  type LogoDevKind,
  type LogoDevUsageToday,
  logoDevBlockSeconds,
  logoDevDailyCap,
  logoDevDayUtc,
} from "@/lib/captain/merchants/merchant-logo-budget-shared";
import { withOwnerDb } from "@/lib/db";
import { logger } from "@/lib/logger";

type Row = { count: number; blocked_until: Date | string | null };

function rowsOf(result: unknown): Row[] {
  if (Array.isArray(result)) return result as Row[];
  const rows = (result as { rows?: unknown })?.rows;
  return Array.isArray(rows) ? (rows as Row[]) : [];
}

/**
 * Reserve one Logo.dev call for today. False when the cap is reached, the
 * kind is backing off, or the counter cannot be read (fail closed).
 * Shared across every instance, so a cold lambda does not retry a 429.
 */
export async function spendLogoDevCredit(
  kind: LogoDevKind,
  now = Date.now(),
): Promise<boolean> {
  const day = logoDevDayUtc(now);
  const cap = logoDevDailyCap(kind);
  try {
    return await withOwnerDb(async (db) => {
      const blocked = rowsOf(
        await db.execute(sql`
          select count, blocked_until from logo_dev_usage
          where kind = ${kind} and blocked_until > now()
          order by blocked_until desc limit 1
        `),
      );
      if (blocked.length > 0) return false;
      const spent = rowsOf(
        await db.execute(sql`
          insert into logo_dev_usage (day_utc, kind, count, updated_at)
          values (${day}::date, ${kind}, 1, now())
          on conflict (day_utc, kind) do update
            set count = logo_dev_usage.count + 1, updated_at = now()
            where logo_dev_usage.count < ${cap}
          returning count, blocked_until
        `),
      );
      return spent.length > 0;
    });
  } catch (err) {
    logger.warn("merchant_logo.budget_failed", {
      kind,
      error: err instanceof Error ? err.message : "budget failed",
    });
    return false;
  }
}

/** Store a shared pause after an auth, rate, or outage answer. */
export async function noteLogoDevResponse(
  kind: LogoDevKind,
  response: { status: number; headers: { get(name: string): string | null } },
  now = Date.now(),
): Promise<void> {
  const seconds = logoDevBlockSeconds(response.status, response.headers, now);
  if (seconds == null) return;
  const until = new Date(now + seconds * 1000);
  try {
    await withOwnerDb(async (db) => {
      await db.execute(sql`
        insert into logo_dev_usage (day_utc, kind, count, blocked_until, updated_at)
        values (${logoDevDayUtc(now)}::date, ${kind}, 0, ${until}, now())
        on conflict (day_utc, kind) do update
          set blocked_until = greatest(coalesce(logo_dev_usage.blocked_until, ${until}), ${until}),
              updated_at = now()
      `);
    });
  } catch (err) {
    logger.warn("merchant_logo.budget_failed", {
      kind,
      error: err instanceof Error ? err.message : "budget failed",
    });
  }
}

/** Today's spend per kind for /ops/logos. */
export async function readLogoDevUsageToday(
  now = Date.now(),
): Promise<LogoDevUsageToday[]> {
  const kinds: LogoDevKind[] = ["transaction", "search", "logo"];
  let rows: (Row & { kind: string })[] = [];
  try {
    rows = (await withOwnerDb(async (db) =>
      rowsOf(
        await db.execute(sql`
          select kind, count, blocked_until from logo_dev_usage
          where day_utc = ${logoDevDayUtc(now)}::date
        `),
      ),
    )) as (Row & { kind: string })[];
  } catch {
    rows = [];
  }
  return kinds.map((kind) => {
    const row = rows.find((r) => r.kind === kind);
    const until = row?.blocked_until ? new Date(row.blocked_until) : null;
    return {
      kind,
      count: Number(row?.count ?? 0),
      cap: logoDevDailyCap(kind),
      blockedUntil: until && until.getTime() > now ? until.toISOString() : null,
    };
  });
}

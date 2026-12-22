import "server-only";

import { type SQL, sql } from "drizzle-orm";

import type { CaptainDb } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  DEMO_TENANT_EMAIL_PATTERN,
  FIXTURE_TENANT_EMAIL_PATTERN,
  SHARED_E2E_CAPTAIN_EMAIL,
} from "@/lib/ops/fixture-tenant-shared";

import { DemoTargetRefused } from "./demo-seed-guard-shared";

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows: unknown }).rows)
  ) {
    return (result as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

/** Users who are not demo, not a disposable fixture, and not the shared E2E captain. */
export function realTenantUserWhereSql(): SQL {
  return sql`email is null or (
    lower(email) !~* ${DEMO_TENANT_EMAIL_PATTERN}
    and lower(email) !~* ${FIXTURE_TENANT_EMAIL_PATTERN}
    and lower(email) <> ${SHARED_E2E_CAPTAIN_EMAIL}
  )`;
}

/**
 * Read current_database() and inet_server_addr(), then abort when any real
 * user is present. Runs inside the write transaction, before any write.
 */
export async function assertDemoSeedDatabase(
  tx: CaptainDb,
  mode: "local" | "e2e",
): Promise<void> {
  const identity = rowsOf(
    await tx.execute(
      sql`select current_database() as database_name, inet_server_addr()::text as server_addr`,
    ),
  );
  const databaseName = String(identity[0]?.database_name ?? "");
  const serverSeen = String(identity[0]?.server_addr ?? "").length > 0;
  logger.info("demo.seed.connected", {
    mode,
    database: databaseName,
    serverSeen,
  });

  const counted = rowsOf(
    await tx.execute(
      sql`select count(*)::int as real_users from users where ${realTenantUserWhereSql()}`,
    ),
  );
  const realUsers = Number(
    counted[0]?.real_users ?? counted[0]?.realUsers ?? 0,
  );
  if (realUsers > 0) {
    throw new DemoTargetRefused(
      "Refusing demo seed: the database has a real user.",
    );
  }
}

/** Sorted real user ids and the households they own or belong to. */
export async function readRealTenantFingerprint(
  tx: CaptainDb,
): Promise<string> {
  const where = realTenantUserWhereSql();
  const userRows = rowsOf(
    await tx.execute(
      sql`select id::text as user_id from users where ${where} order by id`,
    ),
  );
  const householdRows = rowsOf(
    await tx.execute(sql`
      select h.id::text as household_id
      from households h
      join users u on u.id = h.owner_id
      where ${sql`u.email is null or (
        lower(u.email) !~* ${DEMO_TENANT_EMAIL_PATTERN}
        and lower(u.email) !~* ${FIXTURE_TENANT_EMAIL_PATTERN}
        and lower(u.email) <> ${SHARED_E2E_CAPTAIN_EMAIL}
      )`}
      union
      select hm.household_id::text as household_id
      from household_members hm
      join users u on u.id = hm.user_id
      where ${sql`u.email is null or (
        lower(u.email) !~* ${DEMO_TENANT_EMAIL_PATTERN}
        and lower(u.email) !~* ${FIXTURE_TENANT_EMAIL_PATTERN}
        and lower(u.email) <> ${SHARED_E2E_CAPTAIN_EMAIL}
      )`}
      order by 1
    `),
  );
  return JSON.stringify({
    users: userRows.map((row) => String(row.user_id ?? row.userId ?? "")),
    households: householdRows.map((row) =>
      String(row.household_id ?? row.householdId ?? ""),
    ),
  });
}

export function assertRealTenantFingerprintUnchanged(
  before: string,
  after: string,
): void {
  if (before !== after) {
    throw new DemoTargetRefused(
      "Refusing demo seed: real users or households changed.",
    );
  }
}

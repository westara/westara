import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { desc, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getApiUserId } from "@/lib/auth/session";
import {
  getGlobalReconcileSummary,
  getLatestGlobalOpsEvent,
} from "@/lib/captain/audit/ops-audit";
import { PRICE_CACHE_E2E_SOURCE } from "@/lib/captain/pricing/price-cache-source-shared";
import { priceCacheHealthStaleMinutes } from "@/lib/captain/pricing/price-refresh-schedule-shared";
import { isCronAuthorized } from "@/lib/cron-auth";
import { withOwnerDb } from "@/lib/db";
import {
  databaseRoleFromUrl,
  normalizeDatabaseUrl,
  redactDatabaseErrorMessage,
} from "@/lib/db/connection-string-shared";
import { priceCache } from "@/lib/db/domain-schema";
import { probeSchemaHealth } from "@/lib/db/health-probes";
import { getMigrationStatus } from "@/lib/db/migration-status";
import { pingDatabase } from "@/lib/db/ping";
import { checkProductionEnv } from "@/lib/env.server";
import { buildHealthPublicPayload } from "@/lib/ops/health-live-shared";
import { isStaffUser } from "@/lib/ops/staff-roles";

async function buildDeepHealthPayload() {
  const env = checkProductionEnv();
  const version =
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ??
    process.env.WESTARA_GIT_COMMIT?.slice(0, 7) ??
    "local";
  const release = WESTARA_PRODUCT_VERSION;
  const databaseUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
  const databaseRole = databaseRoleFromUrl(databaseUrl);

  if (!databaseUrl || !env.ok) {
    return {
      body: {
        db: "error" as const,
        env,
        release,
        version,
        databaseRole,
        message:
          env.errors[0] ??
          (!databaseUrl
            ? "DATABASE_URL not configured"
            : "Environment check failed"),
      },
      status: 503 as const,
    };
  }

  try {
    await pingDatabase(databaseUrl);

    let priceCacheAgeMinutes: number | null = null;
    try {
      const [row] = await withOwnerDb((db) =>
        db
          .select({ fetchedAt: priceCache.fetchedAt })
          .from(priceCache)
          .where(
            sql`${priceCache.source} is distinct from ${PRICE_CACHE_E2E_SOURCE}`,
          )
          .orderBy(desc(priceCache.fetchedAt))
          .limit(1),
      );
      if (row?.fetchedAt) {
        priceCacheAgeMinutes = Math.round(
          (Date.now() - row.fetchedAt.getTime()) / 60_000,
        );
      }
    } catch {
      /* non-fatal */
    }

    const stale =
      priceCacheAgeMinutes != null &&
      priceCacheAgeMinutes > priceCacheHealthStaleMinutes();
    const [reconcileSummary, lastRebuild, migrations, schema] =
      await Promise.all([
        getGlobalReconcileSummary(),
        getLatestGlobalOpsEvent("holdings.rebuild"),
        getMigrationStatus(),
        probeSchemaHealth(databaseUrl),
      ]);

    const migrationStale = !migrations.ok;
    const schemaStale = !schema.ok;
    const envUnhealthy = env.errors.length > 0;

    return {
      body: {
        db: "ok" as const,
        env,
        release,
        version,
        databaseRole,
        priceCacheAgeMinutes,
        stale,
        migrations,
        schema,
        lastHoldingsRebuildAt: lastRebuild?.createdAt.toISOString() ?? null,
        reconciliation: reconcileSummary,
      },
      status: (stale || migrationStale || schemaStale || envUnhealthy
        ? 503
        : 200) as 200 | 503,
    };
  } catch (error) {
    const raw = error instanceof Error ? error.message : "Unknown error";
    return {
      body: {
        db: "error" as const,
        env,
        release,
        version,
        databaseRole,
        message: redactDatabaseErrorMessage(raw),
      },
      status: 503 as const,
    };
  }
}

export async function GET(request: Request) {
  const staffUserId = await getApiUserId();
  const allowDeep =
    isCronAuthorized(request) ||
    (staffUserId != null && (await isStaffUser(staffUserId)));
  if (allowDeep) {
    const deep = await buildDeepHealthPayload();
    return NextResponse.json(deep.body, { status: deep.status });
  }

  const env = checkProductionEnv();
  const databaseUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
  if (!databaseUrl || !env.ok) {
    return NextResponse.json(
      buildHealthPublicPayload({ dbOk: false, envOk: false }),
      { status: 503 },
    );
  }

  try {
    await pingDatabase(databaseUrl);
    return NextResponse.json(
      buildHealthPublicPayload({ dbOk: true, envOk: true }),
    );
  } catch {
    return NextResponse.json(
      buildHealthPublicPayload({ dbOk: false, envOk: true }),
      { status: 503 },
    );
  }
}

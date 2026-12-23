import { NextResponse } from "next/server";

import {
  databaseRoleFromUrl,
  normalizeDatabaseUrl,
} from "@/lib/db/connection-string-shared";
import { getMigrationStatus } from "@/lib/db/migration-status";
import { pingDatabase } from "@/lib/db/ping";
import { isSovereign } from "@/lib/deployment/mode";
import { checkProductionEnv } from "@/lib/env.server";
import { buildHealthReadyPayload } from "@/lib/ops/health-ready-shared";

export const dynamic = "force-dynamic";

async function databaseAnswers(databaseUrl: string): Promise<boolean> {
  if (!databaseUrl) return false;
  try {
    await pingDatabase(databaseUrl);
    return true;
  } catch {
    return false;
  }
}

/**
 * Readiness for self-hosted containers. The hosted service answers 404: it has
 * no container probe, and each call opens an owner connection.
 */
export async function GET() {
  if (!isSovereign()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const databaseUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
  const db = await databaseAnswers(databaseUrl);
  const payload = buildHealthReadyPayload({
    env: checkProductionEnv().ok,
    db,
    migrations: db && (await getMigrationStatus()).ok,
    role: databaseRoleFromUrl(databaseUrl) === "captain_app",
  });
  return NextResponse.json(payload, {
    status: payload.ready ? 200 : 503,
    headers: { "cache-control": "no-store" },
  });
}

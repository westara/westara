import { NextResponse } from "next/server";
import { checkProductionEnv } from "@/lib/env.server";
import {
  buildHealthLivePublicPayload,
  healthLiveHttpStatus,
} from "@/lib/ops/health-live-shared";

/**
 * Process liveness — no Postgres. UptimeRobot SSOT.
 * Deep DB/migrations/marks: GET /api/health with Bearer CRON_SECRET.
 */
export async function GET() {
  const env = checkProductionEnv();
  return NextResponse.json(buildHealthLivePublicPayload(env.ok), {
    status: healthLiveHttpStatus(env.ok),
  });
}

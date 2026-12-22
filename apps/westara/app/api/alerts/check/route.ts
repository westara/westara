import { NextResponse } from "next/server";

import { checkAllAlerts } from "@/lib/captain/alerts/alert-checker";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";

export const maxDuration = 60;

/** Cron: evaluate active alerts against fleet prices and momentum scores. */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runCronJob({
      cronPath: "/api/alerts/check",
      handler: () => checkAllAlerts(),
      metadata: (alertResult) => {
        logger.info("alerts.check.cron", {
          checked: alertResult.checked,
          triggeredCount: alertResult.triggered.length,
          emailsSent: alertResult.emailsSent,
          skippedCooldown: alertResult.skippedCooldown,
        });
        return {
          checked: alertResult.checked,
          triggeredCount: alertResult.triggered.length,
          emailsSent: alertResult.emailsSent,
          skippedCooldown: alertResult.skippedCooldown,
        };
      },
    });
    return NextResponse.json({
      ok: true,
      checked: result.checked,
      triggeredCount: result.triggered.length,
      emailsSent: result.emailsSent,
      skippedCooldown: result.skippedCooldown,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Alert check failed";
    logger.error("alerts.check.cron_failed", { message });
    return NextResponse.json({ error: "Alert check failed." }, { status: 500 });
  }
}

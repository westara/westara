import { NextResponse } from "next/server";
import { purgeExpiredAccountMergeBatches } from "@/lib/captain/accounts/account-merge";
import { finalizeDueBankAisVendorRevokes } from "@/lib/captain/bank-ais/bank-ais-disconnect";
import { purgeExpiredBankAisWipeBatches } from "@/lib/captain/bank-ais/bank-ais-wipe";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel cron: retry a bank-connection DELETE that did not finish,
 * then purge expired AIS wipe archives.
 */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runCronJob({
    cronPath: "/api/bank-ais/cron-disconnect",
    handler: async () => {
      const revoke = await finalizeDueBankAisVendorRevokes();
      const purge = await purgeExpiredBankAisWipeBatches();
      const mergePurge = await purgeExpiredAccountMergeBatches();
      return { ...revoke, ...purge, mergePurged: mergePurge.purged };
    },
    metadata: (payload) => payload,
  });
  logger.info("bank_ais.cron_disconnect_complete", result);
  return NextResponse.json({ ok: true, ...result });
}

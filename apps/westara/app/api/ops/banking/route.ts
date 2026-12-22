import {
  loadOpenBankingPlatformSummary,
  loadOpsBankAisCronJob,
} from "@/lib/ops/platform-health";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Open Banking platform posture + AIS cron — no IBANs, amounts, or bank names. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const [openBanking, aisCronJob] = await Promise.all([
      loadOpenBankingPlatformSummary().catch(() => null),
      loadOpsBankAisCronJob().catch(() => null),
    ]);
    return Response.json({ openBanking, aisCronJob });
  } catch (err) {
    console.error("[api/ops/banking]", err);
    return Response.json(
      { error: "Could not load Open Banking status" },
      { status: 500 },
    );
  }
}

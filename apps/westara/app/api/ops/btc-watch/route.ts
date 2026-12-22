import { loadBtcWatchPlatformSummary } from "@/lib/ops/platform-health";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Bitcoin watch-only platform posture — no xpubs, addresses, or balances. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = await loadBtcWatchPlatformSummary();
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/btc-watch]", err);
    return Response.json(
      { error: "Could not load BTC watch status" },
      { status: 500 },
    );
  }
}

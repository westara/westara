import { listOpsOpenBankingAttention } from "@/lib/ops/ops-open-banking-attention";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Households that need a captain to renew Open Banking — metadata only. */
export async function GET() {
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const snapshot = await listOpsOpenBankingAttention();
    return Response.json(snapshot);
  } catch (err) {
    console.error("[api/ops/banking/attention]", err);
    return Response.json(
      { error: "Could not load Open Banking attention list" },
      { status: 500 },
    );
  }
}

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { searchOpsContractRequests } from "@/lib/ops/contract-requests-ops";
import { opsContractRequestSearchSchema } from "@/lib/ops/contract-requests-ops-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** § 312k / § 356a declaration queue (staff + MFA). */
export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const access = await requireOpsApiAccess("contracts:view", { requestId });
  if (access instanceof Response) return access;

  const { searchParams } = new URL(req.url);
  const parsed = opsContractRequestSearchSchema.safeParse({
    status: searchParams.get("status") || undefined,
    type: searchParams.get("type") || undefined,
    window: searchParams.get("window") || undefined,
    refund: searchParams.get("refund") || undefined,
    q: searchParams.get("q") || undefined,
    id: searchParams.get("id") || undefined,
    limit: searchParams.get("limit") || undefined,
  });
  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  try {
    const entries = await searchOpsContractRequests(parsed.data);
    return Response.json({ entries });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.contract_requests",
      requestId,
      fallbackMessage: "Could not load contract requests",
    });
  }
}

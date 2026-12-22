import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { listHouseholdSupportTickets } from "@/lib/ops/ops-support";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const HOUSEHOLD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Newest Hilfe & Kontakt cases for one household. Includes closed. */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const access = await requireOpsApiAccess("support:view", { requestId });
  if (access instanceof Response) return access;

  const { householdId } = await ctx.params;
  if (!HOUSEHOLD_ID.test(householdId)) {
    return Response.json({ error: "Invalid household" }, { status: 400 });
  }

  try {
    const tickets = await listHouseholdSupportTickets(householdId);
    return Response.json({ tickets });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.support_household_tickets",
      requestId,
      fallbackMessage: "The request failed. Nothing was changed.",
    });
  }
}

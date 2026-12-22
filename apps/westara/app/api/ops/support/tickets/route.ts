import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  listOpsSupportQueue,
  searchOpsSupportTickets,
} from "@/lib/ops/ops-support";
import { opsSupportSearchPattern } from "@/lib/ops/ops-support-queue-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Open Hilfe & Kontakt queue. Names and e-mail need support:view. */
export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const access = await requireOpsApiAccess("support:view", { requestId });
  if (access instanceof Response) return access;

  const query = new URL(req.url).searchParams.get("q") ?? "";
  try {
    if (opsSupportSearchPattern(query)) {
      const matches = await searchOpsSupportTickets(query);
      return Response.json({ ...matches, query: query.trim().slice(0, 120) });
    }
    const queue = await listOpsSupportQueue();
    return Response.json(queue);
  } catch (err) {
    return mapApiError(err, {
      route: "ops.support_queue",
      requestId,
      fallbackMessage: "The request failed. Nothing was changed.",
    });
  }
}

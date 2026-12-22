import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { getNotesOptInOverview } from "@/lib/ops/notes-opt-in-overview";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsNotesOptInQuerySchema } from "@/lib/validations/ops";

export const dynamic = "force-dynamic";

/** Notes opt-in totals and a paginated list. No emails. */
export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("billing:comped", { requestId });
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const parsed = opsNotesOptInQuerySchema.safeParse({
    page: searchParams.get("page") ?? undefined,
    status: searchParams.get("status") ?? undefined,
  });
  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  try {
    const overview = await getNotesOptInOverview({
      page: parsed.data.page,
      status: parsed.data.status,
    });
    return Response.json(overview);
  } catch (err) {
    logger.error("ops.notes_opt_in.list_failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json(
      { error: "Could not load notes opt-in" },
      { status: 500 },
    );
  }
}

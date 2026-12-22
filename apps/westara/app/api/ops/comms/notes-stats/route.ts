import { resolveRequestId } from "@/lib/api/request-id-shared";
import { getEmailNotesOpsCounts } from "@/lib/captain/comms/email-notes-consent";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

/**
 * Marketing Ops — notes audience counts only (no emails).
 */
export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("billing:comped", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const counts = await getEmailNotesOpsCounts();
    return Response.json({ counts });
  } catch {
    return Response.json(
      { error: "Could not load notes audience" },
      { status: 500 },
    );
  }
}

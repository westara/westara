import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import {
  getOpsSupportTicket,
  updateOpsSupportTriage,
} from "@/lib/ops/ops-support";
import {
  isOpsSupportRef,
  parseOpsSupportTriage,
} from "@/lib/ops/ops-support-ticket-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** One Hilfe & Kontakt ticket, including closed. */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ ref: string }> },
) {
  const requestId = resolveRequestId(req);
  const access = await requireOpsApiAccess("support:view", { requestId });
  if (access instanceof Response) return access;

  const { ref } = await ctx.params;
  if (!isOpsSupportRef(ref)) {
    return Response.json({ error: "Invalid ref" }, { status: 400 });
  }

  try {
    const loaded = await getOpsSupportTicket(ref);
    if (!loaded) {
      return Response.json({ error: "Ticket not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId: access,
      action: "ops.support_view",
      ...(loaded.requesterUserId
        ? { entityType: "user" as const, entityId: loaded.requesterUserId }
        : {}),
      metadata: { ref: loaded.detail.ref, category: loaded.detail.category },
    });

    return Response.json(loaded.detail);
  } catch (err) {
    return mapApiError(err, {
      route: "ops.support_ticket",
      requestId,
      fallbackMessage: "The request failed. Nothing was changed.",
    });
  }
}

/** Set status and severity. Does not send mail. */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ ref: string }> },
) {
  const requestId = resolveRequestId(req);
  const access = await requireOpsApiAccess("support:view", { requestId });
  if (access instanceof Response) return access;

  const { ref } = await ctx.params;
  if (!isOpsSupportRef(ref)) {
    return Response.json({ error: "Invalid ref" }, { status: 400 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const input = parseOpsSupportTriage(json);
  if (!input) {
    return Response.json({ error: "Invalid triage" }, { status: 400 });
  }

  try {
    const before = await getOpsSupportTicket(ref);
    if (!before) {
      return Response.json({ error: "Ticket not found" }, { status: 404 });
    }
    const loaded = await updateOpsSupportTriage(ref, access, input);
    if (!loaded) {
      return Response.json({ error: "Ticket not found" }, { status: 404 });
    }
    const changed =
      before.detail.status !== loaded.detail.status ||
      before.detail.severity !== loaded.detail.severity;
    if (changed) {
      await recordOperatorAudit({
        actorUserId: access,
        action: "ops.support_triage",
        ...(loaded.requesterUserId
          ? { entityType: "user" as const, entityId: loaded.requesterUserId }
          : {}),
        metadata: {
          ref: loaded.detail.ref,
          previousStatus: before.detail.status,
          nextStatus: loaded.detail.status,
          previousSeverity: before.detail.severity,
          nextSeverity: loaded.detail.severity,
        },
      });
    }
    return Response.json(loaded.detail);
  } catch (err) {
    return mapApiError(err, {
      route: "ops.support_triage",
      requestId,
      fallbackMessage: "The request failed. Nothing was changed.",
    });
  }
}

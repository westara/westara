import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  deleteContactInquiry,
  getContactInquiry,
  updateContactInquiry,
} from "@/lib/ops/contact-inbox";
import { contactInquiryPatchSchema } from "@/lib/ops/contact-inbox-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readId(id: string): string | null {
  return ID_RE.test(id) ? id : null;
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const access = await requireOpsApiAccess("feedback:view");
  if (access instanceof Response) return access;
  const { id: raw } = await ctx.params;
  const id = readId(raw);
  if (!id) return Response.json({ error: "Invalid id" }, { status: 400 });

  const entry = await getContactInquiry(id);
  if (!entry) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    await recordOperatorAudit({
      actorUserId: access,
      action: "ops.contact_view",
      entityType: "platform",
      entityId: id,
      metadata: { topic: entry.topic },
    });
  } catch {
    /* View still returns. The list view is the durable trail. */
  }

  return Response.json({ entry });
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("feedback:manage", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;
  const { id: raw } = await ctx.params;
  const id = readId(raw);
  if (!id) return Response.json({ error: "Invalid id" }, { status: 400 });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = contactInquiryPatchSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  try {
    const entry = await updateContactInquiry({
      id,
      actorUserId,
      status: parsed.data.status,
      internalNote: parsed.data.internalNote,
    });
    if (!entry) return Response.json({ error: "Not found" }, { status: 404 });
    await recordOperatorAudit({
      actorUserId,
      action: "ops.contact_status_updated",
      entityType: "platform",
      entityId: id,
      metadata: {
        status: entry.status,
        noteUpdated: parsed.data.internalNote !== undefined,
      },
    });
    return Response.json({ entry });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.contact.patch",
      userId: actorUserId,
      requestId,
      fallbackMessage: "Could not update the message",
    });
  }
}

/** Remove one website message, including its screenshot and stored replies. */
export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("feedback:manage", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;
  const { id: raw } = await ctx.params;
  const id = readId(raw);
  if (!id) return Response.json({ error: "Invalid id" }, { status: 400 });

  try {
    const removed = await deleteContactInquiry(id);
    if (!removed) return Response.json({ error: "Not found" }, { status: 404 });
    try {
      await recordOperatorAudit({
        actorUserId,
        action: "ops.contact_deleted",
        entityType: "platform",
        entityId: removed.id,
        metadata: { topic: removed.topic },
      });
    } catch (auditErr) {
      console.error("[api/ops/contact] delete audit failed", auditErr);
    }
    return Response.json({ ok: true, id: removed.id });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.contact.delete",
      userId: actorUserId,
      requestId,
      fallbackMessage: "Could not delete the message",
    });
  }
}

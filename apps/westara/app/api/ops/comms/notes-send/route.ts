import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { previewOrSendNotesDraft } from "@/lib/captain/comms/email-notes-send";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { RateLimitExceededError } from "@/lib/rate-limit";
import { opsNotesDraftSendSchema } from "@/lib/validations/ops";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Marketing Ops — preview or send a notes draft to confirmed captains only.
 */
export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("billing:comped", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = opsNotesDraftSendSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json(
      { error: first?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  // Preview stays on billing:comped. A live send is the same dual-control
  // gate as publishing a GTM offer to live.
  let sendActorId = actorUserId;
  if (!parsed.data.dryRun) {
    const publisher = await requireOpsApiAccess("billing:publish_gtm", {
      requestId,
    });
    if (publisher instanceof Response) return publisher;
    sendActorId = publisher;
  }

  try {
    const outcome = await previewOrSendNotesDraft({
      subject: parsed.data.subject,
      body: parsed.data.body,
      dryRun: parsed.data.dryRun,
      confirmCount: parsed.data.confirmCount,
      actorUserId: sendActorId,
    });

    if (!outcome.ok) {
      return Response.json(
        { error: outcome.error },
        { status: outcome.status },
      );
    }

    if (!outcome.result.dryRun) {
      try {
        await recordOperatorAudit({
          actorUserId: sendActorId,
          action: "ops.notes_draft_sent",
          entityType: "platform",
          metadata: {
            subject: outcome.result.subject,
            recipientCount: outcome.result.audience.eligible,
            sentCount: outcome.result.sent,
            skippedCount: outcome.result.skipped,
            failedCount: outcome.result.failed,
          },
        });
      } catch (err) {
        logger.error("ops.notes_draft.audit_failed", {
          error: err instanceof Error ? err.message : "unknown",
        });
      }
    }

    return Response.json(outcome.result);
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    return mapApiError(err, {
      route: "ops.comms.notes_send",
      requestId,
      fallbackMessage: "Could not send notes draft",
    });
  }
}

import { countNewContactInquiries } from "@/lib/ops/contact-inbox";
import {
  getOpsFeedbackReplyCounts,
  getOpsFeedbackSlaSummary,
  searchOpsFeedback,
} from "@/lib/ops/feedback-inbox";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsFeedbackSearchSchema } from "@/lib/validations/ops";

/** Cross-tenant feedback inbox — volunteered support content only. */
export async function GET(req: Request) {
  const access = await requireOpsApiAccess("feedback:view");
  if (access instanceof Response) return access;

  const { searchParams } = new URL(req.url);
  const parsed = opsFeedbackSearchSchema.safeParse({
    q: searchParams.get("q") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    topic: searchParams.get("topic") ?? undefined,
    sentiment: searchParams.get("sentiment") ?? undefined,
    negativeOnly: searchParams.get("negativeOnly") ?? undefined,
    hasScreenshot: searchParams.get("hasScreenshot") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
    replyWish: searchParams.get("replyWish") ?? undefined,
    replyStatus: searchParams.get("replyStatus") ?? undefined,
    plan: searchParams.get("plan") ?? undefined,
    pagePath: searchParams.get("pagePath") ?? undefined,
  });

  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  const from = parsed.data.from
    ? new Date(`${parsed.data.from}T00:00:00.000Z`)
    : undefined;
  const to = parsed.data.to
    ? new Date(`${parsed.data.to}T23:59:59.999Z`)
    : undefined;

  try {
    const [entries, sla, replyCounts, contactNewCount] = await Promise.all([
      searchOpsFeedback({
        q: parsed.data.q,
        status: parsed.data.status,
        topic: parsed.data.topic,
        sentiment: parsed.data.sentiment,
        negativeOnly: parsed.data.negativeOnly,
        hasScreenshot: parsed.data.hasScreenshot,
        from,
        to,
        limit: parsed.data.limit,
        replyWish: parsed.data.replyWish,
        replyStatus: parsed.data.replyStatus,
        plan: parsed.data.plan,
        pagePath: parsed.data.pagePath,
      }),
      getOpsFeedbackSlaSummary(),
      getOpsFeedbackReplyCounts(),
      countNewContactInquiries(),
    ]);

    return Response.json({
      entries,
      sla,
      replyCounts,
      contactNewCount,
      retention: {
        cleanupLastRunAt: null,
        cleanupJob: false,
      },
    });
  } catch (err) {
    console.error("[api/ops/feedback]", err);
    return Response.json(
      { error: "Could not load feedback inbox" },
      { status: 500 },
    );
  }
}

import { z } from "zod";

import { CONTACT_TOPICS } from "@/lib/captain/contact/contact-inquiry-shared";
import {
  countNewContactInquiries,
  searchContactInquiries,
} from "@/lib/ops/contact-inbox";
import { CONTACT_INQUIRY_STATUSES } from "@/lib/ops/contact-inbox-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const querySchema = z.object({
  q: z.string().max(200).optional(),
  status: z.enum(CONTACT_INQUIRY_STATUSES).optional(),
  topic: z.enum(CONTACT_TOPICS).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

/** Website contact inbox. */
export async function GET(req: Request) {
  const access = await requireOpsApiAccess("feedback:view");
  if (access instanceof Response) return access;

  const { searchParams } = new URL(req.url);
  const parsed = querySchema.safeParse({
    q: searchParams.get("q") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    topic: searchParams.get("topic") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  try {
    const [entries, newCount] = await Promise.all([
      searchContactInquiries(parsed.data),
      countNewContactInquiries(),
    ]);
    return Response.json({ entries, newCount });
  } catch (err) {
    console.error("[api/ops/contact]", err);
    return Response.json(
      { error: "Could not load contact inbox" },
      { status: 500 },
    );
  }
}

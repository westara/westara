import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getAccountStatement } from "@/lib/captain/accounts/account-statement";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  const accountId = z.string().uuid().safeParse(id);
  if (!accountId.success) {
    return NextResponse.json(
      { error: "Account not found.", code: "ACCOUNT_NOT_FOUND", requestId },
      { status: 404 },
    );
  }

  const url = new URL(request.url);
  const query = querySchema.safeParse({
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
  });
  if (!query.success) {
    return NextResponse.json(
      {
        error: "Invalid statement period.",
        code: "INVALID_DATE",
        requestId,
      },
      { status: 400 },
    );
  }

  try {
    const statement = await getAccountStatement({
      actorUserId: userId,
      accountId: accountId.data,
      periodStart: query.data.from,
      periodEnd: query.data.to,
    });
    return NextResponse.json(statement);
  } catch (err) {
    return mapApiError(err, {
      requestId,
      userId,
      route: "accounts.statement",
    });
  }
}

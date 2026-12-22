import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { radarPreviewForbiddenResponse } from "@/lib/captain/radar/radar-preview-access";
import { removeWatchlistItem } from "@/lib/captain/radar/watchlist";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const forbidden = await radarPreviewForbiddenResponse(userId, requestId);
  if (forbidden) return forbidden;

  try {
    const { id } = await context.params;
    const removed = await removeWatchlistItem(userId, id);
    if (!removed) {
      return jsonApiError(
        { error: "Not found", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "watchlist.delete",
      userId,
      requestId,
      fallbackMessage: "Could not remove watchlist item.",
    });
  }
}

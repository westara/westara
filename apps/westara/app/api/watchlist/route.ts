import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { radarPreviewForbiddenResponse } from "@/lib/captain/radar/radar-preview-access";
import {
  addWatchlistItem,
  getWatchlistRows,
} from "@/lib/captain/radar/watchlist";
import { createWatchlistItemSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const forbidden = await radarPreviewForbiddenResponse(userId, requestId);
  if (forbidden) return forbidden;

  try {
    const rows = await getWatchlistRows(userId);
    return NextResponse.json({ rows });
  } catch (error) {
    return mapApiError(error, {
      route: "watchlist.list",
      userId,
      requestId,
      fallbackMessage: "Could not load watchlist.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const forbidden = await radarPreviewForbiddenResponse(userId, requestId);
  if (forbidden) return forbidden;

  try {
    const json: unknown = await request.json();
    const body = createWatchlistItemSchema.parse(json);
    const row = await addWatchlistItem(userId, body);
    return NextResponse.json({ row }, { status: 201 });
  } catch (err) {
    return mapApiError(err, {
      route: "watchlist.create",
      userId,
      requestId,
      fallbackMessage: "Could not add to watchlist.",
    });
  }
}

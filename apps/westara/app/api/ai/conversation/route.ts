import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  clearAiConversation,
  getActiveConversation,
} from "@/lib/captain/ai/ai-assistant";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const conversation = await getActiveConversation(userId);
    return NextResponse.json({ ok: true, conversation });
  } catch (error) {
    return mapApiError(error, {
      route: "ai.conversation.get",
      userId,
      requestId,
      fallbackMessage: "Could not load conversation.",
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await clearAiConversation(userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "ai.conversation.delete",
      userId,
      requestId,
      fallbackMessage: "Could not clear conversation.",
    });
  }
}

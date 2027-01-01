import { NextResponse } from "next/server";

import { getApiUserId } from "@/lib/auth/session";
import {
  getInvitePreviewByToken,
  isInviteAlreadyAcceptedByUser,
} from "@/lib/household/invites";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim();
  if (!token) {
    return NextResponse.json({ error: "Token required." }, { status: 400 });
  }

  const preview = await getInvitePreviewByToken(token);
  if (!preview) {
    const userId = await getApiUserId();
    if (userId && (await isInviteAlreadyAcceptedByUser(token, userId))) {
      return NextResponse.json({ ok: true, alreadyAccepted: true });
    }
    return NextResponse.json({ error: "Invite not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, preview });
}

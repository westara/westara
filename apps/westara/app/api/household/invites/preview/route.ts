import { NextResponse } from "next/server";

import { getInvitePreviewByToken } from "@/lib/household/invites";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim();
  if (!token) {
    return NextResponse.json({ error: "Token required." }, { status: 400 });
  }

  const preview = await getInvitePreviewByToken(token);
  if (!preview) {
    return NextResponse.json({ error: "Invite not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, preview });
}

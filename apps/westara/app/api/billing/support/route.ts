import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getSupportPanelSnapshot } from "@/lib/billing/donations";

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const snapshot = await getSupportPanelSnapshot(userId);
  if (!snapshot) {
    return NextResponse.json({ error: "No household found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, snapshot });
}

import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getSupportPanelSnapshot } from "@/lib/billing/donations";
import { isSovereign } from "@/lib/deployment/mode";

export async function GET() {
  if (!isSovereign()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const snapshot = await getSupportPanelSnapshot(userId);
  if (!snapshot) {
    return NextResponse.json({ error: "No household found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, snapshot });
}

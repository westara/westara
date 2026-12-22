import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getBudgetPlatformOverrides } from "@/lib/captain/budget/budget-platform-overrides";

export const dynamic = "force-dynamic";

/** Read-only platform taxonomy overrides for authenticated captain users. */
export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const overrides = await getBudgetPlatformOverrides();
  return NextResponse.json({ ok: true, overrides });
}

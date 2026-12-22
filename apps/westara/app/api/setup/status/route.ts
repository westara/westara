import { NextResponse } from "next/server";

import { getSetupStatus } from "@/lib/onboarding/setup-service";

export async function GET() {
  const status = await getSetupStatus();
  return NextResponse.json({ ok: true, ...status });
}

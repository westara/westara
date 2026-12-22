import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getFxMetadata } from "@/lib/captain/fx/fx-service";
import { getCaptainProfile } from "@/lib/captain/profile";

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const profile = await getCaptainProfile(userId);
  const metadata = await getFxMetadata(profile.baseCurrency);

  return NextResponse.json({ ok: true, ...metadata });
}

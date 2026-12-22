import { NextResponse } from "next/server";

import { buildDeploymentRuntime } from "@/lib/deployment/runtime";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

export async function GET() {
  const locale = await resolveRequestLocale();
  const runtime = await buildDeploymentRuntime({ locale });
  return NextResponse.json({ runtime });
}

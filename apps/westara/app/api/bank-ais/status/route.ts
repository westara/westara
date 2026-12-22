import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBankAisError } from "@/lib/captain/bank-ais/bank-ais-error-map-shared";
import { loadBankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-service";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  try {
    const status = await loadBankAisPlatformStatus(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, ...status });
  } catch (err) {
    const mapped = mapBankAisError(err);
    logger.warn("bank_ais.status.failed", {
      userId,
      status: mapped.status,
      code: typeof mapped.body.code === "string" ? mapped.body.code : undefined,
      error: err instanceof Error ? err.message : "Status failed",
    });
    // Never return raw vendor/exception text to the client.
    return NextResponse.json(
      {
        error:
          typeof mapped.body.error === "string"
            ? mapped.body.error
            : "Bank connection status is temporarily unavailable. Your data is safe — import CSV or CAMT if you need transactions now.",
        code:
          typeof mapped.body.code === "string"
            ? mapped.body.code
            : "STATUS_UNAVAILABLE",
      },
      { status: mapped.status >= 400 ? mapped.status : 503 },
    );
  }
}

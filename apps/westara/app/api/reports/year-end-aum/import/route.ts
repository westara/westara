import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getYearEndAumReport } from "@/lib/captain/reports/aum-report";
import { reportsLockedResponse } from "@/lib/captain/reports/reports-access";
import { parseYearEndAumFile } from "@/lib/captain/reports/year-end-aum-import-shared";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const locked = await reportsLockedResponse(userId, requestId);
  if (locked) return locked;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonApiError(
      { error: "Invalid form data", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonApiError(
      { error: "Missing file", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  if (file.size > MAX_BYTES) {
    return jsonApiError(
      {
        error: "File too large (max 5 MB)",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    const buffer = await file.arrayBuffer();
    const preview = parseYearEndAumFile(buffer, file.name);
    const report = await getYearEndAumReport(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    const existingYears = report.rows.map((row) => row.year);

    return NextResponse.json({
      ok: true,
      preview,
      existingYears,
    });
  } catch (error) {
    return mapApiError(error, {
      route: "reports.year-end-aum.import.preview",
      userId,
      requestId,
      fallbackMessage: "Could not parse year-end AUM file.",
    });
  }
}

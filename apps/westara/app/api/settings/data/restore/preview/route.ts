import { NextResponse } from "next/server";

import { DomainError } from "@/lib/api/domain-error-shared";
import { attachRequestId } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  previewCaptainDataExportRestore,
  readDataExportRestoreZip,
} from "@/lib/captain/core/data-export-restore";
import {
  DataExportRestoreError,
  dataExportRestoreHttpStatus,
} from "@/lib/captain/core/data-export-restore-shared";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

/** Preview a Datenexport ZIP. No writes. Ops flag off returns 404. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await consumeUserRateLimit(userId, "data_export_restore_preview");
    const form = await request.formData();
    const bytes = await readDataExportRestoreZip(form);
    const preview = await previewCaptainDataExportRestore(userId, bytes);
    return attachRequestId(NextResponse.json(preview), requestId);
  } catch (err) {
    return restoreErrorResponse(err, requestId);
  }
}

function restoreErrorResponse(err: unknown, requestId: string): NextResponse {
  if (isRateLimitExceededError(err)) {
    return attachRequestId(
      NextResponse.json({ error: err.message }, { status: 429 }),
      requestId,
    );
  }
  if (err instanceof DataExportRestoreError) {
    return attachRequestId(
      NextResponse.json(
        { error: err.message },
        { status: dataExportRestoreHttpStatus(err.code) },
      ),
      requestId,
    );
  }
  if (err instanceof DomainError) {
    return attachRequestId(
      NextResponse.json(
        { error: "Could not restore the export." },
        { status: err.httpStatus },
      ),
      requestId,
    );
  }
  return attachRequestId(
    NextResponse.json(
      { error: "Could not restore the export." },
      { status: 500 },
    ),
    requestId,
  );
}

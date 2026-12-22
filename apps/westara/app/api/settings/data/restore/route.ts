import { NextResponse } from "next/server";

import { DomainError } from "@/lib/api/domain-error-shared";
import { attachRequestId } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  readDataExportRestoreZip,
  restoreCaptainDataExport,
} from "@/lib/captain/core/data-export-restore";
import {
  DataExportRestoreError,
  dataExportRestoreHttpStatus,
} from "@/lib/captain/core/data-export-restore-shared";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";

/** Replace an empty household from a Datenexport ZIP. Ops flag off returns 404. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await consumeUserRateLimit(userId, "data_export_restore");
    const form = await request.formData();
    const bytes = await readDataExportRestoreZip(form);
    const confirmReset = form.get("confirmReset") === "true";
    const result = await restoreCaptainDataExport(userId, bytes, confirmReset);
    return attachRequestId(
      NextResponse.json({ ok: true, restored: result.restored }),
      requestId,
    );
  } catch (err) {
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
}

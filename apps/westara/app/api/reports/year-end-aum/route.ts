import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  deleteYearEndAumEntry,
  getYearEndAumReport,
  upsertYearEndAumEntry,
} from "@/lib/captain/reports/aum-report";
import { reportsLockedResponse } from "@/lib/captain/reports/reports-access";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { yearEndAumPatchSchema } from "@/lib/validations";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const locked = await reportsLockedResponse(userId, requestId);
  if (locked) return locked;

  try {
    const report = await getYearEndAumReport(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, ...report });
  } catch (error) {
    return mapApiError(error, {
      route: "reports.year-end-aum.get",
      userId,
      requestId,
      fallbackMessage: "Could not load year-end AUM.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const locked = await reportsLockedResponse(userId, requestId);
  if (locked) return locked;

  let body: z.infer<typeof yearEndAumPatchSchema>;
  try {
    body = yearEndAumPatchSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const personFilter = personFilterFromRequestUrl(request.url);
    const entry = await upsertYearEndAumEntry(userId, body, personFilter);
    const report = await getYearEndAumReport(userId, personFilter);
    return NextResponse.json({ ok: true, entry, ...report });
  } catch (error) {
    return mapApiError(error, {
      route: "reports.year-end-aum.patch",
      userId,
      requestId,
      fallbackMessage: "Could not save year-end AUM.",
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const locked = await reportsLockedResponse(userId, requestId);
  if (locked) return locked;

  const year = Number(new URL(request.url).searchParams.get("year"));
  if (!Number.isInteger(year) || year < 1990 || year > 2100) {
    return jsonApiError(
      { error: "Invalid year", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const personFilter = personFilterFromRequestUrl(request.url);
    const deleted = await deleteYearEndAumEntry(userId, year, personFilter);
    if (!deleted) {
      return jsonApiError(
        { error: "Year not found", code: "NOT_FOUND", requestId },
        404,
      );
    }

    const report = await getYearEndAumReport(userId, personFilter);
    return NextResponse.json({ ok: true, ...report });
  } catch (error) {
    return mapApiError(error, {
      route: "reports.year-end-aum.delete",
      userId,
      requestId,
      fallbackMessage: "Could not delete year-end AUM.",
    });
  }
}

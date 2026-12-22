import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getYearEndAumReport } from "@/lib/captain/reports/aum-report";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { commitYearEndAumImport } from "@/lib/captain/reports/year-end-aum-import";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

const importRowSchema = z.object({
  year: z.number().int().min(1990).max(2100),
  asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalAum: z.number().finite().nonnegative(),
  stocksEur: z.number().finite().nonnegative().nullable().optional(),
  btcEur: z.number().finite().nonnegative().nullable().optional(),
  cashEur: z.number().finite().nonnegative().nullable().optional(),
  taxRefundEur: z.number().finite().nonnegative().nullable().optional(),
  sourceRow: z.number().int().positive(),
});

const rowOverrideSchema = z.enum(["upsert", "skip"]);

const commitSchema = z
  .object({
    conflictPolicy: z.enum(["update", "skip"]),
    rows: z.array(importRowSchema).min(1).max(100),
    rowOverrides: z
      .record(z.coerce.number().int(), rowOverrideSchema)
      .optional(),
  })
  .strict();

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof commitSchema>;
  try {
    body = commitSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const personFilter = personFilterFromRequestUrl(request.url);
    const { result } = await commitYearEndAumImport(userId, {
      conflictPolicy: body.conflictPolicy,
      rowOverrides: body.rowOverrides,
      rows: body.rows.map((row) => ({
        year: row.year,
        asOfDate: row.asOfDate,
        totalAum: row.totalAum,
        stocksEur: row.stocksEur ?? null,
        btcEur: row.btcEur ?? null,
        cashEur: row.cashEur ?? null,
        taxRefundEur: row.taxRefundEur ?? null,
        sourceRow: row.sourceRow,
      })),
      personFilter,
    });
    // The import stays open to every plan, but the report itself is paid:
    // free users get the import result only, never the report (S2-B1).
    if (!(await canViewReports(userId))) {
      return NextResponse.json({ ok: true, result });
    }
    const report = await getYearEndAumReport(userId, personFilter);

    return NextResponse.json({ ok: true, result, ...report });
  } catch (error) {
    return mapApiError(error, {
      route: "reports.year-end-aum.import.commit",
      userId,
      requestId,
      fallbackMessage: "Could not commit year-end AUM import.",
    });
  }
}

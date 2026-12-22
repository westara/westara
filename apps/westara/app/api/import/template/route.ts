import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { parseBrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import { COMDIRECT_CSV_TEMPLATE } from "@/lib/captain/import/parsers/comdirect-parser";
import { ETORO_CSV_TEMPLATE } from "@/lib/captain/import/parsers/etoro-parser";
import { GENERIC_CSV_TEMPLATE } from "@/lib/captain/import/parsers/generic-csv-mapper";
import { ROBINHOOD_CSV_TEMPLATE } from "@/lib/captain/import/parsers/robinhood-parser";
import { TRADE_REPUBLIC_CSV_TEMPLATE } from "@/lib/captain/import/parsers/trade-republic-parser";
import { VOLKSBANK_CSV_TEMPLATE } from "@/lib/captain/import/parsers/volksbank-parser";
import { buildWestaraImportTemplate } from "@/lib/captain/import/seed-workbook";

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format");
  const broker = parseBrokerPresetId(searchParams.get("broker"));

  if (format === "csv") {
    const body =
      broker === "volksbank"
        ? VOLKSBANK_CSV_TEMPLATE
        : broker === "comdirect"
          ? COMDIRECT_CSV_TEMPLATE
          : broker === "trade_republic"
            ? TRADE_REPUBLIC_CSV_TEMPLATE
            : broker === "etoro"
              ? ETORO_CSV_TEMPLATE
              : broker === "robinhood"
                ? ROBINHOOD_CSV_TEMPLATE
                : GENERIC_CSV_TEMPLATE;
    const filename =
      broker === "volksbank"
        ? "volksbank-depot-example.csv"
        : broker === "comdirect"
          ? "comdirect-depot-example.csv"
          : broker === "trade_republic"
            ? "trade-republic-activity-example.csv"
            : broker === "etoro"
              ? "etoro-account-activity-example.csv"
              : broker === "robinhood"
                ? "robinhood-activity-example.csv"
                : "broker-import-example.csv";
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const buffer = buildWestaraImportTemplate();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="Westara-Import-Template.json"',
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * Trade Republic activity CSV → Captain logbook rows.
 */

import { parseNumber } from "@/lib/captain/import/import-parse-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import { parseGenericCsv } from "@/lib/captain/import/parsers/generic-csv-mapper";
import { parseBrokerDate } from "@/lib/captain/import/parsers/parse-date-shared";

export function isTradeRepublicCsv(text: string): boolean {
  const sample = text.slice(0, 4000).toLowerCase();
  if (sample.includes("trade republic") || sample.includes("traderepublic")) {
    return true;
  }
  return (
    sample.includes("asset name") &&
    sample.includes("number of shares") &&
    sample.includes("position id")
  );
}

function mapTradeRepublicType(raw: string): string {
  const v = raw.trim().toLowerCase();
  if (v.includes("buy") || v.includes("savings plan")) return "Buy";
  if (v.includes("sell")) return "Sell";
  if (v.includes("dividend") || v.includes("interest")) return "Dividend";
  if (v.includes("deposit") || v.includes("incoming")) return "Transfer In";
  if (v.includes("withdraw") || v.includes("outgoing")) return "Transfer Out";
  // Empty type is not a buy — filtered out below.
  return raw.trim();
}

export function parseTradeRepublicCsv(
  text: string,
  defaultAccount = "Trade Republic",
): BrokerTransactionRow[] {
  try {
    const parsed = parseGenericCsv(text, { defaultAccount });
    return parsed.rows
      .map((row) => ({
        ...row,
        Type: mapTradeRepublicType(row.Type),
      }))
      .filter((row) => row.Type.trim().length > 0);
  } catch {
    // Fall through to manual row scan for minimal exports.
  }

  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error("No importable rows found in Trade Republic CSV");
  }

  const delimiter = lines[0].includes(";") ? ";" : ",";
  const headers = lines[0]
    .split(delimiter)
    .map((header) => header.replace(/^"|"$/g, "").trim());
  const out: BrokerTransactionRow[] = [];

  for (const line of lines.slice(1)) {
    const cells = line
      .split(delimiter)
      .map((cell) => cell.replace(/^"|"$/g, "").trim());
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? "";
    });

    const date = parseBrokerDate(row.Date ?? row.Datum);
    if (!date) continue;

    const isin = row.ISIN ?? "";
    const name = row["Asset name"] ?? row.Name ?? "";
    const symbol = isin || name.split(/\s+/)[0]?.toUpperCase() || "UNKNOWN";
    const amount = parseNumber(row.Value ?? row.Amount);

    const mappedType = mapTradeRepublicType(row.Type ?? "");
    if (!mappedType.trim()) continue;

    out.push({
      Date: date,
      Account: defaultAccount,
      Symbol: symbol,
      Name: name || symbol,
      Type: mappedType,
      Qty: parseNumber(row["Number of shares"] ?? row.Quantity) ?? 0,
      Price: undefined,
      Amount: amount != null ? Math.abs(amount) : undefined,
      Fee: 0,
      Tax: 0,
      Currency: row.Currency || "EUR",
      ISIN: isin || undefined,
      "External Ref":
        row["Position ID"] || row.PositionID || row["Order ID"] || undefined,
    });
  }

  if (out.length === 0) {
    throw new Error("No importable rows found in Trade Republic CSV");
  }

  return out;
}

export const TRADE_REPUBLIC_CSV_TEMPLATE = [
  "Date,Time,Type,Value,Currency,FX rate,Number of shares,Asset name,ISIN,Position ID",
  "2026-01-15,10:00:00,Buy,1500.00,EUR,1.0000,10,Apple Inc,US0378331005,abc-123",
  "2026-02-20,09:00:00,Dividend,25.00,EUR,1.0000,0,Apple Inc,US0378331005,abc-123",
].join("\n");

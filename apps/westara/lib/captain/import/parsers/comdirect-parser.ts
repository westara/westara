/**
 * Comdirect depot CSV → Captain logbook rows.
 */

import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import { parseGenericCsv } from "@/lib/captain/import/parsers/generic-csv-mapper";

export function isComdirectCsv(text: string): boolean {
  const sample = text.slice(0, 4000).toLowerCase();
  if (sample.includes("comdirect")) return true;
  return (
    sample.includes("wertpapiername") &&
    sample.includes("vorgang") &&
    (sample.includes("wkn") || sample.includes("isin"))
  );
}

export function parseComdirectCsv(
  text: string,
  defaultAccount = "Comdirect Depot",
): BrokerTransactionRow[] {
  const parsed = parseGenericCsv(text, { defaultAccount });
  return parsed.rows;
}

export const COMDIRECT_CSV_TEMPLATE = [
  "Datum;Vorgang;Wertpapiername;WKN;ISIN;Stück;Kurs;Betrag;Gebühr;Steuer;Währung",
  "15.01.2026;Kauf;Apple Inc;865985;US0378331005;10;150,00;1500,00;1,00;0,00;EUR",
  "20.02.2026;Dividende;Apple Inc;865985;US0378331005;10;0,00;25,00;0,00;3,75;EUR",
].join("\n");

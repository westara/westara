/** Workbook tab catalogue. Preview and row audit both read this; it imports neither. */

import type { ImportSheetInfo, ImportSheetKey } from "@/lib/captain/core/types";

export const SHEET_SPECS: {
  key: string;
  labelKey: string;
  required: boolean;
  aliases: string[];
}[] = [
  {
    key: "accounts",
    labelKey: "sheets.accounts",
    required: false,
    aliases: ["accounts", "account"],
  },
  {
    key: "holdings",
    labelKey: "sheets.holdings",
    required: false,
    aliases: ["holdings", "holding", "portfolio"],
  },
  {
    key: "transactions",
    labelKey: "sheets.transactions",
    required: false,
    aliases: ["transactions", "transaction", "log", "logbook"],
  },
  {
    key: "closed",
    labelKey: "sheets.closed",
    required: false,
    aliases: ["closed", "closed positions", "closed position"],
  },
  {
    key: "dividends",
    labelKey: "sheets.dividends",
    required: false,
    aliases: ["dividends", "dividend"],
  },
  {
    key: "budget",
    labelKey: "sheets.budget",
    required: false,
    aliases: ["budget"],
  },
  {
    key: "aum",
    labelKey: "sheets.aum",
    required: false,
    aliases: ["aum", "aum summary", "summary"],
  },
  {
    key: "momentum",
    labelKey: "sheets.momentum",
    required: false,
    aliases: ["momentum", "signals"],
  },
];

export function resolveSheetKeyFromTab(
  tab: string,
  sheets: ImportSheetInfo[],
): ImportSheetKey | null {
  const normalized = tab.trim().toLowerCase();
  if (!normalized || normalized === "workbook") return null;

  for (const sheet of sheets) {
    if (sheet.tabName?.trim().toLowerCase() === normalized) {
      return sheet.key as ImportSheetKey;
    }
  }

  for (const spec of SHEET_SPECS) {
    if (spec.aliases.some((alias) => normalized.includes(alias))) {
      return spec.key as ImportSheetKey;
    }
  }

  return null;
}

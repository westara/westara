"use client";

/**
 * Server-decided full-IBAN match for the CAMT CLBD default (the browser never
 * holds accounts.iban).
 */

import { useEffect, useState } from "react";

import type { BankCsvImportAccountModel } from "@/hooks/use-bank-csv-import-account";
import type { BankCsvImportState } from "@/hooks/use-bank-csv-import-state";
import { isValidIbanFormat } from "@/lib/captain/accounts/account-iban-shared";
import {
  bankImportAccountFullIbanMatched,
  fetchBankImportFullIbanMatchAccountIds,
} from "@/lib/captain/budget/bank-import-fleet-cash-shared";

export function useBankImportFullIbanMatch(input: {
  parseSummary: BankCsvImportState["parseSummary"];
  effectiveIntegrity: BankCsvImportAccountModel["effectiveIntegrity"];
  importAccountId: string;
  creatingFromFile: boolean;
}) {
  const { parseSummary, effectiveIntegrity } = input;
  const [fullIbanMatch, setFullIbanMatch] = useState<{
    iban: string;
    accountIds: string[] | null;
  } | null>(null);
  // The file's own CLBD: CAMT, and no typed opening/closing override.
  const closingFromCamt =
    parseSummary?.isCamt === true &&
    effectiveIntegrity != null &&
    effectiveIntegrity === parseSummary.integrity &&
    effectiveIntegrity.closing != null;
  // Ask the server which accounts carry this file's full IBAN: only for a
  // CAMT CLBD (the only case it can turn the default on). Ids come back,
  // never the stored IBANs.
  const fileIban = parseSummary?.iban ?? null;
  const askFullIbanMatch =
    closingFromCamt && fileIban != null && isValidIbanFormat(fileIban);
  useEffect(() => {
    if (!askFullIbanMatch || fileIban == null) return;
    const controller = new AbortController();
    void fetchBankImportFullIbanMatchAccountIds(
      fileIban,
      controller.signal,
    ).then((accountIds) => {
      if (!controller.signal.aborted) {
        setFullIbanMatch({ iban: fileIban, accountIds });
      }
    });
    return () => controller.abort();
  }, [askFullIbanMatch, fileIban]);
  const accountFullIbanMatched = bankImportAccountFullIbanMatched({
    accountId: input.importAccountId,
    creatingFromFile: input.creatingFromFile,
    matchAccountIds:
      askFullIbanMatch && fullIbanMatch?.iban === fileIban
        ? fullIbanMatch.accountIds
        : null,
  });
  return { closingFromCamt, accountFullIbanMatched };
}

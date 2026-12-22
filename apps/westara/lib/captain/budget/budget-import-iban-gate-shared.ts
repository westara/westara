/** File IBAN vs selected cash account — refuse mismatch and mixed statements. */

import {
  isValidIbanFormat,
  normalizeIban,
} from "@/lib/captain/accounts/account-iban-shared";
import { bankImportProductKindsConflict } from "@/lib/captain/budget/bank-import-card-signal-shared";
import {
  accountLast4,
  type BankImportAccountOption,
  bankImportAccountProductKind,
  bankImportIbanLast4,
  bankImportStatementProductKind,
  matchBankImportAccountIdByIban,
} from "@/lib/captain/budget/budget-import-label-shared";

export type BankImportIbanGateCode = "ok" | "mismatch" | "mixed_statement";

export type BankImportIbanGateResult = {
  ok: boolean;
  code: BankImportIbanGateCode;
};

export type BankImportIbanGateInput = {
  fileIban?: string | null;
  multiStatement?: boolean;
  selected?:
    | (Pick<BankImportAccountOption, "id" | "name" | "iban" | "ibanLast4"> &
        Partial<Pick<BankImportAccountOption, "accountType">>)
    | null;
  accounts?: readonly BankImportAccountOption[];
  fileAccountName?: string | null;
};

/**
 * Enforce that a file lands on the account that owns its IBAN.
 * Mixed multi-statement files are refused (import one account at a time).
 * A file with no IBAN cannot be gated here.
 */
export function evaluateBankImportIbanGate(
  input: BankImportIbanGateInput,
): BankImportIbanGateResult {
  if (input.multiStatement) {
    return { ok: false, code: "mixed_statement" };
  }
  const fileIban = normalizeIban(input.fileIban);
  if (!fileIban) return { ok: true, code: "ok" };
  const selected = input.selected;
  if (!selected) return { ok: true, code: "ok" };

  // Open Banking and some labels only carry the last four characters.
  if (!isValidIbanFormat(fileIban)) {
    const fileTail = fileIban.length >= 4 ? fileIban.slice(-4) : "";
    const selectedTail = accountLast4(selected);
    if (fileTail.length === 4 && selectedTail && selectedTail !== fileTail) {
      return { ok: false, code: "mismatch" };
    }
    return { ok: true, code: "ok" };
  }

  const selectedIban = isValidIbanFormat(selected.iban)
    ? normalizeIban(selected.iban)
    : null;
  if (selectedIban && selectedIban === fileIban) {
    return { ok: true, code: "ok" };
  }
  if (selectedIban && selectedIban !== fileIban) {
    return { ok: false, code: "mismatch" };
  }

  const fileLast4 = bankImportIbanLast4(fileIban);
  const selectedTail = accountLast4(selected);
  if (fileLast4 && selectedTail && selectedTail !== fileLast4) {
    return { ok: false, code: "mismatch" };
  }
  if (fileLast4 && selectedTail && selectedTail === fileLast4) {
    // S2-8 / S2-12: the file IBAN is the card signal when the bank has one,
    // else the product name. Both directions are one rule: a Giro file on a
    // card account and a card file on the Giro are refused.
    const fileKind = bankImportStatementProductKind({
      fileIban,
      fileAccountName: input.fileAccountName,
    });
    const selectedKind = bankImportAccountProductKind({
      accountType: selected.accountType,
      name: selected.name,
    });
    if (bankImportProductKindsConflict(fileKind, selectedKind)) {
      return { ok: false, code: "mismatch" };
    }
  }

  const owner = matchBankImportAccountIdByIban(input.accounts ?? [], fileIban);
  if (owner && owner !== selected.id) {
    return { ok: false, code: "mismatch" };
  }
  return { ok: true, code: "ok" };
}

export function bankImportIbanGateErrorCode(
  code: BankImportIbanGateCode,
): "IMPORT_IBAN_MISMATCH" | "IMPORT_MIXED_STATEMENT" | null {
  if (code === "mismatch") return "IMPORT_IBAN_MISMATCH";
  if (code === "mixed_statement") return "IMPORT_MIXED_STATEMENT";
  return null;
}

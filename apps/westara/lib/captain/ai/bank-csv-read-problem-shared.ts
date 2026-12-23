/** A bank file that gave no bookings, in a form the import sheet can explain. */

import type { BankCsvIssue } from "@/lib/captain/ai/bank-csv-layout-shared";

export type BankCsvReadProblemCode =
  | BankCsvIssue["code"]
  /** Depot activity. Belongs to the trades import. */
  | "broker_file"
  /** PDF, Excel, a picture. */
  | "wrong_type";

export type BankCsvReadProblem = {
  code: BankCsvReadProblemCode;
  fileName: string | null;
  /** Column names only. Never a booking. */
  columns: string[];
};

export function bankCsvReadProblem(
  code: BankCsvReadProblemCode,
  fileName: string | null,
): BankCsvReadProblem {
  return { code, fileName, columns: [] };
}

const REPORTABLE = new Set<BankCsvReadProblemCode>([
  "no_table",
  "no_amount",
  "no_date",
  "no_amount_values",
]);

/** The first problem whose column names help to teach a new format. */
export function reportableReadProblem(
  problems: readonly BankCsvReadProblem[],
): BankCsvReadProblem | null {
  return (
    problems.find((p) => REPORTABLE.has(p.code) && p.columns.length > 0) ?? null
  );
}

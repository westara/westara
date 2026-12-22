/**
 * Bank CSV save plan / merge mode contracts.
 * Focused entry point — implementation remains in bank-csv-shared for now.
 */

export {
  analyzeBankCsvDupImpact,
  BANK_CSV_MAX_IMPORT_ROWS,
  BANK_CSV_REVIEW_PAGE_SIZE,
  type BankCsvDupImpact,
  type BankCsvSaveMergeMode,
  type BankCsvSavePlan,
  type BankCsvTransactionRow,
  buildBankCsvSavePlan,
} from "@/lib/captain/ai/bank-csv-shared";

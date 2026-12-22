/** Translator shape the bulk-delete views take (next-intl `t` or a test stub). */
export type BudgetBulkT = (
  key: string,
  values?: Record<string, string | number>,
) => string;

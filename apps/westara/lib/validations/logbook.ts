import { z } from "zod";

import {
  LOGBOOK_EXPORT_MAX_ROWS,
  LOGBOOK_MAX_SEARCH_LENGTH,
  LOGBOOK_SORT_COLUMNS,
  LOGBOOK_YEAR_MAX,
  LOGBOOK_YEAR_MIN,
  normalizeLogbookSearchQuery,
} from "@/lib/captain/reports/logbook-shared";

export const logbookTransactionTypeSchema = z.enum([
  "buy",
  "sell",
  "dividend",
  "transfer_in",
  "transfer_out",
  "stock_split",
  "fee",
  "opening_balance",
]);

export const logbookListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce
    .number()
    .int()
    .min(10)
    .max(LOGBOOK_EXPORT_MAX_ROWS)
    .optional(),
  query: z
    .string()
    .max(LOGBOOK_MAX_SEARCH_LENGTH)
    .transform((value) => normalizeLogbookSearchQuery(value))
    .optional(),
  accountId: z.string().uuid().optional(),
  transactionType: z
    .enum([
      "buy",
      "sell",
      "dividend",
      "transfer_in",
      "transfer_out",
      "stock_split",
      "fee",
      "opening_balance",
      "all",
    ])
    .optional(),
  year: z.coerce
    .number()
    .int()
    .min(LOGBOOK_YEAR_MIN)
    .max(LOGBOOK_YEAR_MAX)
    .optional(),
  sortBy: z.enum(LOGBOOK_SORT_COLUMNS).optional(),
  sortDir: z.enum(["asc", "desc"]).optional(),
  /** "0" / "false" skips realized P&L enrichment (export path). */
  enrichRealized: z
    .union([z.enum(["0", "1", "true", "false"]), z.boolean()])
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (typeof value === "boolean") return value;
      return value === "1" || value === "true";
    }),
});

export type LogbookListQueryInput = z.infer<typeof logbookListQuerySchema>;

export const logbookTransactionCreateSchema = z.object({
  accountId: z.string().uuid(),
  symbol: z.string().trim().min(1).max(32),
  name: z.string().trim().max(128).nullable().optional(),
  transactionType: logbookTransactionTypeSchema,
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  quantity: z
    .number()
    .refine((value) => Number.isFinite(value) && Math.abs(value) > 0, {
      message: "Quantity must be greater than zero.",
    }),
  price: z.number().nonnegative().nullable().optional(),
  amountEur: z.number(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  fxRate: z.number().positive().nullable().optional(),
  fee: z.number().nonnegative().nullable().optional(),
  tax: z.number().nonnegative().nullable().optional(),
  exchange: z.string().trim().max(64).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  externalRef: z.string().trim().min(1).max(128).nullable().optional(),
  instrument: z
    .object({
      assetClass: z.enum([
        "bitcoin",
        "us_equity",
        "eu_equity",
        "etf",
        "cash",
        "other",
      ]),
      pricingTicker: z.string().trim().min(1).max(48),
      isin: z.string().trim().max(12).nullable().optional(),
      wkn: z.string().trim().max(6).nullable().optional(),
      coingeckoId: z.string().trim().max(64).nullable().optional(),
      verifyQuote: z.boolean().optional(),
    })
    .optional(),
  /** Acknowledge near-duplicate warning and insert anyway. */
  confirmDuplicate: z.boolean().optional(),
});

export type LogbookTransactionCreateInput = z.infer<
  typeof logbookTransactionCreateSchema
>;

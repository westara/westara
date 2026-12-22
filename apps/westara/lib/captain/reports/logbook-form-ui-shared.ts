/**
 * Shared class names / icons for logbook trade form fields and chrome.
 */

import {
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  type LucideIcon,
  Percent,
  Receipt,
  Repeat,
  Split,
} from "lucide-react";

import type { TransactionType } from "@/lib/captain/core/types";

export const LOGBOOK_FORM_INPUT_CLS = "captain-input h-10 min-h-10 px-4";
export const LOGBOOK_FORM_SELECT_CLS =
  "captain-select h-10 min-h-10 w-full px-4";
export const LOGBOOK_FORM_FIELD_STACK = "min-w-0 space-y-2.5";
export const LOGBOOK_FORM_FIELD_GRID = "grid gap-x-6 gap-y-5 md:grid-cols-2";
export const LOGBOOK_FORM_BTN_OUTLINE = "captain-button captain-button-outline";
/**
 * Gold primary CTA classes for native `<button>` / additive className.
 * On shadcn `<Button>`, prefer `variant="gold"` (avoids default `bg-primary` charcoal).
 * Includes `captain-bg-gold*` so paint wins even when both class sets apply.
 */
export const LOGBOOK_FORM_BTN_GOLD =
  "captain-button captain-button-gold captain-bg-gold captain-bg-gold-hover captain-text-on-gold";
export const LOGBOOK_FORM_BTN_DESTRUCTIVE =
  "captain-button captain-button-destructive";

export const LOGBOOK_FORM_TYPE_ICONS: Partial<
  Record<TransactionType, LucideIcon>
> = {
  buy: ArrowDownLeft,
  sell: ArrowUpRight,
  dividend: Percent,
  opening_balance: Landmark,
  transfer_in: Repeat,
  transfer_out: Repeat,
  stock_split: Split,
  fee: Receipt,
};

/** Shared calm chrome for Budget forecast & spending — mirrors Reports / Household rhythm. */

import {
  CAPTAIN_FILTER_CHIP_ACTIVE_CLASS,
  CAPTAIN_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";

/** Full page title — pairs with Budget (year plan). */
export const BUDGET_SPEND_PAGE_TITLE = "Actuals";

/** Sidebar / compact nav label. */
export const BUDGET_SPEND_NAV_LABEL = "Actuals";

/** Help & Learn deep link — opens household-budget answer on /help. */
export const BUDGET_PLAIN_GUIDE_HELP_HREF = "/help?item=household-budget";

export const BUDGET_BANK_IMPORT_HELP_HREF = "/help?item=household-bank-import";

export const BUDGET_TRANSACTION_INBOX_HELP_HREF =
  "/help?item=household-transaction-inbox";

export const BUDGET_RECONCILE_HELP_HREF =
  "/help?item=household-reconcile-status";

export const BUDGET_AUTOPILOT_HELP_HREF =
  "/help?item=household-autopilot-rules";

export const BUDGET_ACTUALS_SPLIT_HELP_HREF = "/help?item=actuals-split";

export const BUDGET_ACTUALS_RECEIPT_HELP_HREF =
  "/help?item=actuals-receipt-match";

/** Mobile bottom tab — shorter label for narrow tabs. */
export const BUDGET_SPEND_MOBILE_NAV_LABEL = "Spend";

export const BUDGET_PANEL_CLASS = "budget-panel";

/** Under shared Actuals flow toolbar — no second section hairline. */
export const BUDGET_PANEL_FLUSH_CLASS = "budget-panel budget-panel--flush";

export const BUDGET_KPI_CARD_CLASS = "bridge-kpi";

/**
 * Actuals Top income KPI — keep the mix builder and copy, hide the tile
 * until we want the extra card.
 */
export const ACTUALS_TOP_INCOME_KPI_ENABLED = false;

/**
 * Forecast hero KPIs — 2-up on phones so labels survive; 3-up from md.
 * Do not add `sm:grid-cols-3`: that 3-up starts at 640px while the tab bar
 * is still up, and the bridge `h-4` label band clips Einnahmen/Ausgaben.
 */
export const BUDGET_FORECAST_KPI_SCROLL_CLASS =
  "captain-kpi-scroll budget-forecast-kpis";

/** Zero Ist amount — readable muted, not extra-faded. */
export const BUDGET_KPI_ZERO_VALUE_CLASS = "text-muted-foreground";

/** For "Übrig für dich" (net remaining), positive value = good (gold), not red. */
export function budgetActualsNetValueClass(value: number): string {
  if (value === 0) return BUDGET_KPI_ZERO_VALUE_CLASS;
  return value > 0
    ? "text-[var(--captain-gold)]"
    : "text-[var(--captain-crimson)]";
}

export const BUDGET_TABLE_SHELL_CLASS =
  "captain-desktop-only fleet-table-shell fleet-table-shell--calm overflow-x-auto rounded-none";

export const BUDGET_ROW_BASE_CLASS = "fleet-row fleet-row--calm border-0";

/**
 * Year-forecast money columns — flush cell padding so amounts sit on one
 * right edge; inner controls carry the shared horizontal inset.
 */
export const BUDGET_FORECAST_MONEY_CELL_CLASS =
  "p-0 text-right align-middle tabular-nums";

/** Shared inset for forecast amount controls / plain money cells. */
export const BUDGET_FORECAST_MONEY_PAD_CLASS = "px-1.5 py-1";

/**
 * Trailing sum column (Jahr / 3 Mo.) — derived rail, not a second “now”.
 * Quiet muted wash (not gold); month cells stay the working numbers.
 */
export const BUDGET_FORECAST_TRAILING_CELL_CLASS =
  "border-l border-border/20 bg-[color-mix(in_srgb,var(--muted)_4%,var(--background))] p-0 pl-0.5 text-right align-middle tabular-nums";

/** Sum column header — muted label on the same wash as the rail. */
export const BUDGET_FORECAST_TRAILING_HEADER_CLASS =
  "captain-type-label border-l border-border/20 bg-[color-mix(in_srgb,var(--muted)_4%,var(--background))] px-1.5 py-1 pl-2 text-right font-medium text-muted-foreground";

/** Derived line totals — muted vs working month amounts (foreground / gold). */
export const BUDGET_FORECAST_TRAILING_AMOUNT_CLASS =
  "block w-full text-right font-mono text-sm font-normal tabular-nums tracking-tight text-muted-foreground";

/**
 * Section subtotal (Zwischensumme / Σ) — mid hierarchy between plan lines
 * and Nettoüberschuss. One quiet treatment for every section (income + expense):
 * hairline + shared whisper band, no gold wash, no edit-hover inset.
 */
export const BUDGET_FORECAST_SUBTOTAL_ROW_CLASS =
  "hover:bg-transparent border-t border-border/25";

/**
 * Same solid-ish mix on sticky / month / trailing so the band is even
 * (semi-transparent stacks looked blotchy next to the “now” column).
 */
export const BUDGET_FORECAST_SUBTOTAL_BAND_CLASS =
  "bg-[color-mix(in_srgb,var(--muted)_4.5%,var(--background))]";

export const BUDGET_FORECAST_SUBTOTAL_STICKY_CLASS =
  "captain-type-label sticky left-0 z-[1] py-1 font-medium text-muted-foreground bg-[color-mix(in_srgb,var(--muted)_4.5%,var(--background))]";

export const BUDGET_FORECAST_SUBTOTAL_TRAILING_CLASS =
  "border-l border-border/20 bg-[color-mix(in_srgb,var(--muted)_5%,var(--background))] p-0 pl-0.5 text-right align-middle tabular-nums";

export const BUDGET_MOBILE_LIST_CLASS =
  "captain-mobile-only fleet-stagger divide-y divide-border/30";

/**
 * Actuals category index (mobile) — grouped inset vs flush Buchungen.
 * Chapter title stays outside the group.
 */
export const BUDGET_CATEGORY_INDEX_LIST_CLASS =
  "captain-mobile-only fleet-stagger budget-category-index divide-y divide-border/30";

/**
 * Phone year-forecast subsection — same inset material as Actuals index.
 * Chapter title stays outside; no extra `captain-mobile-only` (parent owns it).
 */
export const BUDGET_FORECAST_MOBILE_GROUP_CLASS =
  "budget-category-index divide-y divide-border/30";

/**
 * Phone forecast line inside that group. Same inset as Actuals index rows.
 * Symmetric so the rate line clears the hairline the way the title clears the top.
 */
export const BUDGET_FORECAST_MOBILE_LINE_CLASS = "px-3.5 py-3.5";

/** Actuals category totals on the phone — two-line row, not table density. */
export const BUDGET_CATEGORY_MOBILE_ROW_CLASS =
  "captain-touch captain-focus-ring w-full min-h-11 px-3.5 py-3.5 text-left";

/**
 * Actuals card / chapter headline — same display size as Buchungen.
 * Color is layered at the call site (gold chapters · foreground inbox).
 */
export const BUDGET_ACTUALS_CARD_HEADLINE_CLASS =
  "font-[family-name:var(--font-captain-display)] text-base font-medium tracking-tight sm:text-[1.0625rem]";

export const BUDGET_CATEGORY_CARD_CLASS = "budget-category-card";

/**
 * Unified Actuals filter chrome (cards, mobile list cards, table rows).
 * Styles live in globals.css — one source of truth for selected / muted.
 */
export const BUDGET_CATEGORY_FILTER_SELECTED_CLASS =
  "budget-category-filter--selected";

/** Table body rows — inset selection (avoids card border/gradient on <tr>). */
export const BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS =
  "budget-category-filter--selected-row";

export const BUDGET_CATEGORY_FILTER_MUTED_CLASS =
  "budget-category-filter--muted";

/** @deprecated Prefer BUDGET_CATEGORY_FILTER_SELECTED_CLASS */
export const BUDGET_CATEGORY_CARD_SELECTED_CLASS =
  BUDGET_CATEGORY_FILTER_SELECTED_CLASS;

/** @deprecated Prefer BUDGET_CATEGORY_FILTER_MUTED_CLASS */
export const BUDGET_CATEGORY_CARD_MUTED_CLASS =
  BUDGET_CATEGORY_FILTER_MUTED_CLASS;

/** @deprecated Prefer BUDGET_CATEGORY_FILTER_SELECTED_CLASS */
export const BUDGET_CATEGORY_FILTER_SELECTED_MOBILE_CLASS =
  BUDGET_CATEGORY_FILTER_SELECTED_CLASS;

/** @deprecated Prefer BUDGET_CATEGORY_FILTER_MUTED_CLASS */
export const BUDGET_CATEGORY_FILTER_MUTED_MOBILE_CLASS =
  BUDGET_CATEGORY_FILTER_MUTED_CLASS;

export const BUDGET_TOOLBAR_CLASS = "budget-page-toolbar";

/** Quiet text action on a chip row (Löschen / Clear). */
export const BUDGET_FILTER_TEXT_ACTION_CLASS =
  "captain-touch captain-type-meta inline-flex h-11 shrink-0 items-center px-1 leading-none text-muted-foreground hover:text-foreground md:h-8";

/** Esc hint — same box as the label, not a free-floating caption. */
export const BUDGET_FILTER_HINT_CLASS =
  "hidden h-11 shrink-0 items-center captain-type-meta leading-none text-muted-foreground/60 sm:flex md:h-8";

/** Trend / cards wells — 44 px mobile, 40 px desktop; idle ink matches chips. */
export const BUDGET_VIEW_ACTION_CLASS =
  "captain-focus-ring captain-touch inline-flex size-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border/40 bg-muted/45 text-foreground/70 transition-colors hover:border-border/55 hover:bg-muted/60 hover:text-foreground md:size-10 md:min-h-10 md:min-w-10";

export const BUDGET_VIEW_ACTION_ACTIVE_CLASS =
  "border-border/55 bg-muted/60 text-foreground";

/** Orthogonal “only off-plan” toggle — quiet outline chip until on, then a gold well. */
export const BUDGET_OFF_PLAN_TOGGLE_CLASS =
  "captain-focus-ring captain-touch captain-type-meta inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border/55 bg-muted/20 px-3.5 leading-none text-foreground/80 transition-colors hover:border-border hover:bg-muted/40 hover:text-foreground md:h-9 md:px-3.5";

export const BUDGET_OFF_PLAN_TOGGLE_ACTIVE_CLASS =
  "bg-[var(--captain-gold)]/14 font-medium text-foreground ring-1 ring-inset ring-[var(--captain-gold)]/40";

/** Horizontal chip rows — inset padding keeps rings inside overflow parents. */
export const BUDGET_FILTER_CHIPS_ROW_CLASS =
  "captain-scroll-hint flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto px-0.5 pb-1 md:flex-wrap md:overflow-visible";

/**
 * Period / flow chip chrome.
 * Do not add `text-xs` — `.captain-filter-chip` owns the mobile type floor
 * (13 px phones / 12 px md+). A size utility would override it.
 */
export const BUDGET_FILTER_CHIP_CLASS =
  "captain-filter-chip shrink-0 rounded-md px-3 py-2 font-medium transition-colors md:px-2.5 md:py-1";

/** Active chip — gold wash; foreground type so the selection stays readable. */
export const BUDGET_FILTER_CHIP_ACTIVE_CLASS = CAPTAIN_FILTER_CHIP_ACTIVE_CLASS;

export const BUDGET_FILTER_CHIP_IDLE_CLASS = CAPTAIN_FILTER_CHIP_IDLE_CLASS;

/**
 * Quiet break between exclusive flow chips (Alle / Einnahmen / Ausgaben)
 * and the orthogonal Abweichung toggle — text-height, not full chip height.
 */
export const BUDGET_FILTER_CHIP_GROUP_DIVIDER_CLASS =
  "mx-1 inline-block h-3.5 w-px shrink-0 self-center bg-border/40";

/**
 * Calm gold column band — forecast “now” month and Actuals Ist column.
 * Whisper-level fill + hairline borders; not a CTA.
 */
export const BUDGET_FOCUS_COLUMN_CLASS =
  "bg-[var(--captain-gold)]/[0.04] border-l border-[var(--captain-gold)]/12 border-r border-[var(--captain-gold)]/12";

export const BUDGET_FOCUS_COLUMN_HEADER_CLASS =
  "bg-[color-mix(in_srgb,var(--captain-gold)_7%,var(--background))] border-l border-r border-[var(--captain-gold)]/15";

/**
 * Actuals inbox desktop row text — one 20px line box so date, payee,
 * and amount share a baseline. Category uses the 32px wash tile beside
 * the label; do not force that mark into this 20px box.
 */
export const BUDGET_INBOX_ROW_LINE_CLASS = "h-5 text-sm leading-5";

/**
 * Account / Konto — quieter meta type, same 20px box so it stays centered
 * on the row line (do not mix with `text-sm` or the size utility wins).
 */
export const BUDGET_INBOX_ROW_ACCOUNT_CLASS =
  "flex h-5 min-w-0 w-full items-center captain-type-meta";

/** Category wash tile + label — 32px mark, text on the 20px row line. */
export const BUDGET_INBOX_ROW_CATEGORY_CLASS =
  "flex min-h-8 min-w-0 w-full items-center gap-2";

/**
 * Decision money on Ist-style rows — 16 px phone / 14 px desktop.
 * Pair with FormattedAmount; color gold/crimson at the call site.
 */
export const BUDGET_DECISION_AMOUNT_CLASS =
  "shrink-0 font-mono text-base font-semibold tabular-nums tracking-tight sm:text-sm";

/** Second-line indent under the 32px leading tile + gap-3 on mobile Ist. */
export const BUDGET_INBOX_MOBILE_SECONDARY_INDENT_CLASS = "pl-11";

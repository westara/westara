import { cn } from "@/lib/utils";

/** Shared calm table / list chrome (Reports, Household Budget, Bridge / Radar rhythm). */

export const REPORTS_TABLE_SHELL_CLASS =
  "captain-desktop-only fleet-table-shell fleet-table-shell--calm overflow-x-auto rounded-none";

export const REPORTS_SUMMARY_TABLE_SHELL_CLASS =
  "fleet-table-shell fleet-table-shell--calm overflow-x-auto rounded-none";

export const REPORTS_ROW_BASE_CLASS =
  "fleet-row fleet-row--calm border-0 hover:bg-transparent";

export const REPORTS_EMPTY_CALM_CLASS =
  "reports-empty-calm captain-empty-calm text-center text-sm text-muted-foreground";

/** Same activation empty panel as Logbook / Positionen / Haushalt. */
export { CAPTAIN_EMPTY_PANEL_CLASS as REPORTS_EMPTY_PANEL_CLASS } from "@/lib/captain/core/ui-classes-shared";

export const REPORTS_MOBILE_LIST_CLASS =
  "captain-mobile-only fleet-stagger divide-y divide-border/30";

/** Phone report row shell. Padding lives on the inner link or button. */
export const REPORTS_MOBILE_ITEM_CLASS =
  "fleet-mobile-card--calm w-full p-0 shadow-none";

/** Two-line phone row. The control owns the 44px hit, not a footer link. */
export const REPORTS_MOBILE_ROW_CLASS =
  "captain-focus-ring block w-full min-h-11 px-3 py-2 text-left";

export const REPORTS_KPI_CARD_CLASS = "bridge-kpi";

/**
 * Year-end AUM summary strip — calmer than fleet density.
 * 2×2 until xl, then 4-up so EUR values breathe (see globals.css).
 */
export const REPORTS_AUM_KPI_STRIP_CLASS =
  "captain-kpi-scroll reports-aum-kpi-scroll gap-3 sm:gap-4";

/** AUM KPI cards — padding handled by `.reports-aum-kpi-scroll .fleet-kpi`. */
export const REPORTS_AUM_KPI_CARD_CLASS = REPORTS_KPI_CARD_CLASS;

export const REPORTS_PANEL_CLASS = "reports-panel";

export const REPORTS_CHART_PANEL_CLASS = "reports-chart-panel";

/** Chart card — fleet gradient only (no bg-card overlay; dark-mode safe). */
export const REPORTS_CHART_SHELL_CLASS =
  "fleet-command-panel rounded-xl border border-border/70 p-4";

export const REPORTS_TABLE_HEAD_CLASS =
  "h-9 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground";

export const REPORTS_TABLE_HEAD_RIGHT_CLASS = cn(
  REPORTS_TABLE_HEAD_CLASS,
  "text-right",
);

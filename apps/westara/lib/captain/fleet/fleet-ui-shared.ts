/** Shared calm Fleet table / list chrome (console.x.ai rhythm). */

import { CAPTAIN_TOOLBAR_SEARCH_INPUT_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

export const FLEET_TABLE_SHELL_CLASS =
  "fleet-table-shell fleet-table-shell--calm hidden overflow-x-auto md:block";

/** Calm row height — slightly taller than 40px toolbar rhythm for scan comfort. */
export const FLEET_ROW_BASE_CLASS =
  "fleet-row fleet-row--calm h-11 min-h-11 cursor-pointer border-0 hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/40";

export const FLEET_ROW_HIGHLIGHTED_CLASS = "fleet-row--highlighted";

export const FLEET_EMPTY_CALM_CLASS =
  "fleet-empty-calm captain-empty-calm text-center text-sm text-muted-foreground";

export const FLEET_MOBILE_ITEM_CLASS =
  "fleet-mobile-card--calm captain-touch w-full px-1 py-4 text-left transition-colors hover:bg-[var(--foreground-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/30";

export const FLEET_SEARCH_INPUT_CLASS = cn(
  CAPTAIN_TOOLBAR_SEARCH_INPUT_CLASS,
  "pl-10",
);

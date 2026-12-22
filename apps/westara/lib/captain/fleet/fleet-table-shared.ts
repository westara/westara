/** Per-share metrics — comparable across position sizes (not qty × price). */
export const FLEET_PER_SHARE_COLUMN_IDS = [
  "avgCost",
  "lastPrice",
  "dayChangePct",
  "sharePnl",
] as const;

export type FleetPerShareColumnId = (typeof FLEET_PER_SHARE_COLUMN_IDS)[number];

const FLEET_PER_SHARE_COLUMN_SET = new Set<string>(FLEET_PER_SHARE_COLUMN_IDS);

export function isFleetPerShareColumn(columnId: string): boolean {
  return FLEET_PER_SHARE_COLUMN_SET.has(columnId);
}

/**
 * Row click opens position detail. Nested controls (nickname, listing)
 * must not also fire the row handler when stopPropagation is lost.
 */
export function isFleetRowInteriorControlClick(
  target: EventTarget | null,
): boolean {
  if (!target || typeof (target as Element).closest !== "function") {
    return false;
  }
  return Boolean(
    (target as Element).closest("button, a, input, textarea, select, label"),
  );
}

/** Sticky band styling for visible per-share columns in the current preset. */
export function fleetPerShareColumnClass(
  columnId: string,
  visibleColumnIds: readonly string[],
): string | undefined {
  if (!isFleetPerShareColumn(columnId)) return undefined;

  const perShareVisible = visibleColumnIds.filter(isFleetPerShareColumn);
  const isStart = columnId === perShareVisible[0];
  const isEnd = columnId === perShareVisible[perShareVisible.length - 1];

  return [
    "fleet-col-per-share",
    isStart ? "fleet-col-per-share-start" : "",
    isEnd ? "fleet-col-per-share-end" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export const FLEET_TABLE_COLUMN_ORDER = [
  "symbol",
  "priceListing",
  "name",
  "momentum",
  "sparkline",
  "lastPurchaseDate",
  "quantity",
  "avgCost",
  "lastPrice",
  "dayChangePct",
  "sharePnl",
  "costBasis",
  "marketValue",
  "unrealizedPnl",
  "unrealizedPct",
  "weightPct",
  "roic",
  "ev",
  "ebitda",
  "notes",
  "accountName",
] as const;

export type FleetTableColumnId = (typeof FLEET_TABLE_COLUMN_ORDER)[number];

/** Canonical column keys — labels resolved via `useFleetCopy().columnLabel`. */
export const FLEET_TABLE_COLUMN_KEYS = FLEET_TABLE_COLUMN_ORDER;

export type FleetColumnPreset = "focus" | "standard" | "full";

export const FLEET_COLUMN_PRESET_KEYS = [
  "focus",
  "standard",
  "full",
] as const satisfies readonly FleetColumnPreset[];

/**
 * Column membership per preset. Standard/full display order follows
 * FLEET_TABLE_COLUMN_ORDER. Focus is a stacked morning glance with its own
 * order (sparkline last) — name cell · momentum · qty · value · mark · 6M.
 * Standard uses the same name cell, so it omits the separate name and account columns.
 * Default last-used preset is **standard**.
 */
export const FLEET_DEFAULT_COLUMN_PRESET: FleetColumnPreset = "standard";

/** Focus glance — nickname identity, momentum, size, since-purchase, today, trend. */
export const FLEET_FOCUS_COLUMN_ORDER = [
  "symbol",
  "momentum",
  "quantity",
  "marketValue",
  "lastPrice",
  "sparkline",
] as const satisfies readonly FleetTableColumnId[];

/**
 * Focus `table-fixed` widths. Momentum is sized to the pill + `MOMENTUM`
 * header (10px / 0.16em tracking + sort glyph). Marktwert / Letzter Kurs / 6M
 * stay only as wide as the stacked whisper + tape need at the 880px floor, so
 * they pack on a narrow desktop; leftover % goes to the nickname.
 * Percentages add to 100.
 * `table-fixed` ignores `min-w` in some browsers, so the % at the table
 * min-width has to be enough on its own.
 */
export const FLEET_FOCUS_COLUMN_CLASS: Record<
  (typeof FLEET_FOCUS_COLUMN_ORDER)[number],
  string
> = {
  symbol: "w-[28%] min-w-[11.5rem]",
  momentum: "w-[12%] min-w-[6.5rem] whitespace-nowrap text-center",
  quantity: "w-[10%] min-w-[5.25rem] whitespace-nowrap",
  marketValue: "w-[20%] min-w-[10.75rem]",
  lastPrice: "w-[18%] min-w-[9.5rem]",
  sparkline: "w-[12%] min-w-[5.5rem]",
};

export function fleetFocusColumnClass(
  columnId: string | undefined,
): string | undefined {
  if (!columnId) return undefined;
  if (columnId in FLEET_FOCUS_COLUMN_CLASS) {
    return FLEET_FOCUS_COLUMN_CLASS[
      columnId as (typeof FLEET_FOCUS_COLUMN_ORDER)[number]
    ];
  }
  return undefined;
}

export const FLEET_COLUMN_PRESET_COLUMNS: Record<
  FleetColumnPreset,
  ReadonlySet<FleetTableColumnId>
> = {
  focus: new Set(FLEET_FOCUS_COLUMN_ORDER),
  standard: new Set([
    "symbol",
    "momentum",
    "lastPurchaseDate",
    "quantity",
    "lastPrice",
    "dayChangePct",
    "sharePnl",
    "marketValue",
    "unrealizedPnl",
    "unrealizedPct",
    "weightPct",
  ]),
  full: new Set(FLEET_TABLE_COLUMN_ORDER),
};

/** Resolve visible columns. Focus uses a prescribed glance order. */
export function fleetColumnsForPreset(
  preset: FleetColumnPreset,
): FleetTableColumnId[] {
  if (preset === "focus") {
    return [...FLEET_FOCUS_COLUMN_ORDER];
  }
  const allowed = FLEET_COLUMN_PRESET_COLUMNS[preset];
  return FLEET_TABLE_COLUMN_ORDER.filter((id) => allowed.has(id));
}

/** Ordered columns per preset. Focus uses FLEET_FOCUS_COLUMN_ORDER. */
export const FLEET_COLUMN_PRESETS: Record<
  FleetColumnPreset,
  readonly FleetTableColumnId[]
> = {
  focus: fleetColumnsForPreset("focus"),
  standard: fleetColumnsForPreset("standard"),
  full: fleetColumnsForPreset("full"),
};

export const FLEET_COLUMN_PRESET_STORAGE_KEY = "fleet-column-preset";

const FLEET_COLUMN_PRESET_CHANGE_EVENT = "captain-fleet-column-preset-change";

export function parseFleetColumnPreset(
  value: string | null | undefined,
): FleetColumnPreset | null {
  if (value === "standard" || value === "full" || value === "focus") {
    return value;
  }
  return null;
}

function readStoredFleetColumnPreset(
  storage: Storage | undefined,
): FleetColumnPreset | null {
  if (!storage) return null;
  try {
    return parseFleetColumnPreset(
      storage.getItem(FLEET_COLUMN_PRESET_STORAGE_KEY),
    );
  } catch {
    return null;
  }
}

/** Last-used Holdings equities table. localStorage, with sessionStorage fallback. */
export function readFleetColumnPreset(): FleetColumnPreset {
  if (typeof window === "undefined") return FLEET_DEFAULT_COLUMN_PRESET;
  return (
    readStoredFleetColumnPreset(window.localStorage) ??
    readStoredFleetColumnPreset(window.sessionStorage) ??
    FLEET_DEFAULT_COLUMN_PRESET
  );
}

export function subscribeFleetColumnPreset(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(FLEET_COLUMN_PRESET_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(FLEET_COLUMN_PRESET_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeFleetColumnPreset(preset: FleetColumnPreset) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FLEET_COLUMN_PRESET_STORAGE_KEY, preset);
    window.sessionStorage.removeItem(FLEET_COLUMN_PRESET_STORAGE_KEY);
  } catch {
    // ignore quota / private mode
  }
  try {
    window.dispatchEvent(new Event(FLEET_COLUMN_PRESET_CHANGE_EVENT));
  } catch {
    // ignore
  }
}

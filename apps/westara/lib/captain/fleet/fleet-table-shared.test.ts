import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FLEET_COLUMN_PRESET_COLUMNS,
  FLEET_COLUMN_PRESET_STORAGE_KEY,
  FLEET_COLUMN_PRESETS,
  FLEET_DEFAULT_COLUMN_PRESET,
  FLEET_PER_SHARE_COLUMN_IDS,
  FLEET_TABLE_COLUMN_ORDER,
  fleetColumnsForPreset,
  fleetFocusColumnClass,
  fleetPerShareColumnClass,
  isFleetPerShareColumn,
  isFleetRowInteriorControlClick,
  parseFleetColumnPreset,
  readFleetColumnPreset,
  writeFleetColumnPreset,
} from "@/lib/captain/fleet/fleet-table-shared";

function isCanonicalOrder(columnIds: readonly string[]): boolean {
  let lastIndex = -1;
  for (const id of columnIds) {
    const index = FLEET_TABLE_COLUMN_ORDER.indexOf(
      id as (typeof FLEET_TABLE_COLUMN_ORDER)[number],
    );
    expect(index).toBeGreaterThan(lastIndex);
    lastIndex = index;
  }
  return true;
}

describe("isFleetRowInteriorControlClick", () => {
  it("ignores clicks that started on nested buttons or links", () => {
    const button = {
      closest: (sel: string) => (sel.includes("button") ? {} : null),
    };
    const cell = { closest: () => null };
    expect(
      isFleetRowInteriorControlClick(button as unknown as EventTarget),
    ).toBe(true);
    expect(isFleetRowInteriorControlClick(cell as unknown as EventTarget)).toBe(
      false,
    );
    expect(isFleetRowInteriorControlClick(null)).toBe(false);
  });
});

describe("FLEET_DEFAULT_COLUMN_PRESET", () => {
  it("defaults the holdings table to standard", () => {
    expect(FLEET_DEFAULT_COLUMN_PRESET).toBe("standard");
    expect(readFleetColumnPreset()).toBe("standard");
  });
});

function installFleetPresetStorage() {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const localStorageMock = {
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => {
      local.set(key, value);
    },
    removeItem: (key: string) => {
      local.delete(key);
    },
  };
  const sessionStorageMock = {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => {
      session.set(key, value);
    },
    removeItem: (key: string) => {
      session.delete(key);
    },
  };
  vi.stubGlobal("window", {
    localStorage: localStorageMock,
    sessionStorage: sessionStorageMock,
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("localStorage", localStorageMock);
  vi.stubGlobal("sessionStorage", sessionStorageMock);
  return { local, session };
}

describe("fleet column preset last-used storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses known presets only", () => {
    expect(parseFleetColumnPreset("focus")).toBe("focus");
    expect(parseFleetColumnPreset("standard")).toBe("standard");
    expect(parseFleetColumnPreset("full")).toBe("full");
    expect(parseFleetColumnPreset("nope")).toBeNull();
    expect(parseFleetColumnPreset(null)).toBeNull();
  });

  it("writes last-used to localStorage and drops the session key", () => {
    const { local, session } = installFleetPresetStorage();
    session.set(FLEET_COLUMN_PRESET_STORAGE_KEY, "full");
    writeFleetColumnPreset("focus");
    expect(local.get(FLEET_COLUMN_PRESET_STORAGE_KEY)).toBe("focus");
    expect(session.has(FLEET_COLUMN_PRESET_STORAGE_KEY)).toBe(false);
    expect(readFleetColumnPreset()).toBe("focus");
  });

  it("reads sessionStorage when localStorage is empty", () => {
    const { session } = installFleetPresetStorage();
    session.set(FLEET_COLUMN_PRESET_STORAGE_KEY, "full");
    expect(readFleetColumnPreset()).toBe("full");
  });

  it("prefers localStorage over a leftover session value", () => {
    const { local, session } = installFleetPresetStorage();
    local.set(FLEET_COLUMN_PRESET_STORAGE_KEY, "focus");
    session.set(FLEET_COLUMN_PRESET_STORAGE_KEY, "full");
    expect(readFleetColumnPreset()).toBe("focus");
  });
});

describe("fleetColumnsForPreset", () => {
  it("focus preset is a stacked glance with sparkline last", () => {
    expect(fleetColumnsForPreset("focus")).toEqual([
      "symbol",
      "momentum",
      "quantity",
      "marketValue",
      "lastPrice",
      "sparkline",
    ]);
    expect(FLEET_COLUMN_PRESET_COLUMNS.focus.has("name")).toBe(false);
    expect(FLEET_COLUMN_PRESET_COLUMNS.focus.has("unrealizedPnl")).toBe(false);
    expect(FLEET_COLUMN_PRESET_COLUMNS.focus.has("weightPct")).toBe(false);
  });

  it("gives Focus money columns more width than momentum and quantity", () => {
    expect(fleetFocusColumnClass("marketValue")).toContain("w-[20%]");
    expect(fleetFocusColumnClass("lastPrice")).toContain("w-[18%]");
    expect(fleetFocusColumnClass("symbol")).toContain("w-[28%]");
    expect(fleetFocusColumnClass("momentum")).toContain("w-[12%]");
    expect(fleetFocusColumnClass("quantity")).toContain("w-[10%]");
    expect(fleetFocusColumnClass("sparkline")).toContain("w-[12%]");
    expect(fleetFocusColumnClass("momentum")).toContain("min-w-[6.5rem]");
    expect(fleetFocusColumnClass("momentum")).toContain("text-center");
    expect(fleetFocusColumnClass("marketValue")).not.toContain(
      "whitespace-nowrap",
    );
    expect(fleetFocusColumnClass("momentum")).toContain("whitespace-nowrap");
  });

  it("standard preset adds trading columns without reshuffling order", () => {
    expect(FLEET_COLUMN_PRESET_COLUMNS.standard.has("lastPurchaseDate")).toBe(
      true,
    );
    expect(FLEET_COLUMN_PRESET_COLUMNS.standard.has("sharePnl")).toBe(true);
    expect(FLEET_COLUMN_PRESET_COLUMNS.standard.has("dayChangePct")).toBe(true);
    expect(FLEET_COLUMN_PRESET_COLUMNS.standard.has("sparkline")).toBe(false);
    expect(FLEET_COLUMN_PRESET_COLUMNS.focus.has("sparkline")).toBe(true);
    expect(fleetColumnsForPreset("standard")).toEqual([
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
    ]);
    expect(isCanonicalOrder(FLEET_COLUMN_PRESETS.standard)).toBe(true);
  });

  it("full preset includes every defined column in canonical order", () => {
    expect(fleetColumnsForPreset("full")).toEqual([
      ...FLEET_TABLE_COLUMN_ORDER,
    ]);
    expect(FLEET_COLUMN_PRESET_COLUMNS.full.has("priceListing")).toBe(true);
    expect(FLEET_COLUMN_PRESET_COLUMNS.standard.has("priceListing")).toBe(
      false,
    );
    expect(FLEET_COLUMN_PRESET_COLUMNS.focus.has("priceListing")).toBe(false);
    expect(isCanonicalOrder(FLEET_COLUMN_PRESETS.full)).toBe(true);
  });
});

describe("FLEET_PER_SHARE_COLUMN_IDS", () => {
  it("marks only share-level price columns", () => {
    expect(FLEET_PER_SHARE_COLUMN_IDS).toEqual([
      "avgCost",
      "lastPrice",
      "dayChangePct",
      "sharePnl",
    ]);
    expect(isFleetPerShareColumn("marketValue")).toBe(false);
    expect(isFleetPerShareColumn("sharePnl")).toBe(true);
  });

  it("applies band edge classes to first and last visible per-share columns", () => {
    const standardColumns = fleetColumnsForPreset("standard");
    expect(fleetPerShareColumnClass("lastPrice", standardColumns)).toContain(
      "fleet-col-per-share-start",
    );
    expect(fleetPerShareColumnClass("sharePnl", standardColumns)).toContain(
      "fleet-col-per-share-end",
    );
    expect(
      fleetPerShareColumnClass("avgCost", FLEET_TABLE_COLUMN_ORDER),
    ).toContain("fleet-col-per-share-start");
    expect(
      fleetPerShareColumnClass("sharePnl", FLEET_TABLE_COLUMN_ORDER),
    ).toContain("fleet-col-per-share-end");
  });
});

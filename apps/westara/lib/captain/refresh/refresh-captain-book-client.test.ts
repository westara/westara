import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  resetBankAisActualsSyncForTests,
  startBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import { runBankAisHolenSync } from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import { runEtoroConnectHolenSync } from "@/lib/captain/etoro-connect/etoro-connect-holen-shared";
import { runIbkrConnectHolenSync } from "@/lib/captain/ibkr-connect/ibkr-connect-holen-shared";
import {
  executeRefreshCaptainBookHolen,
  type RefreshBookHolenResult,
  refreshBookHolenAnnouncesAccountsUpdated,
  resetRefreshBookHolenInflightForTests,
} from "@/lib/captain/refresh/refresh-captain-book-client";
import { resetRefreshBookDueStoreForTests } from "@/lib/captain/refresh/refresh-captain-book-due-store-shared";
import { refreshBookAisFixture } from "@/lib/captain/refresh/refresh-captain-book-shared";
import { runWealthapiConnectHolenSync } from "@/lib/captain/wealthapi-connect/wealthapi-connect-holen-shared";

vi.mock("@/lib/api/captain-fetch-shared", () => ({
  captainFetchJson: vi.fn(),
}));

vi.mock("@/lib/captain/bank-ais/bank-ais-holen-client-shared", () => ({
  runBankAisHolenSync: vi.fn(),
}));

vi.mock("@/lib/captain/etoro-connect/etoro-connect-holen-shared", () => ({
  runEtoroConnectHolenSync: vi.fn(),
}));

vi.mock(
  "@/lib/captain/wealthapi-connect/wealthapi-connect-holen-shared",
  () => ({
    runWealthapiConnectHolenSync: vi.fn(),
  }),
);

vi.mock("@/lib/captain/ibkr-connect/ibkr-connect-holen-shared", () => ({
  runIbkrConnectHolenSync: vi.fn(),
}));

const fetchJson = vi.mocked(captainFetchJson);
const holenAis = vi.mocked(runBankAisHolenSync);
const holenEtoro = vi.mocked(runEtoroConnectHolenSync);
const holenWealth = vi.mocked(runWealthapiConnectHolenSync);
const holenIbkr = vi.mocked(runIbkrConnectHolenSync);

const NOW = new Date("2026-09-01T12:00:00.000Z");

function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function aisStatus(lastSyncedAt: string | null, id = "giro") {
  return {
    configured: true,
    entitled: true,
    connections: [
      refreshBookAisFixture({
        id,
        lastSyncedAt,
      }),
    ],
    syncProviders: ["finapi"],
  };
}

beforeEach(() => {
  fetchJson.mockReset();
  holenAis.mockReset();
  holenEtoro.mockReset();
  holenWealth.mockReset();
  holenIbkr.mockReset();
  holenAis.mockResolvedValue({
    created: 0,
    createdActuals: 0,
    createdLogbook: 0,
    skipped: 0,
    createdIds: [],
    okCount: 1,
    failedCount: 0,
    lastError: null,
    alreadyOnAccountName: null,
    firstAccountName: null,
    createdHostAccountName: null,
    depotTape: null,
    depotTapeHosts: [],
    snapshotFilled: 0,
    starterRulesCreated: 0,
  });
  holenEtoro.mockResolvedValue({
    imported: 0,
    anyPartial: false,
    cashAccounts: 0,
    importedSample: null,
    cashSkipReason: null,
  });
  holenWealth.mockResolvedValue({
    imported: 0,
    anyPartial: false,
    cashAccounts: 0,
    importedSample: null,
  });
  holenIbkr.mockResolvedValue({
    imported: 0,
    anyPartial: false,
    cashAccounts: 0,
    importedSample: null,
  });
});

afterEach(() => {
  resetBankAisActualsSyncForTests();
  resetRefreshBookHolenInflightForTests();
  resetRefreshBookDueStoreForTests();
});

function holen(
  partial: Partial<RefreshBookHolenResult>,
): RefreshBookHolenResult {
  return {
    ais: null,
    aisError: null,
    etoro: null,
    etoroError: null,
    wealthapi: null,
    wealthapiError: null,
    ibkr: null,
    ibkrError: null,
    skippedBusy: false,
    ...partial,
  };
}

describe("refreshBookHolenAnnouncesAccountsUpdated", () => {
  it("stays quiet when a rail is partial or AIS failed some accounts", () => {
    expect(
      refreshBookHolenAnnouncesAccountsUpdated(
        holen({
          etoro: {
            imported: 2,
            anyPartial: false,
            cashAccounts: 0,
            importedSample: null,
            cashSkipReason: null,
          },
        }),
      ),
    ).toBe(true);
    expect(
      refreshBookHolenAnnouncesAccountsUpdated(
        holen({
          etoro: {
            imported: 2,
            anyPartial: true,
            cashAccounts: 0,
            importedSample: null,
            cashSkipReason: null,
          },
        }),
      ),
    ).toBe(false);
    expect(
      refreshBookHolenAnnouncesAccountsUpdated(
        holen({
          ais: {
            created: 0,
            createdActuals: 0,
            createdLogbook: 0,
            skipped: 0,
            createdIds: [],
            okCount: 1,
            failedCount: 1,
            lastError: null,
            alreadyOnAccountName: null,
            firstAccountName: null,
            createdHostAccountName: null,
            depotTape: null,
            depotTapeHosts: [],
            snapshotFilled: 0,
            starterRulesCreated: 0,
          },
        }),
      ),
    ).toBe(false);
  });
});

describe("executeRefreshCaptainBookHolen", () => {
  it("attaches ?person= to status GETs and Holens only due AIS", async () => {
    fetchJson.mockImplementation(async (path: string) => {
      if (path.includes("/api/bank-ais/status")) return aisStatus(hoursAgo(8));
      if (path.includes("/api/etoro-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/wealthapi-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/ibkr-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      throw new Error(`unexpected ${path}`);
    });

    const run = await executeRefreshCaptainBookHolen({
      hasFleetData: false,
      now: NOW,
      person: "me",
    });

    const statusPaths = fetchJson.mock.calls.map((call) => call[0]);
    expect(statusPaths.some((p) => p.includes("person=me"))).toBe(true);
    expect(statusPaths.every((p) => !String(p).includes("person=all"))).toBe(
      true,
    );
    expect(run.plan.due.map((row) => row.id)).toEqual(["giro"]);
    expect(holenAis).toHaveBeenCalledWith({
      connectionIds: ["giro"],
      collectActualsIds: true,
    });
    expect(holenEtoro).not.toHaveBeenCalled();
    expect(holenWealth).not.toHaveBeenCalled();
    expect(holenIbkr).not.toHaveBeenCalled();
  });

  it("fetches a fresh eToro book on an explicit click and leaves a fresh bank", async () => {
    fetchJson.mockImplementation(async (path: string) => {
      if (path.includes("/api/bank-ais/status")) return aisStatus(hoursAgo(1));
      if (path.includes("/api/etoro-connect/status")) {
        return {
          syncEnabled: true,
          connections: [
            {
              id: "et-fresh",
              accountId: "a",
              cashShell: false,
              childKind: null,
              username: "x",
              cidLast4: "1234",
              status: "active",
              lastSyncedAt: hoursAgo(1),
              lastError: null,
              lastImported: 1,
              lastSkipCfd: null,
              lastSkipCopy: null,
              lastSkipLeverage: null,
              lastSkipUnmapped: null,
              openQtyGap: false,
              createdAt: hoursAgo(10),
              updatedAt: hoursAgo(1),
            },
          ],
        };
      }
      if (path.includes("/api/wealthapi-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/ibkr-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      throw new Error(`unexpected ${path}`);
    });

    const run = await executeRefreshCaptainBookHolen({
      hasFleetData: true,
      now: NOW,
      person: "me",
    });

    expect(run.plan.due.map((row) => row.rail)).toEqual(["etoro"]);
    expect(holenAis).not.toHaveBeenCalled();
    expect(holenEtoro).toHaveBeenCalledWith([{ id: "et-fresh" }]);
  });

  it("skips Holen when lastSyncedAt is within 6h (live GET, not cache)", async () => {
    fetchJson.mockImplementation(async (path: string) => {
      if (path.includes("/api/bank-ais/status")) return aisStatus(hoursAgo(1));
      if (path.includes("/api/etoro-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/wealthapi-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/ibkr-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      throw new Error(`unexpected ${path}`);
    });

    const run = await executeRefreshCaptainBookHolen({
      hasFleetData: true,
      now: NOW,
      person: "me",
    });

    expect(run.plan.runPrices).toBe(true);
    expect(run.plan.due).toEqual([]);
    expect(run.holen).toBeNull();
    expect(holenAis).not.toHaveBeenCalled();
  });

  it("keeps the run successful when AIS Holen fails", async () => {
    fetchJson.mockImplementation(async (path: string) => {
      if (path.includes("/api/bank-ais/status")) return aisStatus(null);
      if (path.includes("/api/etoro-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/wealthapi-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/ibkr-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      throw new Error(`unexpected ${path}`);
    });
    holenAis.mockRejectedValue(new Error("SCA"));

    const run = await executeRefreshCaptainBookHolen({
      hasFleetData: true,
      now: NOW,
      person: "me",
    });

    expect(run.plan.runPrices).toBe(true);
    expect(run.holen?.ais).toBeNull();
    expect(run.holen?.aisError).toEqual(new Error("SCA"));
  });

  it("does not Holen twice when AIS sync is already busy", async () => {
    fetchJson.mockImplementation(async (path: string) => {
      if (path.includes("/api/bank-ais/status")) return aisStatus(null);
      if (path.includes("/api/etoro-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/wealthapi-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      if (path.includes("/api/ibkr-connect/status")) {
        return { connections: [], syncEnabled: true };
      }
      throw new Error(`unexpected ${path}`);
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    expect(
      startBankAisActualsSync(async () => {
        await gate;
      }),
    ).toBe(true);

    const run = await executeRefreshCaptainBookHolen({
      hasFleetData: true,
      now: NOW,
      person: "me",
    });

    expect(run.plan.due.map((row) => row.id)).toEqual(["giro"]);
    expect(run.holen?.skippedBusy).toBe(true);
    expect(holenAis).not.toHaveBeenCalled();
    release();
  });
});

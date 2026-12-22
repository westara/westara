import { beforeEach, describe, expect, it, vi } from "vitest";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  bankAisHolenDepotTapeToastTitle,
  bankAisHolenToastInput,
  foldBankAisHolenSyncPayloads,
  runBankAisHolenSync,
  showBankAisHolenResultToast,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

vi.mock("@/lib/api/captain-fetch-shared", () => ({
  captainFetchJson: vi.fn(),
}));

vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: {
    success: vi.fn(),
    message: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    custom: vi.fn(),
    dismiss: vi.fn(),
  },
}));

describe("foldBankAisHolenSyncPayloads", () => {
  it("keeps Grok as the categorize source when any remote used it", () => {
    const run = foldBankAisHolenSyncPayloads(
      [
        {
          connectionId: "a",
          created: 2,
          destination: "actuals",
          categorizeSource: "local",
          accountName: "Giro",
        },
        {
          connectionId: "b",
          created: 4,
          destination: "actuals",
          categorizeSource: "grok",
          accountName: "Giro 2",
        },
        { connectionId: "c", failed: true, error: "timeout" },
      ],
      true,
    );
    expect(run.createdActuals).toBe(6);
    expect(run.okCount).toBe(2);
    expect(run.failedCount).toBe(1);
    expect(run.categorizeSource).toBe("grok");
  });
});

describe("runBankAisHolenSync", () => {
  beforeEach(() => {
    vi.mocked(captainFetchJson).mockReset();
  });

  it("posts every remote in one Holen so Grok can overlap in one isolate", async () => {
    vi.mocked(captainFetchJson).mockResolvedValue({
      results: [
        {
          connectionId: "11111111-1111-4111-8111-111111111111",
          created: 10,
          destination: "actuals",
          categorizeSource: "grok",
          accountName: "Giro",
        },
        {
          connectionId: "22222222-2222-4222-8222-222222222222",
          created: 0,
          destination: "actuals",
          accountName: "Termineinlage",
        },
      ],
    });
    const run = await runBankAisHolenSync({
      connectionIds: [
        "11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222",
      ],
      collectActualsIds: false,
    });
    expect(captainFetchJson).toHaveBeenCalledTimes(1);
    const [, init] = vi.mocked(captainFetchJson).mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      connectionIds: [
        "11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222",
      ],
    });
    expect(run.createdActuals).toBe(10);
    expect(run.categorizeSource).toBe("grok");
    expect(run.okCount).toBe(2);
  });

  it("chunks household Holen above the sync POST cap", async () => {
    const ids = Array.from(
      { length: 21 },
      (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
    );
    vi.mocked(captainFetchJson)
      .mockResolvedValueOnce({
        results: ids.slice(0, 20).map((connectionId) => ({
          connectionId,
          created: 1,
          destination: "actuals",
        })),
      })
      .mockResolvedValueOnce({
        created: 1,
        destination: "actuals",
      });
    const run = await runBankAisHolenSync({
      connectionIds: ids,
      collectActualsIds: false,
    });
    expect(captainFetchJson).toHaveBeenCalledTimes(2);
    expect(
      JSON.parse(String(vi.mocked(captainFetchJson).mock.calls[0]?.[1]?.body))
        .connectionIds,
    ).toHaveLength(20);
    expect(
      JSON.parse(String(vi.mocked(captainFetchJson).mock.calls[1]?.[1]?.body))
        .connectionId,
    ).toBe(ids[20]);
    expect(run.okCount).toBe(21);
    expect(run.createdActuals).toBe(21);
  });
});

describe("bankAisHolenToastInput", () => {
  it("does not count snapshot Kaufs as Logbook bookings", () => {
    expect(
      bankAisHolenToastInput({
        created: 5,
        createdActuals: 3,
        createdLogbook: 2,
        skipped: 0,
        createdIds: [],
        okCount: 2,
        failedCount: 0,
        lastError: null,
        alreadyOnAccountName: null,
        firstAccountName: "Giro",
        createdHostAccountName: null,
        depotTape: "positions_filled",
        depotTapeHosts: ["VR Port MB"],
        snapshotFilled: 2,
        starterRulesCreated: 0,
        bankSignIn: false,
      }),
    ).toMatchObject({
      createdActuals: 3,
      createdLogbook: 0,
    });
  });
});

describe("bankAisHolenDepotTapeToastTitle", () => {
  const copy = {
    toastSyncDepotHostFallback: "Connected depot",
    toastSyncDepotPositions: (hosts: string, many: boolean) =>
      many
        ? `${hosts}: holdings — no trades from these banks`
        : `${hosts}: holdings — no trades from this bank`,
    toastSyncDepotTapeEmpty: (hosts: string, many: boolean) =>
      many
        ? `${hosts}: no trades from these banks`
        : `${hosts}: no trades from this bank`,
  };

  it("names the depot whose tape was positions-only", () => {
    expect(
      bankAisHolenDepotTapeToastTitle(
        {
          depotTape: "positions_filled",
          snapshotFilled: 2,
          depotTapeHosts: ["VR Port MB"],
        },
        copy,
      ),
    ).toBe("VR Port MB: holdings — no trades from this bank");
    expect(
      bankAisHolenDepotTapeToastTitle(
        {
          depotTape: "empty",
          snapshotFilled: 0,
          depotTapeHosts: ["VR Port MB"],
        },
        copy,
      ),
    ).toBe("VR Port MB: no trades from this bank");
    expect(
      bankAisHolenDepotTapeToastTitle(
        {
          depotTape: "positions_only",
          snapshotFilled: 0,
          depotTapeHosts: ["VR Port MB", "Comdirect Depot"],
        },
        copy,
      ),
    ).toBe("VR Port MB, Comdirect Depot: no trades from these banks");
  });
});

describe("showBankAisHolenResultToast", () => {
  const copy = {
    toastSync: () => "Synced",
    toastSyncDepotHostFallback: "Connected depot",
    toastSyncDepotPositions: () => "positions",
    toastSyncDepotTapeEmpty: () => "empty tape",
    toastSyncDepotPositionsHint: () => "hint",
    toastSyncFailed: "Sync failed",
    toastSyncGrok: "Grok",
    toastBankSignIn: "Sign in again",
    renewAccess: "Renew access",
    toastIntegrityBalanced: "balanced",
    toastIntegrityGap: "gap",
    toastStarterRules: {
      addedOne: "Added a starter rule",
      addedMany: "Added {count} starter rules",
      description: "Transfers",
      openRules: "Open Rules",
    },
  };

  beforeEach(() => {
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.message).mockReset();
    vi.mocked(toast.warning).mockReset();
    vi.mocked(toast.custom).mockReset();
  });

  it("surfaces a paused remote even when another Holen succeeded", () => {
    const toastCaptainError = vi.fn();
    showBankAisHolenResultToast(
      {
        created: 2,
        createdActuals: 2,
        createdLogbook: 0,
        skipped: 0,
        createdIds: ["tx-1"],
        okCount: 1,
        failedCount: 1,
        lastError: new Error("ACCOUNT_AGGREGATION_SYNC_PAUSED"),
        alreadyOnAccountName: null,
        firstAccountName: "Giro",
        createdHostAccountName: "Giro",
        depotTape: null,
        depotTapeHosts: [],
        snapshotFilled: 0,
        starterRulesCreated: 0,
        bankSignIn: false,
      },
      copy,
      toastCaptainError,
    );
    expect(toastCaptainError).toHaveBeenCalledWith(
      "Sync failed",
      expect.any(Error),
    );
    expect(toast.success).toHaveBeenCalled();
  });

  it("points a sign-in Holen at Renew instead of a green fetch", () => {
    showBankAisHolenResultToast(
      {
        created: 0,
        createdActuals: 0,
        createdLogbook: 0,
        skipped: 0,
        createdIds: [],
        okCount: 1,
        failedCount: 0,
        lastError: null,
        alreadyOnAccountName: null,
        firstAccountName: "Giro",
        createdHostAccountName: null,
        depotTape: null,
        depotTapeHosts: [],
        snapshotFilled: 0,
        starterRulesCreated: 0,
        bankSignIn: true,
        signInConnectionIds: ["11111111-1111-4111-8111-111111111111"],
      },
      copy,
      vi.fn(),
    );
    expect(toast.custom).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        icon: null,
        classNames: { toast: "captain-result-toast" },
      }),
    );
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

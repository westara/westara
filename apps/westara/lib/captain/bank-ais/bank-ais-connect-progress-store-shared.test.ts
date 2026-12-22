import { afterEach, describe, expect, it, vi } from "vitest";
import {
  noteBankAisHolenProgress,
  resetBankAisActualsSyncForTests,
  seedBankAisHolenLines,
  startBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  bankAisFetchJobLive,
  bankAisProgressCanReopen,
  clearBankAisProgressLeft,
  fetchBankAisConnectCompleteOnce,
  getBankAisConnectProgressBusy,
  getBankAisConnectProgressConnectionId,
  getBankAisProgressLeftConnectionId,
  getBankAisProgressLeftKind,
  noteBankAisProgressLeftFromJobs,
  resetBankAisConnectProgressForTests,
} from "@/lib/captain/bank-ais/bank-ais-connect-progress-store-shared";

afterEach(() => {
  resetBankAisConnectProgressForTests();
  resetBankAisActualsSyncForTests();
});

describe("fetchBankAisConnectCompleteOnce", () => {
  it("runs one load and keeps busy until it settles", async () => {
    let release!: (value: string) => void;
    const gate = new Promise<string>((resolve) => {
      release = resolve;
    });
    const load = vi.fn(() => gate);

    const first = fetchBankAisConnectCompleteOnce("conn-1", load);
    const second = fetchBankAisConnectCompleteOnce("conn-1", load);

    expect(load).toHaveBeenCalledTimes(1);
    expect(getBankAisConnectProgressBusy()).toBe(true);
    expect(getBankAisConnectProgressConnectionId()).toBe("conn-1");
    expect(bankAisFetchJobLive()).toBe(true);
    expect(first).toBe(second);

    release("done");
    await expect(first).resolves.toBe("done");
    expect(getBankAisConnectProgressBusy()).toBe(false);
    expect(getBankAisConnectProgressConnectionId()).toBe("conn-1");
  });
});

describe("bankAisProgressCanReopen", () => {
  it("hides while the sheet is open", () => {
    expect(
      bankAisProgressCanReopen({
        sheetOpen: true,
        connectBusy: true,
        holenBusy: true,
        holenLineCount: 2,
        leftKind: "holen",
      }),
    ).toBe(false);
  });

  it("shows while connect or a per-account fetch is running", () => {
    expect(
      bankAisProgressCanReopen({
        sheetOpen: false,
        connectBusy: true,
        holenBusy: false,
        holenLineCount: 0,
        leftKind: null,
      }),
    ).toBe(true);
    expect(
      bankAisProgressCanReopen({
        sheetOpen: false,
        connectBusy: false,
        holenBusy: true,
        holenLineCount: 3,
        leftKind: null,
      }),
    ).toBe(true);
    expect(
      bankAisProgressCanReopen({
        sheetOpen: false,
        connectBusy: false,
        holenBusy: true,
        holenLineCount: 0,
        leftKind: null,
      }),
    ).toBe(false);
  });

  it("stays available after the captain leaves, until they open the sheet", () => {
    expect(
      bankAisProgressCanReopen({
        sheetOpen: false,
        connectBusy: false,
        holenBusy: false,
        holenLineCount: 0,
        leftKind: "connect",
      }),
    ).toBe(true);
  });
});

describe("noteBankAisProgressLeftFromJobs", () => {
  it("remembers a Holen the captain left", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    startBankAisActualsSync(async () => {
      seedBankAisHolenLines([{ id: "giro", label: "Giro" }]);
      noteBankAisHolenProgress({ connectionId: "giro", phase: "start" });
      await gate;
    });
    await vi.waitFor(() => {
      expect(bankAisFetchJobLive()).toBe(true);
    });
    noteBankAisProgressLeftFromJobs();
    expect(getBankAisProgressLeftKind()).toBe("holen");
    expect(getBankAisProgressLeftConnectionId()).toBe("giro");
    clearBankAisProgressLeft();
    expect(getBankAisProgressLeftKind()).toBe(null);
    expect(getBankAisProgressLeftConnectionId()).toBe(null);
    release();
    await vi.waitFor(() => {
      expect(bankAisFetchJobLive()).toBe(false);
    });
  });

  it("keeps the bank id after Holen lines clear", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    startBankAisActualsSync(async () => {
      seedBankAisHolenLines([{ id: "giro", label: "Giro" }]);
      await gate;
    });
    await vi.waitFor(() => {
      expect(bankAisFetchJobLive()).toBe(true);
    });
    noteBankAisProgressLeftFromJobs();
    release();
    await vi.waitFor(() => {
      expect(bankAisFetchJobLive()).toBe(false);
    });
    expect(getBankAisProgressLeftKind()).toBe("holen");
    expect(getBankAisProgressLeftConnectionId()).toBe("giro");
  });
});

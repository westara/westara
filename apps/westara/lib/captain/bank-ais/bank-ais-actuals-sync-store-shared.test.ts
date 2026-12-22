import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getBankAisActualsSyncBusy,
  getBankAisHolenLines,
  noteBankAisHolenProgress,
  resetBankAisActualsSyncForTests,
  seedBankAisHolenLines,
  startBankAisActualsSync,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";

afterEach(() => {
  resetBankAisActualsSyncForTests();
});

describe("startBankAisActualsSync", () => {
  it("keeps busy true until work settles", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const seen: boolean[] = [];
    const stop = subscribeBankAisActualsSync(() => {
      seen.push(getBankAisActualsSyncBusy());
    });

    let finished = false;
    expect(
      startBankAisActualsSync(async () => {
        await gate;
        finished = true;
      }),
    ).toBe(true);
    expect(getBankAisActualsSyncBusy()).toBe(true);
    expect(startBankAisActualsSync(async () => undefined)).toBe(false);

    release();
    await vi.waitFor(() => {
      expect(finished).toBe(true);
      expect(getBankAisActualsSyncBusy()).toBe(false);
    });
    expect(seen).toEqual([true, false]);
    expect(getBankAisHolenLines()).toEqual([]);
    stop();
  });

  it("keeps account lines until the running Holen settles", async () => {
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
      expect(getBankAisHolenLines()).toEqual([
        { id: "giro", label: "Giro", phase: "syncing" },
      ]);
    });
    release();
    await vi.waitFor(() => {
      expect(getBankAisActualsSyncBusy()).toBe(false);
    });
    expect(getBankAisHolenLines()).toEqual([]);
  });
});

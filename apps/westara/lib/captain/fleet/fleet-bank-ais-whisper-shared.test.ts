import { describe, expect, it } from "vitest";

import { bankAisFleetWhisperSurface } from "@/lib/captain/fleet/fleet-bank-ais-whisper-shared";

describe("bankAisFleetWhisperSurface", () => {
  it("matches the open sleeve — cash bookings, depot trades, mixed All", () => {
    expect(bankAisFleetWhisperSurface("cash")).toBe("actuals");
    expect(bankAisFleetWhisperSurface("equities")).toBe("logbook");
    expect(bankAisFleetWhisperSurface("all")).toBe("accounts");
  });

  it("hides on Bitcoin and XBT — Holen is a bank product", () => {
    expect(bankAisFleetWhisperSurface("btc")).toBeNull();
    expect(bankAisFleetWhisperSurface("xbt")).toBeNull();
  });
});

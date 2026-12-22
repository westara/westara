import { describe, expect, it } from "vitest";

import {
  ETORO_CASH_SNAPSHOT_NOTE_PREFIX,
  etoroCashSnapshotNoteFromPrior,
  formatEtoroCashNoteAmount,
  formatEtoroCashSnapshotNote,
  parseEtoroCashSnapshotNote,
} from "@/lib/captain/etoro-connect/etoro-cash-snapshot-note-shared";

describe("formatEtoroCashNoteAmount", () => {
  it("keeps a fixed dot-decimal with no grouping", () => {
    expect(formatEtoroCashNoteAmount(15000.5)).toBe("15000.50");
    expect(formatEtoroCashNoteAmount(10000)).toBe("10000.00");
    expect(formatEtoroCashNoteAmount(0)).toBe("0.00");
    expect(formatEtoroCashNoteAmount(0.1)).toBe("0.10");
    expect(formatEtoroCashNoteAmount(-12.5)).toBe("-12.50");
  });
});

describe("eToro cash snapshot note", () => {
  it("writes reserved even when zero and omits was on the first snapshot", () => {
    const note = formatEtoroCashSnapshotNote({
      available: 1200.25,
      reserved: 0,
    });
    expect(note).toBe(
      `${ETORO_CASH_SNAPSHOT_NOTE_PREFIX} · available 1200.25 · reserved 0.00`,
    );
    expect(parseEtoroCashSnapshotNote(note)).toEqual({
      available: 1200.25,
      reserved: 0,
      was: null,
      wasReserved: null,
    });
  });

  it("round-trips a booked split and the previous reserved", () => {
    const note = formatEtoroCashSnapshotNote({
      available: 950.5,
      reserved: 250,
      was: 700.5,
      wasReserved: 0,
    });
    expect(note).toBe(
      "Cash balance snapshot · eToro · available 950.50 · reserved 250.00 · was 700.50 · wasReserved 0.00",
    );
    expect(parseEtoroCashSnapshotNote(note)).toEqual({
      available: 950.5,
      reserved: 250,
      was: 700.5,
      wasReserved: 0,
    });
  });

  it("keeps was and omits wasReserved when the previous note has no split", () => {
    const note = etoroCashSnapshotNoteFromPrior({
      booked: 15000.5,
      reserved: 5000.5,
      previousQuantity: 10000,
      previousNotes: "Cash balance snapshot · eToro",
    });
    expect(note).toBe(
      "Cash balance snapshot · eToro · available 15000.50 · reserved 5000.50 · was 10000.00",
    );
    expect(parseEtoroCashSnapshotNote(note)?.wasReserved).toBeNull();
  });

  it("stores the previous reserved when the previous note had a split", () => {
    const previous = formatEtoroCashSnapshotNote({
      available: 10000,
      reserved: 0,
    });
    const note = etoroCashSnapshotNoteFromPrior({
      booked: 15000.5,
      reserved: 5000.5,
      previousQuantity: 10000,
      previousNotes: previous,
    });
    expect(parseEtoroCashSnapshotNote(note)).toEqual({
      available: 15000.5,
      reserved: 5000.5,
      was: 10000,
      wasReserved: 0,
    });
  });

  it("does not invent a previous quantity", () => {
    const note = etoroCashSnapshotNoteFromPrior({
      booked: 10000,
      reserved: 0,
      previousQuantity: null,
      previousNotes: null,
    });
    expect(note).not.toContain("was ");
    expect(parseEtoroCashSnapshotNote(note)?.was).toBeNull();
  });

  it("ignores a legacy snapshot note", () => {
    expect(parseEtoroCashSnapshotNote("Cash balance snapshot · eToro")).toBe(
      null,
    );
    expect(parseEtoroCashSnapshotNote("Bank statement closing")).toBeNull();
    expect(parseEtoroCashSnapshotNote(null)).toBeNull();
  });
});

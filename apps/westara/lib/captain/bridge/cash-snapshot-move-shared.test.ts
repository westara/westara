import { describe, expect, it } from "vitest";

import {
  type CashSnapshotMoveRow,
  cashSnapshotMoveFromRow,
  pickCashSnapshotMove,
} from "@/lib/captain/bridge/cash-snapshot-move-shared";
import { etoroCashSnapshotNoteFromPrior } from "@/lib/captain/etoro-connect/etoro-cash-snapshot-note-shared";

const NOW = new Date("2026-10-05T13:31:50.000Z");

function row(
  patch: Partial<CashSnapshotMoveRow> & { notes: string },
): CashSnapshotMoveRow {
  return {
    accountName: "eToro · USD",
    symbol: "USD",
    quantity: 15000.5,
    fxRate: 0.8883,
    updatedAt: NOW,
    ...patch,
  };
}

describe("cashSnapshotMoveFromRow", () => {
  it("explains a same-day booked jump and a reserve that covers it", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 15000.5,
      reserved: 5000.5,
      previousQuantity: 10000,
      previousNotes: "Cash balance snapshot · eToro",
    });
    const move = cashSnapshotMoveFromRow(row({ notes }), NOW);
    expect(move?.accountName).toBe("eToro · USD");
    expect(move?.deltaEur).toBeCloseTo(5000.5 * 0.8883, 6);
    expect(move?.reservedEur).toBeCloseTo(5000.5 * 0.8883, 6);
  });

  it("stays quiet when only the FX rate moved", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 10000,
      reserved: 0,
      previousQuantity: 10000,
      previousNotes: null,
    });
    expect(
      cashSnapshotMoveFromRow(
        row({ notes, quantity: 10000, fxRate: 0.9 }),
        NOW,
      ),
    ).toBeNull();
  });

  it("stays quiet under the day-driver floor", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 10020,
      reserved: 0,
      previousQuantity: 10000,
      previousNotes: null,
    });
    expect(
      cashSnapshotMoveFromRow(row({ notes, quantity: 10020, fxRate: 1 }), NOW),
    ).toBeNull();
  });

  it("uses the Berlin day, including the hour before UTC midnight", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 11000,
      reserved: 0,
      previousQuantity: 10000,
      previousNotes: null,
    });
    const move = cashSnapshotMoveFromRow(
      row({
        notes,
        quantity: 11000,
        fxRate: 1,
        updatedAt: new Date("2026-10-04T22:30:00.000Z"),
      }),
      NOW,
    );
    expect(move?.deltaEur).toBe(1000);
    expect(move?.reservedEur).toBeNull();
  });

  it("hides a snapshot that is still the previous Berlin day", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 11000,
      reserved: 0,
      previousQuantity: 10000,
      previousNotes: null,
    });
    expect(
      cashSnapshotMoveFromRow(
        row({
          notes,
          quantity: 11000,
          fxRate: 1,
          updatedAt: new Date("2026-10-04T20:00:00.000Z"),
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it("omits the reserve clause when frozen cash is only a small part of the rise", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 11000,
      reserved: 100,
      previousQuantity: 10000,
      previousNotes: etoroCashSnapshotNoteFromPrior({
        booked: 10000,
        reserved: 0,
        previousQuantity: null,
        previousNotes: null,
      }),
    });
    const move = cashSnapshotMoveFromRow(
      row({ notes, quantity: 11000, fxRate: 1 }),
      NOW,
    );
    expect(move?.deltaEur).toBe(1000);
    expect(move?.reservedEur).toBeNull();
  });

  it("uses the reserved increase when the previous split is known", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 11000,
      reserved: 800,
      previousQuantity: 10000,
      previousNotes: etoroCashSnapshotNoteFromPrior({
        booked: 10000,
        reserved: 100,
        previousQuantity: null,
        previousNotes: null,
      }),
    });
    const move = cashSnapshotMoveFromRow(
      row({ notes, quantity: 11000, fxRate: 1 }),
      NOW,
    );
    expect(move?.reservedEur).toBe(700);
  });

  it("does not call a fall a reserved order", () => {
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 9000,
      reserved: 5000,
      previousQuantity: 10000,
      previousNotes: etoroCashSnapshotNoteFromPrior({
        booked: 10000,
        reserved: 0,
        previousQuantity: null,
        previousNotes: null,
      }),
    });
    const move = cashSnapshotMoveFromRow(
      row({ notes, quantity: 9000, fxRate: 1 }),
      NOW,
    );
    expect(move?.deltaEur).toBe(-1000);
    expect(move?.reservedEur).toBeNull();
  });

  it("ignores a legacy note and a non-cash symbol", () => {
    expect(
      cashSnapshotMoveFromRow(
        row({ notes: "Cash balance snapshot · eToro" }),
        NOW,
      ),
    ).toBeNull();
    const notes = etoroCashSnapshotNoteFromPrior({
      booked: 11000,
      reserved: 0,
      previousQuantity: 10000,
      previousNotes: null,
    });
    expect(
      cashSnapshotMoveFromRow(
        row({ notes, symbol: "TSLA", quantity: 11000, fxRate: 1 }),
        NOW,
      ),
    ).toBeNull();
  });
});

describe("pickCashSnapshotMove", () => {
  it("keeps the largest absolute euro move", () => {
    const up = etoroCashSnapshotNoteFromPrior({
      booked: 10100,
      reserved: 0,
      previousQuantity: 10000,
      previousNotes: null,
    });
    const down = etoroCashSnapshotNoteFromPrior({
      booked: 9000,
      reserved: 0,
      previousQuantity: 10000,
      previousNotes: null,
    });
    const move = pickCashSnapshotMove(
      [
        row({
          notes: up,
          accountName: "eToro · EUR",
          symbol: "EUR",
          quantity: 10100,
          fxRate: 1,
        }),
        row({
          notes: down,
          accountName: "eToro · USD",
          quantity: 9000,
          fxRate: 1,
        }),
      ],
      NOW,
    );
    expect(move?.accountName).toBe("eToro · USD");
    expect(move?.deltaEur).toBe(-1000);
  });
});

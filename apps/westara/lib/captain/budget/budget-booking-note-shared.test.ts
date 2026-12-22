import { describe, expect, it } from "vitest";

import {
  BUDGET_BOOKING_NOTE_MAX_LEN,
  budgetBookingNoteIsSealed,
  saveBudgetBookingNote,
  visibleBudgetBookingNote,
} from "@/lib/captain/budget/budget-booking-note-shared";

describe("saveBudgetBookingNote", () => {
  it("stores a trimmed note", () => {
    expect(saveBudgetBookingNote(null, "  birthday ")).toEqual({
      notes: "birthday",
      changed: true,
      overflow: false,
    });
  });

  it("replaces the saved note", () => {
    expect(saveBudgetBookingNote("gift", "birthday")).toEqual({
      notes: "birthday",
      changed: true,
      overflow: false,
    });
  });

  it("clears the note when the draft is blank", () => {
    expect(saveBudgetBookingNote("gift", "   ")).toEqual({
      notes: null,
      changed: true,
      overflow: false,
    });
  });

  it("leaves the note when the draft matches", () => {
    expect(saveBudgetBookingNote("gift", "gift")).toEqual({
      notes: "gift",
      changed: false,
      overflow: false,
    });
  });

  it("rejects a note past the limit", () => {
    const draft = "a".repeat(BUDGET_BOOKING_NOTE_MAX_LEN + 1);
    expect(saveBudgetBookingNote("gift", draft)).toEqual({
      notes: "gift",
      changed: false,
      overflow: true,
    });
  });

  it("does not replace a sealed note", () => {
    const sealed = "enc:book:v1:abc";
    expect(budgetBookingNoteIsSealed(sealed)).toBe(true);
    expect(visibleBudgetBookingNote(sealed)).toBe("");
    expect(saveBudgetBookingNote(sealed, "birthday")).toEqual({
      notes: sealed,
      changed: false,
      overflow: false,
    });
    expect(saveBudgetBookingNote(sealed, "")).toEqual({
      notes: sealed,
      changed: false,
      overflow: false,
    });
  });
});

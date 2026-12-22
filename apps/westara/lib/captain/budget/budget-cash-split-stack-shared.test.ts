import { describe, expect, it } from "vitest";

import {
  cashSplitStepsAfterAppend,
  cashSplitStepsForWrite,
  cashSplitUndoPlan,
  normalizeCashSplitSteps,
} from "@/lib/captain/budget/budget-cash-split-stack-shared";

describe("cash split stack (S3 F5)", () => {
  it("records each step and undoes the last one only", () => {
    const s1 = cashSplitStepsAfterAppend(null, 0, 1);
    const s2 = cashSplitStepsAfterAppend(s1, 1, 2);
    expect(s2).toEqual([1, 2]);
    expect(cashSplitUndoPlan(s2, 2)).toEqual({
      kind: "restore",
      keep: 1,
      steps: [1],
      remainder: "transfer",
    });
    expect(cashSplitUndoPlan([1], 1)).toEqual({ kind: "unsplit" });
    expect(cashSplitUndoPlan(null, 0)).toEqual({ kind: "none" });
  });

  it("a step with several lines is undone as one", () => {
    expect(cashSplitUndoPlan([1, 3], 3)).toEqual({
      kind: "restore",
      keep: 1,
      steps: [1],
      remainder: "transfer",
    });
  });

  it("a replace of a pure auto-book undoes back to that cash_spent leg", () => {
    const steps = cashSplitStepsForWrite({
      mode: "replace",
      steps: null,
      handLinesBefore: 0,
      handLinesAfter: 1,
      priorAutoBook: true,
    });
    expect(steps).toEqual([0, 1]);
    expect(cashSplitUndoPlan(steps, 1)).toEqual({ kind: "restore-auto" });
    const second = cashSplitStepsForWrite({
      mode: "replace",
      steps,
      handLinesBefore: 1,
      handLinesAfter: 2,
      priorAutoBook: false,
    });
    expect(second).toEqual([0, 1, 2]);
    expect(cashSplitUndoPlan(second, 2)).toEqual({
      kind: "restore",
      keep: 1,
      steps: [0, 1],
      remainder: "cash_spent",
    });
  });

  it("unknown or edited history collapses to one step (whole undo, as main)", () => {
    expect(normalizeCashSplitSteps(null, 2)).toEqual([2]);
    expect(normalizeCashSplitSteps([1, 2], 3)).toEqual([3]);
    expect(normalizeCashSplitSteps([2, 1], 1)).toEqual([1]);
  });
});

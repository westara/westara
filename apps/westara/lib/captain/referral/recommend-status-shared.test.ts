import { describe, expect, it } from "vitest";

import {
  recommendCreditStatus,
  recommendMenuFigure,
} from "./recommend-status-shared";

describe("recommendCreditStatus", () => {
  it("hides the credits row while rewards are off", () => {
    expect(
      recommendCreditStatus({
        rewardsEnabled: false,
        pending: true,
        monthsGranted: 3,
      }),
    ).toEqual({ kind: "hidden" });
  });

  it("says the credit is waiting when nothing has been granted yet", () => {
    expect(
      recommendCreditStatus({
        rewardsEnabled: true,
        pending: true,
        monthsGranted: 0,
      }),
    ).toEqual({ kind: "pending" });
  });

  it("says none yet when rewards are on and nothing is waiting", () => {
    expect(
      recommendCreditStatus({
        rewardsEnabled: true,
        pending: false,
        monthsGranted: null,
      }),
    ).toEqual({ kind: "none" });
  });

  it("keeps the waiting line next to months already granted", () => {
    expect(
      recommendCreditStatus({
        rewardsEnabled: true,
        pending: true,
        monthsGranted: 2.8,
      }),
    ).toEqual({ kind: "granted", months: 2, pending: true });
  });
});

describe("recommendMenuFigure", () => {
  it("hides a zero", () => {
    expect(
      recommendMenuFigure({
        rewardsEnabled: true,
        pending: false,
        monthsGranted: 0,
      }),
    ).toBeNull();
    expect(
      recommendMenuFigure({
        rewardsEnabled: false,
        pending: true,
        monthsGranted: 4,
      }),
    ).toBeNull();
  });

  it("shows a held credit when nothing has been granted", () => {
    expect(
      recommendMenuFigure({
        rewardsEnabled: true,
        pending: true,
        monthsGranted: 0,
      }),
    ).toEqual({ kind: "pending" });
  });

  it("shows granted months", () => {
    expect(
      recommendMenuFigure({
        rewardsEnabled: true,
        pending: true,
        monthsGranted: 2,
      }),
    ).toEqual({ kind: "granted", months: 2 });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/captain/toast/captain-result-toast", () => ({
  showCaptainResultToast: showToast,
}));

import { showStarterBudgetRulesToast } from "@/lib/captain/budget/budget-rules-starter-toast-client-shared";

const copy = {
  addedOne: "One starter rule added",
  addedMany: "{count} starter rules added",
  description: "Edit them under Rules.",
  openRules: "Open rules",
};

describe("showStarterBudgetRulesToast", () => {
  beforeEach(() => showToast.mockReset());

  it("shows nothing when no starter rules were created", () => {
    showStarterBudgetRulesToast(0, copy);
    expect(showToast).not.toHaveBeenCalled();
  });

  it("shows the singular toast for one rule", () => {
    showStarterBudgetRulesToast(1, copy);
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast.mock.calls[0]?.[0]).toMatchObject({
      tone: "success",
      title: copy.addedOne,
    });
  });

  it("shows the count for several rules", () => {
    showStarterBudgetRulesToast(4, copy);
    expect(showToast.mock.calls[0]?.[0]).toMatchObject({
      title: "4 starter rules added",
    });
  });
});

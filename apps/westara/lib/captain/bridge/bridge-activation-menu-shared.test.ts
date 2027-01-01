import { describe, expect, it } from "vitest";

import type { ActivationChecklistStep } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  setupMenuKeepsHeader,
  setupMenuSteps,
} from "@/lib/captain/bridge/bridge-activation-menu-shared";

function step(
  id: ActivationChecklistStep["id"],
  status: ActivationChecklistStep["status"],
  tier: ActivationChecklistStep["tier"] = "required",
): ActivationChecklistStep {
  return { id, status, tier, href: `/${id}` };
}

describe("setup menu steps", () => {
  it("puts open work first, then settled steps, and drops Demnächst", () => {
    const rows = setupMenuSteps([
      step("setup-accounts", "done"),
      step("fetch-activity", "todo"),
      step("broker-holdings", "skipped"),
      step("plan-budget", "todo"),
      step("open-banking", "coming_soon", "roadmap"),
      step("btc-watch", "done", "optional"),
      step("invite-family", "plan_locked", "optional"),
    ]);

    expect(rows.map((row) => [row.id, row.role, row.optional])).toEqual([
      ["fetch-activity", "next", false],
      ["plan-budget", "open", false],
      ["invite-family", "open", true],
      ["setup-accounts", "done", false],
      ["broker-holdings", "done", false],
      ["btc-watch", "done", true],
    ]);
    expect(rows[2]?.planLocked).toBe(true);
    // The statement import, never the bank sheet.
    expect(rows[0]?.opensBank).toBe(false);
    expect(rows[0]?.href).toBe("/fetch-activity");
    expect(rows[1]?.href).toBe("/plan-budget");
    expect(rows[3]?.href).toBe("/setup-accounts");
    expect(rows[4]?.href).toBeNull();
    expect(rows.some((row) => row.id === "open-banking")).toBe(false);
  });

  it("expands the only open optional and keeps finished rows quiet", () => {
    const rows = setupMenuSteps([
      step("setup-accounts", "done"),
      step("fetch-activity", "done"),
      step("btc-watch", "todo", "optional"),
      step("invite-family", "todo", "optional"),
    ]);

    expect(rows.map((row) => [row.id, row.role])).toEqual([
      ["btc-watch", "next"],
      ["invite-family", "open"],
      ["setup-accounts", "done"],
      ["fetch-activity", "done"],
    ]);
  });

  it("does not expand a list that is already settled", () => {
    const rows = setupMenuSteps([
      step("setup-accounts", "done"),
      step("invite-family", "skipped", "optional"),
    ]);

    expect(rows.map((row) => row.role)).toEqual(["done", "done"]);
  });

  it("keeps the header for a real todo and not for a plan lock alone", () => {
    expect(
      setupMenuKeepsHeader([
        step("setup-accounts", "done"),
        step("btc-watch", "todo", "optional"),
      ]),
    ).toBe(true);
    expect(
      setupMenuKeepsHeader([
        step("setup-accounts", "done"),
        step("invite-family", "plan_locked", "optional"),
      ]),
    ).toBe(false);
    expect(setupMenuKeepsHeader([step("setup-accounts", "done")])).toBe(false);
  });
});

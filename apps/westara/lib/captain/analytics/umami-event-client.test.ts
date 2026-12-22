import { afterEach, describe, expect, it, vi } from "vitest";

import {
  trackBudgetCreatedIfSaved,
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";

type UmamiStub = {
  track: ReturnType<typeof vi.fn>;
};

function installUmami(): UmamiStub {
  const umami = { track: vi.fn() };
  vi.stubGlobal("window", { umami });
  return umami;
}

describe("trackUmamiEvent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does nothing when the tracker is absent", () => {
    expect(() => trackUmamiEvent(UMAMI_EVENTS.aisHolenStart)).not.toThrow();
  });

  it("sends a coarse status and duration, and drops identifiers", () => {
    const umami = installUmami();
    trackUmamiEvent(UMAMI_EVENTS.aisHolenFailure, {
      duration_ms: 1500.4,
      status: "partial",
      iban: "DE89370400440532013000",
      email: "captain@example.com",
    });
    expect(umami.track).toHaveBeenCalledWith(UMAMI_EVENTS.aisHolenFailure, {
      duration_ms: 1500,
      status: "partial",
    });
  });

  it("swallows tracker failures", () => {
    const umami = installUmami();
    umami.track.mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() =>
      trackUmamiEvent(UMAMI_EVENTS.importComplete, { kind: "camt" }),
    ).not.toThrow();
  });

  it.each([
    UMAMI_EVENTS.login,
    UMAMI_EVENTS.bankConnect,
    UMAMI_EVENTS.budgetCreated,
  ])("sends milestone %s by name only", (name) => {
    const umami = installUmami();
    trackUmamiEvent(name);
    expect(umami.track).toHaveBeenCalledTimes(1);
    expect(umami.track).toHaveBeenCalledWith(name);
    expect(umami.track.mock.calls[0]).toHaveLength(1);
  });

  it("uses the agreed milestone names", () => {
    expect(UMAMI_EVENTS.login).toBe("login");
    expect(UMAMI_EVENTS.bankConnect).toBe("bank-connect");
    expect(UMAMI_EVENTS.budgetCreated).toBe("budget-created");
  });

  it("sends `budget-created` once, name only, when an entry was saved", () => {
    const umami = installUmami();
    trackBudgetCreatedIfSaved({ id: "x" });
    expect(umami.track).toHaveBeenCalledTimes(1);
    expect(umami.track.mock.calls[0]).toEqual(["budget-created"]);
  });

  it("sends nothing when the budget save failed", () => {
    const umami = installUmami();
    trackBudgetCreatedIfSaved(undefined);
    trackBudgetCreatedIfSaved(null);
    expect(umami.track).not.toHaveBeenCalled();
  });
});

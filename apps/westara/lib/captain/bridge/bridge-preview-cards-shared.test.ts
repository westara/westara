import { describe, expect, it } from "vitest";

import {
  hasPreviewLead,
  householdPreviewRows,
  previewRowsBesideSetup,
  setupCardStatus,
  wealthPreviewRows,
} from "./bridge-preview-cards-shared";

describe("wealthPreviewRows", () => {
  const empty = {
    showWealthChapter: false,
    wealthUnknown: false,
    showInvestmentChrome: true,
    hasTrades: false,
  };

  it("draws the page's own grid on an empty Vermögen", () => {
    expect(wealthPreviewRows(empty)).toEqual([
      ["wealth", "accounts"],
      ["allocation", "trades"],
    ]);
  });

  it("stays away once there is wealth to show", () => {
    expect(wealthPreviewRows({ ...empty, showWealthChapter: true })).toEqual(
      [],
    );
  });

  it("leaves out investments in household focus", () => {
    expect(
      wealthPreviewRows({ ...empty, showInvestmentChrome: false }),
    ).toEqual([["wealth", "accounts"]]);
  });

  it("leaves the first row to the missing balance, trades to the page", () => {
    expect(
      wealthPreviewRows({ ...empty, wealthUnknown: true, hasTrades: true }),
    ).toEqual([["allocation"]]);
    expect(
      wealthPreviewRows({
        ...empty,
        wealthUnknown: true,
        showInvestmentChrome: false,
      }),
    ).toEqual([]);
  });
});

describe("householdPreviewRows", () => {
  const empty = {
    hasMonth: false,
    hasBookings: false,
    showsCash: false,
    portemonnaieOn: true,
  };

  it("draws the page's own grid on an empty Haushalt", () => {
    expect(householdPreviewRows(empty)).toEqual([
      ["cashflow"],
      ["categories", "goals"],
      ["bookings", "cash"],
    ]);
  });

  it("stays away once there is a month", () => {
    expect(householdPreviewRows({ ...empty, hasMonth: true })).toEqual([]);
  });

  it("previews no wallet while the wallet is off", () => {
    expect(householdPreviewRows({ ...empty, portemonnaieOn: false })).toEqual([
      ["cashflow"],
      ["categories", "goals"],
      ["bookings"],
    ]);
  });

  it("keeps the side cards beside the others once an account exists", () => {
    const grid = householdPreviewRows(empty);
    expect(householdPreviewRows({ ...empty, showsCash: true })).toEqual(grid);
    expect(
      householdPreviewRows({
        ...empty,
        showsCash: true,
        portemonnaieOn: false,
      }),
    ).toEqual(grid);
  });

  it("leaves the wallet beside the bookings the page draws", () => {
    expect(
      householdPreviewRows({ ...empty, hasBookings: true, showsCash: true }),
    ).toEqual([["cashflow"], ["categories", "goals"]]);
  });
});

describe("the first row beside Einrichten", () => {
  it("keeps the lead's neighbour, or draws the lead at the side", () => {
    expect(
      previewRowsBesideSetup([
        ["wealth", "accounts"],
        ["allocation", "trades"],
      ]),
    ).toEqual([["accounts"], ["allocation", "trades"]]);
    expect(
      previewRowsBesideSetup([["cashflow"], ["categories", "goals"]]),
    ).toEqual([["cashflow"], ["categories", "goals"]]);
    expect(previewRowsBesideSetup([])).toEqual([]);
  });

  it("has a slot only where a card leads", () => {
    expect(hasPreviewLead([["wealth", "accounts"]])).toBe(true);
    expect(hasPreviewLead([["cashflow"]])).toBe(true);
    // Bookings without a balance: the page asks for it at the top.
    expect(hasPreviewLead([["allocation", "trades"]])).toBe(false);
    expect(hasPreviewLead([])).toBe(false);
  });
});

describe("setupCardStatus", () => {
  const base = {
    emptyDashboard: true,
    hasOpenSteps: true,
    visible: true,
    asked: false,
  };

  it("open steps lead an empty dashboard", () => {
    expect(setupCardStatus(base)).toBe("live");
  });

  it("closing it is final, also before the first real book", () => {
    expect(setupCardStatus({ ...base, visible: false })).toBe("none");
  });

  it("leaves the open steps to the ring once the dashboard has cards", () => {
    expect(setupCardStatus({ ...base, emptyDashboard: false })).toBe("none");
  });

  it("says finished only where there is something to see", () => {
    expect(setupCardStatus({ ...base, hasOpenSteps: false })).toBe("none");
    expect(
      setupCardStatus({ ...base, hasOpenSteps: false, emptyDashboard: false }),
    ).toBe("settled");
  });

  it("always comes when asked for", () => {
    const asked = { ...base, visible: false, asked: true };
    expect(setupCardStatus(asked)).toBe("live");
    expect(setupCardStatus({ ...asked, emptyDashboard: false })).toBe("live");
    expect(setupCardStatus({ ...asked, hasOpenSteps: false })).toBe("settled");
  });
});

import { describe, expect, it } from "vitest";

import {
  accountIsLiveConnected,
  accountListSourceLine,
  accountListSourceNeedsText,
  accountSourceKind,
  accountSourceLabel,
  accountSourceSplitCounts,
  accountsListHasMixedSources,
  countAccountSources,
} from "@/lib/captain/accounts/accounts-source-shared";

const labels = {
  manual: "Manuell",
  connected: "Verbunden",
  watchOnly: "Watch-only",
  disconnected: "Getrennt",
};

describe("accountIsLiveConnected", () => {
  it("treats connected and error as live", () => {
    expect(accountIsLiveConnected("connected")).toBe(true);
    expect(accountIsLiveConnected("error")).toBe(true);
    expect(accountIsLiveConnected("manual")).toBe(false);
    expect(accountIsLiveConnected("disconnected")).toBe(false);
    expect(accountIsLiveConnected(null)).toBe(false);
  });
});

describe("accountSourceKind", () => {
  it("defaults to manual", () => {
    expect(accountSourceKind({})).toBe("manual");
    expect(accountSourceKind({ connectionStatus: "manual" })).toBe("manual");
  });

  it("maps bank AIS connected vs BTC watch-only", () => {
    expect(
      accountSourceKind({
        connectionStatus: "connected",
        accountType: "bank_cash",
      }),
    ).toBe("connected");
    expect(
      accountSourceKind({
        connectionStatus: "connected",
        accountType: "btc_wallet",
      }),
    ).toBe("watchOnly");
    expect(accountSourceKind({ hasBtcWatchConnection: true })).toBe(
      "watchOnly",
    );
  });

  it("keeps error and disconnected distinct", () => {
    expect(accountSourceKind({ connectionStatus: "error" })).toBe("error");
    expect(accountSourceKind({ connectionStatus: "disconnected" })).toBe(
      "disconnected",
    );
  });
});

describe("accountsListHasMixedSources", () => {
  it("is false when every row is manual", () => {
    expect(
      accountsListHasMixedSources([
        { connectionStatus: "manual" },
        { connectionStatus: "manual" },
      ]),
    ).toBe(false);
  });

  it("is true when a live row sits next to a manual row", () => {
    expect(
      accountsListHasMixedSources([
        { connectionStatus: "manual" },
        { connectionStatus: "connected", accountType: "bank_cash" },
      ]),
    ).toBe(true);
  });
});

describe("accountListSourceLine", () => {
  it("keeps bankdaten only when the list is not mixed", () => {
    expect(
      accountListSourceLine({
        mixed: false,
        connectionStatus: "manual",
        bankDetails: "Volksbank · ····3000",
        labels,
      }),
    ).toBe("Volksbank · ····3000");
    expect(
      accountListSourceLine({
        mixed: false,
        connectionStatus: "manual",
        bankDetails: null,
        labels,
      }),
    ).toBeNull();
  });

  it("whispers Manuell / Watch-only / Getrennt on a mixed list, not Verbunden", () => {
    expect(
      accountListSourceLine({
        mixed: true,
        connectionStatus: "manual",
        bankDetails: null,
        labels,
      }),
    ).toBe("Manuell");
    expect(
      accountListSourceLine({
        mixed: true,
        connectionStatus: "manual",
        bankDetails: "Volksbank · ····3000",
        labels,
      }),
    ).toBe("Manuell · Volksbank · ····3000");
    expect(
      accountListSourceLine({
        mixed: true,
        connectionStatus: "connected",
        accountType: "bank_cash",
        bankDetails: "Sparkasse",
        labels,
      }),
    ).toBe("Sparkasse");
    expect(
      accountListSourceLine({
        mixed: true,
        connectionStatus: "connected",
        accountType: "bank_cash",
        bankDetails: null,
        labels,
      }),
    ).toBeNull();
    expect(
      accountListSourceLine({
        mixed: true,
        connectionStatus: "connected",
        accountType: "btc_wallet",
        bankDetails: null,
        labels,
      }),
    ).toBe("Watch-only");
    expect(
      accountListSourceLine({
        mixed: true,
        connectionStatus: "disconnected",
        bankDetails: null,
        labels,
      }),
    ).toBe("Getrennt");
  });
});

describe("accountListSourceNeedsText", () => {
  it("keeps connected mark-only", () => {
    expect(accountListSourceNeedsText("connected")).toBe(false);
    expect(accountListSourceNeedsText("error")).toBe(false);
    expect(accountListSourceNeedsText("manual")).toBe(true);
    expect(accountListSourceNeedsText("disconnected")).toBe(true);
    expect(accountListSourceNeedsText("watchOnly")).toBe(true);
  });
});

describe("countAccountSources", () => {
  it("folds error into connected and disconnected into manual", () => {
    expect(
      countAccountSources([
        { connectionStatus: "connected", accountType: "bank_cash" },
        { connectionStatus: "error", accountType: "bank_cash" },
        { connectionStatus: "manual" },
        { connectionStatus: "disconnected" },
        { hasBtcWatchConnection: true },
      ]),
    ).toEqual({ connected: 3, manual: 2 });
  });
});

describe("accountSourceSplitCounts", () => {
  it("hides the split when every row is the same kind", () => {
    expect(
      accountSourceSplitCounts([
        { connectionStatus: "manual" },
        { connectionStatus: "manual" },
      ]),
    ).toBeNull();
    expect(
      accountSourceSplitCounts([
        { connectionStatus: "connected", accountType: "bank_cash" },
      ]),
    ).toBeNull();
  });

  it("returns both counts when the list is mixed", () => {
    expect(
      accountSourceSplitCounts([
        { connectionStatus: "manual" },
        { connectionStatus: "connected", accountType: "bank_cash" },
        { connectionStatus: "manual" },
      ]),
    ).toEqual({ connected: 1, manual: 2 });
  });
});

describe("accountSourceLabel", () => {
  it("hides a label on error (hub shows the check-link line)", () => {
    expect(accountSourceLabel("error", labels)).toBeNull();
    expect(accountSourceLabel("manual", labels)).toBe("Manuell");
    expect(accountSourceLabel("watchOnly", labels)).toBe("Watch-only");
  });
});

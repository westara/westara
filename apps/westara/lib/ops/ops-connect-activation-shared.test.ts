import { describe, expect, it } from "vitest";

import {
  buildOpsTenantConnectLogins,
  formatOpsConnectActivationLine,
  formatOpsConnectKindsLine,
  formatOpsTenantConnectLoginLine,
  kindCountsFromGrouped,
  opsConnectLoginKey,
  pickOpsConnectLoginStatus,
  tallyOpsConnectKinds,
} from "@/lib/ops/ops-connect-activation-shared";

describe("kindCountsFromGrouped", () => {
  it("maps SQL group-by rows into catalog order", () => {
    expect(
      kindCountsFromGrouped([
        { remoteKind: "depot", n: 4 },
        { remoteKind: "cash", n: 9 },
        { remoteKind: "unknown", n: 2 },
      ]),
    ).toEqual([
      { kind: "cash", label: "Cash", count: 9 },
      { kind: "depot", label: "Depot", count: 4 },
      { kind: "unknown", label: "Unclassified", count: 2 },
    ]);
  });
});

describe("tallyOpsConnectKinds", () => {
  it("skips revoked and unknown kinds, keeps catalog order", () => {
    expect(
      tallyOpsConnectKinds([
        { remoteKind: "depot", status: "linked" },
        { remoteKind: "cash", status: "linked" },
        { remoteKind: "cash", status: "error" },
        { remoteKind: "cash", status: "revoked" },
        { remoteKind: "mystery", status: "linked" },
      ]),
    ).toEqual([
      { kind: "cash", label: "Cash", count: 2 },
      { kind: "depot", label: "Depot", count: 1 },
    ]);
  });
});

describe("formatOpsConnectKindsLine", () => {
  it("joins label and count", () => {
    expect(
      formatOpsConnectKindsLine([
        { kind: "cash", label: "Cash", count: 2 },
        { kind: "depot", label: "Depot", count: 1 },
      ]),
    ).toBe("Cash 2 · Depot 1");
    expect(formatOpsConnectKindsLine([])).toBeNull();
  });
});

describe("pickOpsConnectLoginStatus", () => {
  it("prefers error over expired over pending over linked", () => {
    expect(pickOpsConnectLoginStatus(["linked", "expired"])).toBe("expired");
    expect(pickOpsConnectLoginStatus(["pending", "error", "linked"])).toBe(
      "error",
    );
    expect(pickOpsConnectLoginStatus(["revoked", "linked"])).toBe("linked");
  });
});

describe("buildOpsTenantConnectLogins", () => {
  it("uses short brand and kinds, never IBAN or holder", () => {
    const logins = buildOpsTenantConnectLogins([
      {
        id: "g1",
        institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
        lastSyncedAt: "2026-09-16T08:00:00.000Z",
        connections: [
          {
            id: "c1",
            vendorConnectionId: "vc1",
            requisitionId: "rq1",
            institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
            status: "linked",
            lastSyncedAt: "2026-09-16T08:00:00.000Z",
            remoteDisplayName: "Giro",
            remoteKind: "cash",
            remoteHolderName: "Nina Beispiel",
            ibanMasked: "DE33••••3307",
          },
          {
            id: "c2",
            vendorConnectionId: "vc1",
            requisitionId: "rq1",
            institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
            status: "linked",
            lastSyncedAt: "2026-09-16T08:00:00.000Z",
            remoteDisplayName: "Visa",
            remoteKind: "card",
          },
        ],
      },
    ]);
    expect(logins).toEqual([
      {
        brand: "Revolut Bank",
        kinds: ["Cash", "Card"],
        status: "linked",
      },
    ]);
    const first = logins[0];
    expect(first).toBeDefined();
    if (!first) return;
    expect(formatOpsTenantConnectLoginLine(first)).toBe(
      "Revolut Bank · Cash · Card · linked",
    );
    expect(JSON.stringify(logins)).not.toMatch(/IBAN|Nina|Zweigniederlassung/i);
  });

  it("strips AG/eG legal suffixes when there is no comma", () => {
    const logins = buildOpsTenantConnectLogins([
      {
        id: "g1",
        institutionName: "Deutsche Bank AG",
        lastSyncedAt: null,
        connections: [
          {
            id: "c1",
            vendorConnectionId: "vc1",
            requisitionId: "rq1",
            institutionName: "Deutsche Bank AG",
            status: "linked",
            lastSyncedAt: null,
            remoteDisplayName: "Giro",
            remoteKind: "cash",
          },
        ],
      },
    ]);
    expect(logins[0]?.brand).toBe("Deutsche Bank");
    expect(JSON.stringify(logins)).not.toMatch(/\bAG\b/);
  });

  it("hides a leftover error login at the same catalog institutionId", () => {
    const logins = buildOpsTenantConnectLogins([
      {
        id: "old",
        institutionName: "VR Bank",
        lastSyncedAt: null,
        connections: [
          {
            id: "c-old",
            vendorConnectionId: "vc-old",
            requisitionId: "rq-old",
            institutionId: "275475",
            institutionName: "VR Bank",
            status: "error",
            lastSyncedAt: null,
            remoteDisplayName: "Giro",
            remoteKind: "cash",
          },
        ],
      },
      {
        id: "live",
        institutionName: "VR Bank",
        lastSyncedAt: null,
        connections: [
          {
            id: "c-live",
            vendorConnectionId: "vc-live",
            requisitionId: "rq-live",
            institutionId: "275475",
            institutionName: "VR Bank",
            status: "linked",
            lastSyncedAt: null,
            remoteDisplayName: "Giro",
            remoteKind: "cash",
          },
        ],
      },
    ]);
    expect(logins).toEqual([
      { brand: "VR Bank", kinds: ["Cash"], status: "linked" },
    ]);
  });
});

describe("opsConnectLoginKey", () => {
  it("prefers vendor connection then requisition", () => {
    expect(
      opsConnectLoginKey({
        id: "id",
        vendorConnectionId: "vc",
        requisitionId: "rq",
      }),
    ).toBe("vc");
    expect(
      opsConnectLoginKey({
        id: "id",
        vendorConnectionId: null,
        requisitionId: "rq",
      }),
    ).toBe("rq");
  });
});

describe("formatOpsConnectActivationLine", () => {
  it("omits zero rails", () => {
    expect(
      formatOpsConnectActivationLine({
        householdsWithAis: 12,
        householdsWithDepot: 4,
        householdsWithMultiLogin: 3,
        etoroHouseholds: 2,
        ibkrHouseholds: 0,
        wealthapiHouseholds: 1,
      }),
    ).toBe("12 AIS · 4 depot · 3 multi-login · 2 eToro · 1 WealthAPI");
    expect(
      formatOpsConnectActivationLine({
        householdsWithAis: 0,
        householdsWithDepot: 0,
        householdsWithMultiLogin: 0,
        etoroHouseholds: 0,
        ibkrHouseholds: 0,
        wealthapiHouseholds: 0,
      }),
    ).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import {
  ACCOUNT_AGGREGATION_CONNECTS_PAUSED,
  ACCOUNT_AGGREGATION_NOT_CONFIGURED,
  ACCOUNT_AGGREGATION_SYNC_PAUSED,
  AGGREGATION_ACCOUNT_KINDS,
  AGGREGATION_CONNECT_SCOPES,
  AGGREGATION_EXTRA_CONNECT_SCOPES,
  AGGREGATION_PHASE1_PROVIDERS,
  AGGREGATION_PROVIDER_IDS,
  aggregationAutoSyncAllowed,
  aggregationConnectScopeFromAccountType,
  aggregationConnectScopeFromRemoteKind,
  aggregationConnectScopesFromRemoteKinds,
  aggregationLoginIsPaymentInterfaceOnly,
  aggregationRemoteKindsForScope,
  aggregationScopeNeedsDeepBankInterface,
  inferAggregationKindFromProductName,
  isAggregationPhase1Provider,
  isAggregationPrimaryConnectScope,
  isAggregationProviderId,
  labelAggregationProvider,
  mergeRemoteSecuritiesTxFetch,
  parseAggregationConnectScope,
  parseAggregationConnectScopeList,
  refineAggregationAccountKind,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

describe("aggregation account kinds", () => {
  it("covers cash, savings, bausparen, card, depot, loan, membership, unknown", () => {
    expect(AGGREGATION_ACCOUNT_KINDS).toEqual([
      "cash",
      "savings",
      "bausparen",
      "card",
      "depot",
      "loan",
      "membership",
      "unknown",
    ]);
  });
});

describe("aggregation provider ids", () => {
  it("accepts the Phase 1 DE-strong pair and rejects legacy names", () => {
    expect(isAggregationProviderId("finapi")).toBe(true);
    expect(isAggregationProviderId("banksapi")).toBe(true);
    expect(isAggregationPhase1Provider("finapi")).toBe(true);
    expect(AGGREGATION_PHASE1_PROVIDERS).toEqual(["finapi", "banksapi"]);
    expect(isAggregationProviderId("gocardless")).toBe(false);
    expect(isAggregationProviderId("nordigen")).toBe(false);
    expect(isAggregationProviderId("wealthapi")).toBe(false);
    expect(AGGREGATION_PROVIDER_IDS).toEqual([
      "finapi",
      "banksapi",
      "tink",
      "powens",
      "comdirect",
    ]);
    expect(isAggregationPhase1Provider("tink")).toBe(false);
  });

  it("labels providers for Ops, not captains", () => {
    expect(labelAggregationProvider("finapi")).toBe("finAPI");
    expect(labelAggregationProvider("banksapi")).toBe("BANKSapi");
    expect(labelAggregationProvider("comdirect")).toBe("Comdirect");
  });
});

describe("aggregation connect scope", () => {
  it("defaults cash and maps a depot shell to securities", () => {
    expect(AGGREGATION_CONNECT_SCOPES).toEqual([
      "cash",
      "depot",
      "card",
      "bausparen",
      "loan",
      "membership",
    ]);
    expect(AGGREGATION_EXTRA_CONNECT_SCOPES).toEqual([
      "cash",
      "depot",
      "card",
      "bausparen",
      "loan",
      "membership",
    ]);
    expect(parseAggregationConnectScope("DEPOT")).toBe("depot");
    expect(parseAggregationConnectScope("card")).toBe("card");
    expect(parseAggregationConnectScope("nope")).toBeNull();
    expect(isAggregationPrimaryConnectScope("cash")).toBe(true);
    expect(isAggregationPrimaryConnectScope("depot")).toBe(true);
    expect(isAggregationPrimaryConnectScope("card")).toBe(false);
    expect(
      parseAggregationConnectScopeList(["cash", "card", "cash", "x"]),
    ).toEqual(["cash", "card"]);
    expect(aggregationRemoteKindsForScope("card")).toEqual(["card"]);
    expect(aggregationRemoteKindsForScope("bausparen")).toEqual(["bausparen"]);
    expect(aggregationConnectScopeFromAccountType("bank_portfolio")).toBe(
      "depot",
    );
    expect(aggregationConnectScopeFromAccountType("loan")).toBe("loan");
    expect(aggregationConnectScopeFromAccountType("membership")).toBe(
      "membership",
    );
    expect(aggregationConnectScopeFromAccountType("bank_cash")).toBe("cash");
    expect(aggregationConnectScopeFromAccountType(null)).toBe("cash");
    expect(aggregationScopeNeedsDeepBankInterface("cash")).toBe(false);
    expect(aggregationScopeNeedsDeepBankInterface("card")).toBe(true);
    expect(aggregationScopeNeedsDeepBankInterface("depot")).toBe(true);
    expect(aggregationLoginIsPaymentInterfaceOnly(null)).toBeNull();
    expect(aggregationLoginIsPaymentInterfaceOnly([])).toBeNull();
    expect(aggregationLoginIsPaymentInterfaceOnly(["XS2A"])).toBe(true);
    expect(
      aggregationLoginIsPaymentInterfaceOnly(["XS2A", "FINTS_SERVER"]),
    ).toBe(false);
    expect(aggregationLoginIsPaymentInterfaceOnly(["WEB_SCRAPER"])).toBe(false);
    expect(aggregationConnectScopeFromRemoteKind("bausparen")).toBe(
      "bausparen",
    );
    expect(aggregationConnectScopeFromRemoteKind("savings")).toBe("cash");
    expect(aggregationConnectScopeFromRemoteKind("unknown")).toBeNull();
    expect(aggregationConnectScopeFromRemoteKind(null)).toBe("cash");
    expect(
      aggregationConnectScopesFromRemoteKinds([
        "depot",
        "cash",
        "savings",
        "unknown",
      ]),
    ).toEqual(["depot", "cash"]);
    expect(inferAggregationKindFromProductName("Kreditkartenkonto")).toBe(
      "card",
    );
    expect(inferAggregationKindFromProductName("Kontokorrent")).toBe("cash");
    expect(inferAggregationKindFromProductName("Geschäftsanteile")).toBe(
      "membership",
    );
    expect(inferAggregationKindFromProductName("Termineinlage")).toBe(
      "savings",
    );
    expect(inferAggregationKindFromProductName("Ratenkredit")).toBe("loan");
    expect(inferAggregationKindFromProductName("Visa Debit")).toBe("cash");
    expect(inferAggregationKindFromProductName("Girokarte Visa")).toBe("cash");
    expect(inferAggregationKindFromProductName("Dispokredit")).toBeNull();
    expect(inferAggregationKindFromProductName("Kreditrahmen")).toBeNull();
    expect(inferAggregationKindFromProductName("Visa Card")).toBe("card");
    expect(inferAggregationKindFromProductName("DirektDepot")).toBe("depot");
    expect(inferAggregationKindFromProductName("Depotkonto")).toBeNull();
    expect(inferAggregationKindFromProductName("VR-Depot")).toBe("depot");
    expect(inferAggregationKindFromProductName("Wertpapierdepot")).toBe(
      "depot",
    );
    expect(inferAggregationKindFromProductName("Sparkonto")).toBe("savings");
    expect(refineAggregationAccountKind("cash", "Kreditkartenkonto")).toBe(
      "card",
    );
    expect(refineAggregationAccountKind("card", "Visa")).toBe("card");
    expect(refineAggregationAccountKind("cash", "Visa Debit")).toBe("cash");
    expect(refineAggregationAccountKind("card", "Visa Debit")).toBe("card");
    expect(refineAggregationAccountKind("unknown", "Geschäftsanteil")).toBe(
      "membership",
    );
    expect(refineAggregationAccountKind("unknown", "Visa Gold")).toBe(
      "unknown",
    );
    // A product the provider did not name and the name does not identify
    // stays unknown, so it is not filed as a checking account.
    expect(refineAggregationAccountKind(null, "Visa Gold")).toBe("unknown");
    expect(refineAggregationAccountKind(null, "Girokonto")).toBe("cash");
  });
});

describe("aggregationAutoSyncAllowed", () => {
  it("allows SaaS auto-sync and keeps sovereign on file import", () => {
    expect(aggregationAutoSyncAllowed("saas")).toBe(true);
    expect(aggregationAutoSyncAllowed("sovereign")).toBe(false);
    expect(ACCOUNT_AGGREGATION_NOT_CONFIGURED).toBe(
      "ACCOUNT_AGGREGATION_NOT_CONFIGURED",
    );
    expect(ACCOUNT_AGGREGATION_CONNECTS_PAUSED).toBe(
      "ACCOUNT_AGGREGATION_CONNECTS_PAUSED",
    );
    expect(ACCOUNT_AGGREGATION_SYNC_PAUSED).toBe(
      "ACCOUNT_AGGREGATION_SYNC_PAUSED",
    );
  });
});

describe("mergeRemoteSecuritiesTxFetch", () => {
  const empty = { rows: [] as const, unmapped: 0 };

  it("keeps official mapped bookings", () => {
    expect(
      mergeRemoteSecuritiesTxFetch(
        {
          rows: [{ externalId: "1" } as never],
          unmapped: 0,
          source: "securities",
        },
        { ...empty, unmapped: 4, source: "account" },
      ).source,
    ).toBe("securities");
  });

  it("uses mapped account bookings when official is a miss", () => {
    const fallback = {
      rows: [{ externalId: "2" } as never],
      unmapped: 0,
      source: "account" as const,
    };
    expect(
      mergeRemoteSecuritiesTxFetch(
        { ...empty, vendorMiss: true, source: "securities" },
        fallback,
      ),
    ).toEqual(fallback);
  });

  it("keeps official unmapped when the fallback has no mapped rows", () => {
    expect(
      mergeRemoteSecuritiesTxFetch(
        { ...empty, unmapped: 4, source: "securities" },
        { ...empty, unmapped: 3, source: "account" },
      ),
    ).toMatchObject({ unmapped: 4, source: "securities" });
  });

  it("treats official miss + fallback empty 200 as an answered empty tape", () => {
    expect(
      mergeRemoteSecuritiesTxFetch(
        { ...empty, vendorMiss: true, source: "securities" },
        { ...empty, source: "account" },
      ),
    ).toMatchObject({
      vendorMiss: false,
      source: "account",
      unmapped: 0,
      rows: [],
    });
  });

  it("preserves a miss only when both paths missed", () => {
    expect(
      mergeRemoteSecuritiesTxFetch(
        { ...empty, vendorMiss: true, source: "securities" },
        { ...empty, vendorMiss: true, source: "account" },
      ),
    ).toMatchObject({ vendorMiss: true, unmapped: 0, rows: [] });
  });
});

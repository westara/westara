import { describe, expect, it } from "vitest";
import {
  type BrokerDepotCandidate,
  buildCreateBrokerDepotPayload,
  buildInitialBrokerDepotTarget,
  defaultNewBrokerDepotName,
  filterEligibleBrokerDepots,
  isBrokerDepotSelectionValid,
} from "./broker-depot-target-shared";

describe("broker-depot-target-shared", () => {
  it("defaults to creating a new depot when the user has no accounts", () => {
    const result = buildInitialBrokerDepotTarget({
      allAccounts: [],
      occupiedKey: "hasEtoroConnect",
      brokerName: "eToro",
      brokerKeywords: ["etoro"],
      defaultCurrency: "USD",
    });

    expect(result.candidates).toEqual([]);
    expect(result.selection).toEqual({
      mode: "create",
      name: "eToro",
      nativeCurrency: "USD",
      ownerLabel: "",
      institutionName: "eToro",
    });
  });

  it("excludes cash accounts, statement-book depots, and already-connected depots", () => {
    const accounts: BrokerDepotCandidate[] = [
      { id: "cash-1", name: "Giro", accountType: "bank_cash" },
      {
        id: "stmt-1",
        name: "eToro Statement",
        accountType: "bank_portfolio",
        statementBook: true,
      },
      {
        id: "used-1",
        name: "eToro Connected",
        accountType: "bank_portfolio",
        hasEtoroConnect: true,
      },
      {
        id: "free-1",
        name: "ING Depot",
        accountType: "bank_portfolio",
        nativeCurrency: "EUR",
      },
    ];

    const eligible = filterEligibleBrokerDepots(accounts, "hasEtoroConnect");
    expect(eligible.map((row) => row.id)).toEqual(["free-1"]);
  });

  it("defaults to creating a new depot instead of hijacking an unrelated existing depot", () => {
    const accounts: BrokerDepotCandidate[] = [
      {
        id: "ing-1",
        name: "ING Depot",
        institutionName: "ING",
        accountType: "bank_portfolio",
        nativeCurrency: "EUR",
      },
    ];

    const result = buildInitialBrokerDepotTarget({
      allAccounts: accounts,
      occupiedKey: "hasEtoroConnect",
      brokerName: "eToro",
      brokerKeywords: ["etoro"],
      defaultCurrency: "USD",
    });

    expect(result.candidates.map((row) => row.id)).toEqual(["ing-1"]);
    expect(result.selection.mode).toBe("create");
    expect(result.selection.name).toBe("eToro");
  });

  it("preselects an existing unlinked depot whose name or broker matches", () => {
    const accounts: BrokerDepotCandidate[] = [
      {
        id: "ing-1",
        name: "ING Depot",
        accountType: "bank_portfolio",
        nativeCurrency: "EUR",
      },
      {
        id: "etoro-1",
        name: "My eToro Portfolio",
        accountType: "bank_portfolio",
        nativeCurrency: "USD",
      },
    ];

    const result = buildInitialBrokerDepotTarget({
      allAccounts: accounts,
      occupiedKey: "hasEtoroConnect",
      brokerName: "eToro",
      brokerKeywords: ["etoro"],
      defaultCurrency: "USD",
    });

    expect(result.selection).toEqual({
      mode: "existing",
      accountId: "etoro-1",
      name: "My eToro Portfolio",
      nativeCurrency: "USD",
    });
  });

  it("avoids duplicate default depot names when an account with the broker name already exists", () => {
    expect(defaultNewBrokerDepotName([{ name: "eToro" }], "eToro")).toBe(
      "eToro Depot",
    );
    expect(
      defaultNewBrokerDepotName(
        [{ name: "eToro" }, { name: "eToro Depot" }],
        "eToro",
      ),
    ).toBe("eToro 2");
  });

  it("validates depot selection and builds a non-statement-book depot payload", () => {
    expect(
      isBrokerDepotSelectionValid({
        mode: "create",
        name: "   ",
        nativeCurrency: "USD",
        ownerLabel: "",
        institutionName: "eToro",
      }),
    ).toBe(false);
    expect(
      isBrokerDepotSelectionValid({
        mode: "create",
        name: "!!!",
        nativeCurrency: "USD",
        ownerLabel: "",
        institutionName: "eToro",
      }),
    ).toBe(false);
    expect(
      isBrokerDepotSelectionValid({
        mode: "create",
        name: "eToro Main",
        nativeCurrency: "USD",
        ownerLabel: "Alex",
        institutionName: "eToro",
      }),
    ).toBe(true);

    expect(
      buildCreateBrokerDepotPayload({
        mode: "create",
        name: "  eToro Main  ",
        nativeCurrency: "usd",
        ownerLabel: "  Alex ",
        institutionName: " eToro ",
      }),
    ).toEqual({
      name: "eToro Main",
      accountType: "bank_portfolio",
      nativeCurrency: "USD",
      ownerLabel: "Alex",
      institutionName: "eToro",
      statementBook: false,
    });
  });
});

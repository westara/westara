import { describe, expect, it } from "vitest";

import {
  accountMatchesAccountsSlice,
  accountsDeepLinkAccountId,
  accountsHrefWithoutDeepLink,
  accountsHrefWithoutSlice,
  accountsSliceHref,
  accountsSurfaceForQuery,
  firstAccountsSearchParam,
  parseAccountsSlice,
} from "./accounts-slice-shared";

const PERSON = "11111111-1111-4111-8111-111111111111";

describe("firstAccountsSearchParam", () => {
  it("passes a single string through", () => {
    expect(firstAccountsSearchParam("giro")).toBe("giro");
  });

  it("takes the first value of a repeated key", () => {
    expect(firstAccountsSearchParam(["giro", "card"])).toBe("giro");
  });

  it("returns undefined when the key is absent", () => {
    expect(firstAccountsSearchParam(undefined)).toBeUndefined();
  });
});

describe("accounts slice", () => {
  it("opens an Übersicht type line as its own Konten slice", () => {
    expect(parseAccountsSlice("giro")).toBe("giro");
    expect(parseAccountsSlice("illiquidHome")).toBe("illiquidHome");
    expect(parseAccountsSlice("cash")).toBeNull();
    expect(parseAccountsSlice("debts")).toBeNull();
    expect(parseAccountsSlice("")).toBeNull();
    expect(accountsSliceHref("giro")).toBe("/accounts?slice=giro");
    expect(accountsSliceHref("card", "me")).toBe(
      "/accounts?slice=card&person=me",
    );
    const home = new URL(
      accountsSliceHref("illiquidHome", PERSON),
      "https://westara.invalid",
    );
    expect(home.pathname).toBe("/accounts");
    expect(home.searchParams.get("view")).toBe("illiquid");
    expect(home.searchParams.get("slice")).toBe("illiquidHome");
    expect(home.searchParams.get("person")).toBe(PERSON);
    expect(accountsSurfaceForQuery(undefined, "giro")).toBe("registry");
    expect(accountsSurfaceForQuery("illiquid", "savings")).toBe("registry");
    expect(accountsSurfaceForQuery(undefined, "illiquidVehicle")).toBe(
      "illiquid",
    );
    expect(accountsSurfaceForQuery("illiquid", null)).toBe("illiquid");
    expect(
      accountsHrefWithoutSlice("?view=illiquid&slice=illiquidHome&person=me"),
    ).toBe("/accounts?view=illiquid&person=me");
    expect(accountsHrefWithoutSlice("?slice=giro")).toBe("/accounts");
  });

  it("keeps a savings row out of the checking slice", () => {
    const checking = {
      accountType: "bank_cash",
      aisRemoteKind: "cash",
    };
    const savings = {
      accountType: "bank_cash",
      aisRemoteKind: "savings",
    };
    const wallet = {
      accountType: "bank_cash",
      aisRemoteKind: "cash",
      isPortemonnaie: true,
    };
    expect(accountMatchesAccountsSlice(checking, "giro")).toBe(true);
    expect(accountMatchesAccountsSlice(savings, "giro")).toBe(false);
    expect(accountMatchesAccountsSlice(savings, "savings")).toBe(true);
    expect(accountMatchesAccountsSlice(wallet, "giro")).toBe(false);
    expect(accountMatchesAccountsSlice(wallet, "cashOnHand")).toBe(true);
    const manualGiro = { accountType: "bank_cash" };
    expect(accountMatchesAccountsSlice(manualGiro, "cashOnHand")).toBe(true);
    expect(
      accountMatchesAccountsSlice(manualGiro, "giro", {
        designatedPortemonnaie: true,
      }),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice(manualGiro, "cashOnHand", {
        designatedPortemonnaie: true,
      }),
    ).toBe(false);
    expect(
      accountMatchesAccountsSlice(wallet, "cashOnHand", {
        designatedPortemonnaie: true,
      }),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice({ accountType: "credit_card" }, "card"),
    ).toBe(true);
    expect(accountMatchesAccountsSlice({ accountType: "loan" }, "card")).toBe(
      false,
    );
    expect(
      accountMatchesAccountsSlice({ accountType: "btc_exchange" }, "bitcoin"),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice(
        { accountType: "valuable", illiquidMeta: { itemKind: "misc" } },
        "illiquidMisc",
      ),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice(
        { accountType: "valuable", illiquidMeta: { itemKind: "misc" } },
        "illiquidValuable",
      ),
    ).toBe(false);
    expect(
      accountMatchesAccountsSlice({ accountType: "home" }, "illiquidHome"),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice({ accountType: "home" }, "illiquid"),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice({ accountType: "vehicle" }, "illiquid"),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice({ accountType: "valuable" }, "illiquid"),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice({ accountType: "receivable" }, "receivable"),
    ).toBe(true);
    expect(
      accountMatchesAccountsSlice({ accountType: "receivable" }, "giro"),
    ).toBe(false);
  });
});

describe("?account= deep link (2026-12-22)", () => {
  it("reads the account to open", () => {
    expect(accountsDeepLinkAccountId("?slice=loan&account=acc-1")).toBe(
      "acc-1",
    );
    expect(accountsDeepLinkAccountId("slice=loan")).toBeNull();
    expect(accountsDeepLinkAccountId("account=%20")).toBeNull();
    expect(accountsDeepLinkAccountId(null)).toBeNull();
  });

  it("drops only the account once it is open", () => {
    expect(
      accountsHrefWithoutDeepLink(
        "/accounts",
        "?slice=loan&account=acc-1&person=me",
      ),
    ).toBe("/accounts?slice=loan&person=me");
    expect(accountsHrefWithoutDeepLink("/accounts", "account=acc-1")).toBe(
      "/accounts",
    );
  });
});

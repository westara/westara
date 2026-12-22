import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FLEET_SLEEVE_VIEW_COOKIE,
  fleetOpeningViewRedirectQuery,
  fleetPageSearchQuery,
  fleetSleeveViewCookieAssignment,
  resolveFleetOpeningView,
  writeFleetSleeveViewPreference,
} from "@/lib/captain/fleet/fleet-sleeve-preference-shared";

describe("resolveFleetOpeningView", () => {
  it("opens Anlagen when the captain has not chosen a sleeve", () => {
    expect(resolveFleetOpeningView({ search: "" })).toBe("equities");
    expect(resolveFleetOpeningView({ search: "person=me", stored: null })).toBe(
      "equities",
    );
  });

  it("keeps the sleeve the captain chose before", () => {
    expect(resolveFleetOpeningView({ search: "", stored: "cash" })).toBe(
      "cash",
    );
    expect(resolveFleetOpeningView({ search: "", stored: "all" })).toBe("all");
    expect(resolveFleetOpeningView({ search: "", stored: "xbt" })).toBe("btc");
    expect(resolveFleetOpeningView({ search: "", stored: "statement" })).toBe(
      "statement",
    );
  });

  it("lets an explicit view, a highlight, and equity filters win", () => {
    expect(
      resolveFleetOpeningView({ search: "view=btc", stored: "equities" }),
    ).toBe("btc");
    expect(
      resolveFleetOpeningView({ search: "highlight=EUR", stored: "equities" }),
    ).toBe("cash");
    expect(
      resolveFleetOpeningView({
        search: "needsFeed=1",
        stored: "cash",
      }),
    ).toBe("equities");
    expect(resolveFleetOpeningView({ search: "metal=1", stored: "btc" })).toBe(
      "equities",
    );
  });

  it("ignores an unknown saved value", () => {
    expect(resolveFleetOpeningView({ search: "", stored: "nope" })).toBe(
      "equities",
    );
  });
});

describe("fleetOpeningViewRedirectQuery", () => {
  it("pins Anlagen onto a bare Holdings URL", () => {
    expect(fleetOpeningViewRedirectQuery("", null)).toBe("view=equities");
    expect(fleetOpeningViewRedirectQuery("person=me", null)).toBe(
      "person=me&view=equities",
    );
  });

  it("pins the saved sleeve, including every table and Fonds", () => {
    expect(fleetOpeningViewRedirectQuery("", "cash")).toBe("view=cash");
    expect(fleetOpeningViewRedirectQuery("accounts=a", "all")).toBe(
      "accounts=a&view=all",
    );
    expect(fleetOpeningViewRedirectQuery("", "statement")).toBe(
      "view=statement",
    );
  });

  it("leaves an explicit sleeve URL alone", () => {
    expect(fleetOpeningViewRedirectQuery("view=btc", "equities")).toBeNull();
    expect(fleetOpeningViewRedirectQuery("view=xbt", "equities")).toBe(
      "view=btc",
    );
    expect(fleetOpeningViewRedirectQuery("view=all", null)).toBeNull();
  });

  it("keeps equity filters and still opens Anlagen", () => {
    expect(fleetOpeningViewRedirectQuery("needsFeed=1", "cash")).toBe(
      "needsFeed=1&view=equities",
    );
    expect(fleetOpeningViewRedirectQuery("highlight=EUR", "equities")).toBe(
      "highlight=EUR&view=cash",
    );
  });

  it("leaves the end-value deep link for the sheet to resolve", () => {
    expect(
      fleetOpeningViewRedirectQuery("statement=1&accountId=depot", "cash"),
    ).toBeNull();
  });
});

describe("fleetPageSearchQuery", () => {
  it("keeps repeated and string params", () => {
    expect(
      fleetPageSearchQuery({
        person: "me",
        accounts: ["a", "b"],
        empty: "",
        missing: undefined,
      }),
    ).toBe("person=me&accounts=a&accounts=b");
  });
});

describe("writeFleetSleeveViewPreference", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("writes the sleeve cookie", () => {
    let jar = "";
    vi.stubGlobal("document", {
      get cookie() {
        return jar;
      },
      set cookie(value: string) {
        jar = value;
      },
    });
    writeFleetSleeveViewPreference("cash");
    expect(jar).toBe(fleetSleeveViewCookieAssignment("cash"));
    expect(jar.startsWith(`${FLEET_SLEEVE_VIEW_COOKIE}=cash`)).toBe(true);
  });
});

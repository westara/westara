/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";

import {
  ACCOUNTS_CREATE_HREF,
  ACCOUNTS_LIST_VIEW_DEFAULT,
  ACCOUNTS_OPEN_CREATE_EVENT,
  ACCOUNTS_ROWS_REFRESH_EVENT,
  accountsRowsForSurface,
  ILLIQUID_HELP_HREF,
  openAccountsCreateFromLink,
  parseAccountsListView,
  parseAccountsSurfaceView,
  resolveAccountsListView,
} from "./accounts-page-shared";

describe("accounts page shared", () => {
  it("uses a stable custom event name for create sheet", () => {
    expect(ACCOUNTS_OPEN_CREATE_EVENT).toBe("captain-accounts-open-create");
  });

  it("uses a stable custom event name for table refresh after panels close", () => {
    expect(ACCOUNTS_ROWS_REFRESH_EVENT).toBe("captain-accounts-rows-refresh");
  });

  it("parses list, by-owner, and by-bank", () => {
    expect(ACCOUNTS_LIST_VIEW_DEFAULT).toBe("owner");
    expect(parseAccountsListView("owner")).toBe("owner");
    expect(parseAccountsListView("list")).toBe("list");
    expect(parseAccountsListView("bank")).toBe("bank");
    expect(parseAccountsListView("nope")).toBeNull();
    expect(parseAccountsListView(null)).toBeNull();
  });

  it("keeps a stored layout only while that segment is offered", () => {
    expect(
      resolveAccountsListView("owner", {
        canGroupByOwner: true,
        canGroupByBank: true,
      }),
    ).toBe("owner");
    expect(
      resolveAccountsListView("bank", {
        canGroupByOwner: true,
        canGroupByBank: true,
      }),
    ).toBe("bank");
    expect(
      resolveAccountsListView("bank", {
        canGroupByOwner: true,
        canGroupByBank: false,
      }),
    ).toBe("list");
    expect(
      resolveAccountsListView("owner", {
        canGroupByOwner: false,
        canGroupByBank: true,
      }),
    ).toBe("list");
    expect(
      resolveAccountsListView("list", {
        canGroupByOwner: true,
        canGroupByBank: true,
      }),
    ).toBe("list");
  });

  it("parses the illiquid surface view", () => {
    expect(parseAccountsSurfaceView("illiquid")).toBe("illiquid");
    expect(parseAccountsSurfaceView("registry")).toBe("registry");
    expect(parseAccountsSurfaceView(undefined)).toBe("registry");
  });

  it("keeps illiquid rows off the accounts registry and lists a given loan", () => {
    const rows = [
      { id: "cash", accountType: "bank_cash" },
      { id: "loan", accountType: "other" },
      { id: "lent", accountType: "receivable" },
      { id: "home", accountType: "home" },
      { id: "car", accountType: "vehicle" },
    ];
    expect(
      accountsRowsForSurface(rows, "registry").map((row) => row.id),
    ).toEqual(["cash", "loan", "lent"]);
    expect(
      accountsRowsForSurface(rows, "illiquid").map((row) => row.id),
    ).toEqual(["home", "car"]);
  });

  it("opens the form once from a link and keeps the rest of the address", () => {
    const open = vi.fn();
    window.addEventListener(ACCOUNTS_OPEN_CREATE_EVENT, open);
    window.history.replaceState(null, "", `${ACCOUNTS_CREATE_HREF}&view=list`);
    openAccountsCreateFromLink();
    openAccountsCreateFromLink();
    expect(open).toHaveBeenCalledTimes(1);
    expect(window.location.pathname + window.location.search).toBe(
      "/accounts?view=list",
    );
    window.removeEventListener(ACCOUNTS_OPEN_CREATE_EVENT, open);
  });

  it("deep-links Help to how illiquid assets work", () => {
    expect(ILLIQUID_HELP_HREF).toBe("/help?item=accounts-illiquid");
  });
});

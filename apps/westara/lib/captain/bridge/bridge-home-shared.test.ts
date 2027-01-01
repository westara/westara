import { describe, expect, it } from "vitest";

import {
  bridgeDashboardsForFocus,
  bridgeHomeHref,
  bridgeHomeLinkHref,
  bridgeLoadingDashboard,
  hasBothBridgeDashboards,
  parseBridgeHomeChoice,
  readBridgeHomeChoiceFromCookie,
  readBridgeHomeCookies,
  resolveBridgeHome,
} from "./bridge-home-shared";

describe("resolveBridgeHome", () => {
  it("one home per single focus, else pin, last, Vermögen", () => {
    expect(resolveBridgeHome({ focus: "household", pinned: "wealth" })).toBe(
      "household",
    );
    expect(resolveBridgeHome({ focus: "portfolio", last: "household" })).toBe(
      "wealth",
    );
    expect(resolveBridgeHome({ focus: "unified" })).toBe("wealth");
    expect(resolveBridgeHome({ focus: "unified", last: "household" })).toBe(
      "household",
    );
    expect(
      resolveBridgeHome({
        focus: "unified",
        pinned: "wealth",
        last: "household",
      }),
    ).toBe("wealth");
    // „last“ as a pin means no pin; junk reads as nothing.
    expect(
      resolveBridgeHome({ focus: "unified", pinned: "last", last: "x" }),
    ).toBe("wealth");
  });

  it("a single focus has its own dashboard only", () => {
    expect(bridgeDashboardsForFocus("portfolio")).toEqual(["wealth"]);
    expect(bridgeDashboardsForFocus("household")).toEqual(["household"]);
    expect(bridgeDashboardsForFocus("unified")).toEqual([
      "wealth",
      "household",
    ]);
    // Startseite and the phone switch have something to choose in „Alles“.
    expect(hasBothBridgeDashboards("unified")).toBe(true);
    expect(hasBothBridgeDashboards("household")).toBe(false);
    expect(hasBothBridgeDashboards("portfolio")).toBe(false);
  });
});

describe("bridgeHomeHref", () => {
  it("keeps every query value", () => {
    expect(bridgeHomeHref("household", {})).toBe("/bridge/household");
    expect(
      bridgeHomeHref("wealth", {
        person: "a b",
        tag: ["1", "2"],
        x: undefined,
      }),
    ).toBe("/bridge/wealth?person=a+b&tag=1&tag=2");
  });
});

describe("start page cookie", () => {
  it("reads the pin from document.cookie", () => {
    expect(readBridgeHomeChoiceFromCookie("")).toBe("last");
    expect(
      readBridgeHomeChoiceFromCookie("a=1; captain_bridge_home=household"),
    ).toBe("household");
    expect(readBridgeHomeChoiceFromCookie("captain_bridge_home=nope")).toBe(
      "last",
    );
    expect(parseBridgeHomeChoice("wealth")).toBe("wealth");
  });
});

describe("Übersicht links skip the /bridge hop (2026-12-22)", () => {
  const pin = "captain_bridge_home";
  const last = "captain_bridge_last";

  it("reads both device cookies", () => {
    expect(
      readBridgeHomeCookies(`a=1; ${pin}=household; ${last}=wealth`),
    ).toEqual({ pinned: "household", last: "wealth" });
    expect(readBridgeHomeCookies(null)).toEqual({ pinned: null, last: null });
    // A broken escape reads as no cookie, not a crash in the tab bar.
    expect(readBridgeHomeCookies(`${last}=%E0%A4%A`)).toEqual({
      pinned: null,
      last: null,
    });
  });

  it("opens what /bridge would open for the same cookies", () => {
    const cases = [
      { cookie: "", want: "/bridge/wealth" },
      { cookie: `${last}=household`, want: "/bridge/household" },
      { cookie: `${last}=household; ${pin}=wealth`, want: "/bridge/wealth" },
      { cookie: `${pin}=last; ${last}=household`, want: "/bridge/household" },
    ];
    for (const { cookie, want } of cases) {
      expect(bridgeHomeLinkHref({ focus: "unified", cookie }), cookie).toBe(
        want,
      );
      const resolved = resolveBridgeHome({
        focus: "unified",
        ...readBridgeHomeCookies(cookie),
      });
      expect(want).toBe(bridgeHomeHref(resolved, {}));
    }
  });

  it("keeps ?person= and a focus with one dashboard ignores the cookies", () => {
    expect(
      bridgeHomeLinkHref({
        focus: "unified",
        cookie: `${last}=household`,
        person: "a b",
      }),
    ).toBe("/bridge/household?person=a+b");
    expect(
      bridgeHomeLinkHref({ focus: "household", cookie: `${pin}=wealth` }),
    ).toBe("/bridge/household");
    expect(
      bridgeHomeLinkHref({
        focus: "portfolio",
        cookie: `${last}=household`,
        person: "me",
      }),
    ).toBe("/bridge/wealth?person=me");
  });

  it("server render: `/bridge` while the device choice cannot be read", () => {
    expect(bridgeHomeLinkHref({ focus: "unified", cookie: null })).toBe(
      "/bridge",
    );
    expect(
      bridgeHomeLinkHref({ focus: "unified", cookie: null, person: "me" }),
    ).toBe("/bridge?person=me");
    // One dashboard in this focus: no device choice to wait for.
    expect(bridgeHomeLinkHref({ focus: "household", cookie: null })).toBe(
      "/bridge/household",
    );
    expect(bridgeHomeLinkHref({ focus: "portfolio", cookie: null })).toBe(
      "/bridge/wealth",
    );
  });
});

describe("bridgeLoadingDashboard", () => {
  it("draws the dashboard in the address", () => {
    for (const focus of ["unified", "household"] as const) {
      expect(
        bridgeLoadingDashboard({
          pathname: "/bridge/household",
          focus,
          cookie: "captain_bridge_home=wealth",
        }),
      ).toBe("household");
    }
    expect(
      bridgeLoadingDashboard({
        pathname: "/bridge/wealth",
        focus: "household",
        cookie: null,
      }),
    ).toBe("household");
  });

  it("on /bridge, draws the one it is about to open", () => {
    expect(
      bridgeLoadingDashboard({
        pathname: "/bridge",
        focus: "unified",
        cookie: "captain_bridge_last=household",
      }),
    ).toBe("household");
    expect(
      bridgeLoadingDashboard({
        pathname: "/bridge",
        focus: "unified",
        cookie: null,
      }),
    ).toBe("wealth");
    expect(
      bridgeLoadingDashboard({
        pathname: "/bridge",
        focus: "household",
        cookie: null,
      }),
    ).toBe("household");
  });

  it("Haushalt in portfolio focus draws Vermögen, where the page sends it", () => {
    expect(
      bridgeLoadingDashboard({
        pathname: "/bridge/household",
        focus: "portfolio",
        cookie: null,
      }),
    ).toBe("wealth");
  });
});

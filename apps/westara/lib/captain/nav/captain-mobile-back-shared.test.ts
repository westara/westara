import { afterEach, describe, expect, it } from "vitest";
import {
  canPopCaptainMobileHistory,
  captainMobileLocationKey,
  rememberCaptainMobileLocation,
  resetCaptainMobileHistory,
  resolveCaptainMobileBackAction,
} from "@/lib/captain/nav/captain-mobile-back-shared";

afterEach(() => {
  resetCaptainMobileHistory();
});

describe("captainMobileLocationKey", () => {
  it("strips trailing slashes and keeps search", () => {
    expect(captainMobileLocationKey("/budget/")).toBe("/budget");
    expect(captainMobileLocationKey("/accounts", "view=illiquid")).toBe(
      "/accounts?view=illiquid",
    );
    expect(captainMobileLocationKey("/accounts", "?view=illiquid")).toBe(
      "/accounts?view=illiquid",
    );
  });
});

describe("captain mobile back history", () => {
  it("cannot pop on the first location (deep link / cold start)", () => {
    rememberCaptainMobileLocation("/budget");
    expect(canPopCaptainMobileHistory()).toBe(false);
    expect(resolveCaptainMobileBackAction()).toBe("home");
  });

  it("pops after an in-app push", () => {
    rememberCaptainMobileLocation("/bridge");
    rememberCaptainMobileLocation("/budget");
    expect(resolveCaptainMobileBackAction()).toBe("back");
  });

  it("ignores a repeat of the current location", () => {
    rememberCaptainMobileLocation("/bridge");
    rememberCaptainMobileLocation("/budget");
    rememberCaptainMobileLocation("/budget");
    expect(canPopCaptainMobileHistory()).toBe(true);
  });

  it("treats return to the previous key as a pop", () => {
    rememberCaptainMobileLocation("/bridge");
    rememberCaptainMobileLocation("/budget");
    rememberCaptainMobileLocation("/budget/rules");
    rememberCaptainMobileLocation("/budget");
    expect(resolveCaptainMobileBackAction()).toBe("back");
    rememberCaptainMobileLocation("/bridge");
    expect(resolveCaptainMobileBackAction()).toBe("home");
  });
});

import { describe, expect, it } from "vitest";
import {
  ibkrFlexRedirectDecision,
  isPinnedIbkrFlexUrl,
} from "@/lib/captain/ibkr-connect/ibkr-flex-url-shared";

const PINNED =
  "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement?t=SECRET&q=1&v=3";

describe("ibkr flex url pin", () => {
  it("accepts ndcdyn Flex paths and rejects gdcdyn / other hosts", () => {
    expect(isPinnedIbkrFlexUrl(PINNED)).toBe(true);
    expect(
      isPinnedIbkrFlexUrl(
        "https://gdcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement?t=SECRET",
      ),
    ).toBe(false);
    expect(isPinnedIbkrFlexUrl("https://evil.example/FlexWebService")).toBe(
      false,
    );
  });

  it("does not follow a 302 off ndcdyn", () => {
    expect(
      ibkrFlexRedirectDecision({
        requestUrl: PINNED,
        status: 302,
        location:
          "https://gdcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement?t=SECRET",
      }),
    ).toEqual({ kind: "reject" });
    expect(
      ibkrFlexRedirectDecision({
        requestUrl: PINNED,
        status: 302,
        location: "https://evil.example/?t=SECRET",
      }),
    ).toEqual({ kind: "reject" });
  });

  it("follows a relative 302 that stays on ndcdyn Flex", () => {
    const next = ibkrFlexRedirectDecision({
      requestUrl: PINNED,
      status: 302,
      location: "/AccountManagement/FlexWebService/GetStatement?t=SECRET&q=2",
    });
    expect(next.kind).toBe("follow");
    if (next.kind === "follow") {
      expect(isPinnedIbkrFlexUrl(next.url)).toBe(true);
    }
  });
});

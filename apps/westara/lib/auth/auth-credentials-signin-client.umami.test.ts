import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-auth/react", () => ({ getSession: vi.fn() }));

import { navigateAfterCredentialsSignIn } from "@/lib/auth/auth-credentials-signin-client";

function stubWindow(umami?: { track: ReturnType<typeof vi.fn> }) {
  const assign = vi.fn();
  vi.stubGlobal("window", { umami, location: { assign } });
  return assign;
}

describe("login Umami event", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends `login` once, name only, before navigating after a verified sign-in", () => {
    const umami = { track: vi.fn() };
    const assign = stubWindow(umami);
    navigateAfterCredentialsSignIn("/overview");
    expect(umami.track).toHaveBeenCalledTimes(1);
    expect(umami.track.mock.calls[0]).toEqual(["login"]);
    expect(assign).toHaveBeenCalledWith("/overview");
  });

  it("still navigates when Umami is absent or throws", () => {
    const assignAbsent = stubWindow(undefined);
    expect(() => navigateAfterCredentialsSignIn("/overview")).not.toThrow();
    expect(assignAbsent).toHaveBeenCalledWith("/overview");

    const umami = {
      track: vi.fn(() => {
        throw new Error("blocked");
      }),
    };
    const assignThrows = stubWindow(umami);
    expect(() => navigateAfterCredentialsSignIn("/overview")).not.toThrow();
    expect(assignThrows).toHaveBeenCalledWith("/overview");
  });
});

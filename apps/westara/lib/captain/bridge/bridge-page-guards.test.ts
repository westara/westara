import { beforeEach, describe, expect, it, vi } from "vitest";

import { STALE_CAPTAIN_SESSION_PATH } from "@/lib/auth/captain-session-shared";

const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
vi.mock("next/navigation", () => ({ redirect }));

const { observe, redirectOnMissingProfile } = await import(
  "./bridge-page-guards"
);

describe("bridge page guards", () => {
  beforeEach(() => {
    redirect.mockClear();
  });

  it("sends a missing profile to the cookie-clearing route", async () => {
    await expect(
      redirectOnMissingProfile(new Error("PROFILE_NOT_FOUND")),
    ).rejects.toThrow(`NEXT_REDIRECT:${STALE_CAPTAIN_SESSION_PATH}`);
    expect(redirect).toHaveBeenCalledWith(STALE_CAPTAIN_SESSION_PATH);
  });

  it("rethrows other errors unchanged", async () => {
    const err = new Error("boom");
    await expect(redirectOnMissingProfile(err)).rejects.toThrow(err);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("observes rejections without swallowing them", async () => {
    const p = Promise.reject(new Error("x"));
    observe(p);
    await expect(p).rejects.toThrow("x");
  });
});

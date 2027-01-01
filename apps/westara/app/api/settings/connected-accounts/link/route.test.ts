import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ signInAt: 0 as number | undefined }));
const setIntent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: async () => "user-1",
  getSession: async () => session,
}));
vi.mock("@/lib/auth/connected-accounts", () => ({
  setOauthLinkIntentCookie: setIntent,
  clearOauthLinkIntentCookie: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

import { POST } from "./route";

const connect = (provider: string) =>
  POST(
    new Request("https://westara.test/api/settings/connected-accounts/link", {
      method: "POST",
      body: JSON.stringify({ provider }),
    }),
  );

describe("POST /api/settings/connected-accounts/link", () => {
  beforeEach(() => setIntent.mockReset());

  it("starts after a recent sign-in", async () => {
    session.signInAt = Date.now() - 60_000;
    expect((await connect("apple")).status).toBe(200);
    expect(setIntent).toHaveBeenCalledWith({
      userId: "user-1",
      sid: undefined,
      provider: "apple",
    });
  });

  it.each([Date.now() - 16 * 60_000, undefined])(
    "adds no new way in from an old session (%s)",
    async (signInAt) => {
      session.signInAt = signInAt;
      const res = await connect("google");
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("RECENT_SIGN_IN_REQUIRED");
      expect(setIntent).not.toHaveBeenCalled();
    },
  );
});

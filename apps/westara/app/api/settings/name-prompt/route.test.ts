import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getApiUserId: vi.fn(),
  dismissWhatsNewRelease: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getApiUserId: mocks.getApiUserId }));
vi.mock("@/lib/captain/profile/name-prompt", () => ({
  NAME_PROMPT_NOTICE_ID: "name-prompt",
}));
vi.mock("@/lib/captain/whats-new/whats-new-service", () => ({
  dismissWhatsNewRelease: mocks.dismissWhatsNewRelease,
}));

const { DELETE } = await import("@/app/api/settings/name-prompt/route");
const request = () =>
  new Request("https://app.example.com/api/settings/name-prompt", {
    method: "DELETE",
  });

beforeEach(() => vi.clearAllMocks());

describe("DELETE /api/settings/name-prompt", () => {
  it("keeps the no for the signed-in person", async () => {
    mocks.getApiUserId.mockResolvedValue("u1");
    expect((await DELETE(request())).status).toBe(200);
    expect(mocks.dismissWhatsNewRelease).toHaveBeenCalledWith({
      userId: "u1",
      releaseId: "name-prompt",
    });
  });

  it("needs a session", async () => {
    mocks.getApiUserId.mockResolvedValue(null);
    expect((await DELETE(request())).status).toBe(401);
    expect(mocks.dismissWhatsNewRelease).not.toHaveBeenCalled();
  });
});

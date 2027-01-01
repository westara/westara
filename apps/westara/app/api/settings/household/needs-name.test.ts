import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  needsName: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getApiUserId: async () => "u1" }));
vi.mock("@/lib/captain/profile/name-prompt", () => ({
  captainNeedsName: mocks.needsName,
}));
vi.mock("@/lib/household/overview", () => ({
  getHouseholdOverview: mocks.overview,
  updateHouseholdName: vi.fn(),
}));
vi.mock("@/lib/household/member-actions", () => ({ deleteHousehold: vi.fn() }));

const { GET } = await import("@/app/api/settings/household/route");
const read = async () =>
  (await GET(new Request("https://app.example.com/api"))).json();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.overview.mockResolvedValue({ canInvite: true });
  mocks.needsName.mockResolvedValue(true);
});

describe("GET /api/settings/household", () => {
  it("says whether the invite form should ask for a name", async () => {
    expect((await read()).needsName).toBe(true);
    mocks.needsName.mockResolvedValue(false);
    expect((await read()).needsName).toBe(false);
  });

  it("does not ask someone who cannot invite", async () => {
    mocks.overview.mockResolvedValue({ canInvite: false });
    expect((await read()).needsName).toBe(false);
    expect(mocks.needsName).not.toHaveBeenCalled();
  });

  it("still opens the page when the name cannot be read", async () => {
    mocks.needsName.mockRejectedValue(new Error("offline"));
    expect((await read()).needsName).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const isSovereignMock = vi.fn<() => boolean>();
const getApiUserIdMock = vi.fn<() => Promise<string | null>>();
const getSupportPanelSnapshotMock = vi.fn();

vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => isSovereignMock(),
}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserIdMock(),
}));

vi.mock("@/lib/billing/donations", () => ({
  getSupportPanelSnapshot: (...args: unknown[]) =>
    getSupportPanelSnapshotMock(...args),
}));

import { GET } from "./route";

describe("GET /api/billing/support", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 404 in SaaS mode without checking auth or loading snapshot", async () => {
    isSovereignMock.mockReturnValue(false);

    const res = await GET();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not available" });
    expect(getApiUserIdMock).not.toHaveBeenCalled();
    expect(getSupportPanelSnapshotMock).not.toHaveBeenCalled();
  });

  it("returns 401 in sovereign mode when unauthenticated", async () => {
    isSovereignMock.mockReturnValue(true);
    getApiUserIdMock.mockResolvedValue(null);

    const res = await GET();
    expect(res.status).toBe(401);
    expect(getSupportPanelSnapshotMock).not.toHaveBeenCalled();
  });

  it("returns 404 in sovereign mode when no household snapshot exists", async () => {
    isSovereignMock.mockReturnValue(true);
    getApiUserIdMock.mockResolvedValue("user-1");
    getSupportPanelSnapshotMock.mockResolvedValue(null);

    const res = await GET();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No household found." });
  });

  it("returns 200 with snapshot in sovereign mode when authenticated", async () => {
    isSovereignMock.mockReturnValue(true);
    getApiUserIdMock.mockResolvedValue("user-1");
    const fakeSnapshot = {
      hasCryptoDonations: false,
      donationsAvailable: false,
    };
    getSupportPanelSnapshotMock.mockResolvedValue(fakeSnapshot);

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, snapshot: fakeSnapshot });
  });
});

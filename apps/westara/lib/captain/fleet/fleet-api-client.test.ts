import { beforeEach, describe, expect, it, vi } from "vitest";

const captainFetchJson = vi.fn();

vi.mock("@/lib/api/captain-fetch-shared", () => ({
  captainFetchJson: (...args: unknown[]) => captainFetchJson(...args),
}));

vi.mock("@/lib/household/ledger-scope-shared", () => ({
  withHouseholdPersonQuery: (path: string) => path,
}));

describe("postFleetRebuild", () => {
  beforeEach(() => {
    captainFetchJson.mockReset();
    captainFetchJson.mockResolvedValue({ ok: true });
  });

  it("sends dryRun:false so the UI Rebuild button writes holdings", async () => {
    const { postFleetRebuild } = await import(
      "@/lib/captain/fleet/fleet-api-client"
    );
    await postFleetRebuild();
    expect(captainFetchJson).toHaveBeenCalledWith(
      "/api/fleet/rebuild",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ backfill: true, dryRun: false }),
      }),
    );
  });

  it("allows an explicit dry-run probe from the client", async () => {
    const { postFleetRebuild } = await import(
      "@/lib/captain/fleet/fleet-api-client"
    );
    await postFleetRebuild({ backfill: false, dryRun: true });
    expect(captainFetchJson).toHaveBeenCalledWith(
      "/api/fleet/rebuild",
      expect.objectContaining({
        body: JSON.stringify({ backfill: false, dryRun: true }),
      }),
    );
  });
});

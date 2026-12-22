import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { readWestaraAppXaiTeamExpectedId } from "@/lib/ops/xai-platform-team-expected";

describe("readWestaraAppXaiTeamExpectedId", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads trimmed XAI_WESTARA_APP_TEAM_ID", () => {
    vi.stubEnv(
      "XAI_WESTARA_APP_TEAM_ID",
      "  00000000-0000-4000-8000-000000000000  ",
    );
    expect(readWestaraAppXaiTeamExpectedId()).toBe(
      "00000000-0000-4000-8000-000000000000",
    );
  });

  it("returns null when unset", () => {
    vi.stubEnv("XAI_WESTARA_APP_TEAM_ID", "");
    expect(readWestaraAppXaiTeamExpectedId()).toBeNull();
  });
});

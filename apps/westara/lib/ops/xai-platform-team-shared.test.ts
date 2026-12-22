import { describe, expect, it } from "vitest";

import {
  assertNoXaiSecretsInPayload,
  buildOpsXaiPlatformTeamSnapshot,
  evaluateXaiPlatformTeamAssertion,
  xaiPlatformTeamStatusDetail,
  xaiPlatformTeamStatusLabel,
  xaiPlatformTeamStatusTone,
} from "@/lib/ops/xai-platform-team-shared";

const TEAM_A = "00000000-0000-4000-8000-000000000000";
const TEAM_B = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("evaluateXaiPlatformTeamAssertion", () => {
  it("returns not_set when XAI_TEAM_ID missing", () => {
    expect(evaluateXaiPlatformTeamAssertion(null, TEAM_A)).toBe("not_set");
    expect(evaluateXaiPlatformTeamAssertion("  ", TEAM_A)).toBe("not_set");
  });

  it("returns expected_unset when expected team env missing", () => {
    expect(evaluateXaiPlatformTeamAssertion(TEAM_A, null)).toBe(
      "expected_unset",
    );
    expect(evaluateXaiPlatformTeamAssertion(TEAM_A, "  ")).toBe(
      "expected_unset",
    );
  });

  it("returns ok when ids match (case-insensitive)", () => {
    expect(evaluateXaiPlatformTeamAssertion(TEAM_A, TEAM_A)).toBe("ok");
    expect(
      evaluateXaiPlatformTeamAssertion(
        TEAM_A.toUpperCase(),
        TEAM_A.toLowerCase(),
      ),
    ).toBe("ok");
  });

  it("returns mismatch when ids differ", () => {
    expect(evaluateXaiPlatformTeamAssertion(TEAM_B, TEAM_A)).toBe("mismatch");
  });
});

describe("xai platform team status copy", () => {
  it("uses a green tone and a match line only when ids agree", () => {
    expect(xaiPlatformTeamStatusTone("ok")).toBe("ok");
    expect(xaiPlatformTeamStatusLabel("ok")).toBe("OK");
    expect(xaiPlatformTeamStatusDetail("ok")).toBe(
      "XAI_TEAM_ID matches XAI_WESTARA_APP_TEAM_ID.",
    );
    expect(xaiPlatformTeamStatusTone("mismatch")).toBe("error");
    expect(xaiPlatformTeamStatusTone("expected_unset")).toBe("warn");
    expect(xaiPlatformTeamStatusLabel("expected_unset")).toBe("EXPECTED UNSET");
    expect(xaiPlatformTeamStatusDetail("expected_unset")).not.toMatch(
      /[0-9a-f]{8}-/i,
    );
  });
});

describe("buildOpsXaiPlatformTeamSnapshot", () => {
  it("never includes raw team ids", () => {
    const snap = buildOpsXaiPlatformTeamSnapshot({
      configuredTeamId: TEAM_A,
      expectedTeamId: TEAM_A,
    });
    expect(snap.status).toBe("ok");
    assertNoXaiSecretsInPayload(snap);
    expect(JSON.stringify(snap)).not.toContain(TEAM_A);
  });
});

describe("assertNoXaiSecretsInPayload", () => {
  it("rejects xai- key material in JSON", () => {
    expect(() =>
      assertNoXaiSecretsInPayload({ note: "xai-deadbeefcafebabe" }),
    ).toThrow(/leaked/i);
  });
});

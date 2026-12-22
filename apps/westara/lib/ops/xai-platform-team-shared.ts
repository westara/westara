/**
 * Ops: assert production `XAI_TEAM_ID` matches the Westara App team (server env).
 * Never expose API keys or team ids in API responses — status only.
 */

export type XaiPlatformTeamAssertionStatus =
  | "ok"
  | "mismatch"
  | "not_set"
  | "expected_unset";

export function evaluateXaiPlatformTeamAssertion(
  configuredTeamId: string | null | undefined,
  expectedTeamId: string | null | undefined,
): XaiPlatformTeamAssertionStatus {
  const configured = configuredTeamId?.trim();
  if (!configured) return "not_set";
  const expected = expectedTeamId?.trim();
  if (!expected) return "expected_unset";
  return configured.toLowerCase() === expected.toLowerCase()
    ? "ok"
    : "mismatch";
}

export type OpsXaiPlatformTeamSnapshot = {
  status: XaiPlatformTeamAssertionStatus;
  expectedTeamConfigured: boolean;
};

export function buildOpsXaiPlatformTeamSnapshot(input: {
  configuredTeamId: string | null | undefined;
  expectedTeamId: string | null | undefined;
}): OpsXaiPlatformTeamSnapshot {
  const expected = input.expectedTeamId?.trim() ?? "";
  return {
    status: evaluateXaiPlatformTeamAssertion(
      input.configuredTeamId,
      expected || null,
    ),
    expectedTeamConfigured: Boolean(expected),
  };
}

export type XaiPlatformTeamStatusTone = "ok" | "warn" | "error";

export function xaiPlatformTeamStatusTone(
  status: XaiPlatformTeamAssertionStatus,
): XaiPlatformTeamStatusTone {
  if (status === "ok") return "ok";
  if (status === "mismatch") return "error";
  return "warn";
}

export function xaiPlatformTeamStatusLabel(
  status: XaiPlatformTeamAssertionStatus,
): string {
  switch (status) {
    case "ok":
      return "OK";
    case "mismatch":
      return "MISMATCH";
    case "not_set":
      return "NOT SET";
    case "expected_unset":
      return "EXPECTED UNSET";
    default:
      return status;
  }
}

/** Operator copy. Never include team ids. */
export function xaiPlatformTeamStatusDetail(
  status: XaiPlatformTeamAssertionStatus,
): string {
  switch (status) {
    case "ok":
      return "XAI_TEAM_ID matches XAI_WESTARA_APP_TEAM_ID.";
    case "mismatch":
      return "XAI_TEAM_ID and XAI_WESTARA_APP_TEAM_ID differ.";
    case "not_set":
      return "Set XAI_TEAM_ID to the Westara App team id.";
    case "expected_unset":
      return "Set XAI_WESTARA_APP_TEAM_ID to the same value as XAI_TEAM_ID.";
    default:
      return status;
  }
}

/** Redact secrets from JSON bodies before tests / logging. */
export function assertNoXaiSecretsInPayload(payload: unknown): void {
  const text = JSON.stringify(payload);
  if (/xai-[a-zA-Z0-9]{10,}/.test(text)) {
    throw new Error("xAI API key leaked into ops payload");
  }
  if (/Bearer\s+xai-/i.test(text)) {
    throw new Error("Bearer xAI key leaked into ops payload");
  }
}

import "server-only";

import { readWestaraAppXaiTeamExpectedId } from "@/lib/ops/xai-platform-team-expected";
import { buildOpsXaiPlatformTeamSnapshot } from "@/lib/ops/xai-platform-team-shared";

export function buildOpsXaiPlatformTeamCheck() {
  const configured = process.env.XAI_TEAM_ID?.trim() ?? null;
  const expected = readWestaraAppXaiTeamExpectedId();
  return buildOpsXaiPlatformTeamSnapshot({
    configuredTeamId: configured,
    expectedTeamId: expected,
  });
}

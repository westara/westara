import "server-only";

/** Expected Westara App xAI team UUID for Ops assertion — never expose to the client. */
export function readWestaraAppXaiTeamExpectedId(): string | null {
  const fromEnv = process.env.XAI_WESTARA_APP_TEAM_ID?.trim();
  return fromEnv || null;
}

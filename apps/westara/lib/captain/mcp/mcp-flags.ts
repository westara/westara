import "server-only";

import { policyMcpConnectorEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

/**
 * MCP connector feature flags.
 *
 * The connector ships dark. `MCP_CONNECTOR_ENABLED` is the deploy hard-off;
 * the Ops platform flag is the soft pause. The effective state is the
 * harder of the two: the env flag can only turn the connector off.
 *
 * The flag gates every MCP endpoint, the consent screen and the Settings
 * page, so a disabled connector leaves no surface behind.
 *
 * A static bearer (`MCP_CONNECTOR_STATIC_BEARER_ENABLED`, default false) is
 * a smoke-test fallback on top of this flag. It does not turn the connector
 * on by itself. Issue and revoke: `mcp-static-bearer-shared.ts`.
 */

/** Parse a boolean-ish env flag. Default is off. */
export function parseMcpEnabled(raw: string | null | undefined): boolean {
  if (raw == null) return false;
  const value = raw.trim().toLowerCase();
  if (!value) return false;
  return value === "true" || value === "1" || value === "yes";
}

/**
 * True when the MCP connector is switched on for this deployment.
 *
 * Env hard-off wins over the Ops soft pause, so a bad deploy can always be
 * stopped without a database round trip. With the env on, this loads the
 * pause first: a fresh server has not read it yet.
 */
export async function isMcpConnectorEnabled(): Promise<boolean> {
  if (!parseMcpEnabled(process.env.MCP_CONNECTOR_ENABLED)) return false;
  return withPlatformPolicy(() => policyMcpConnectorEnabled());
}

/**
 * True when BANKSapi rows are blocked from the connector.
 *
 * The block is on by default and only lifts with an explicit env flag
 * (`MCP_BLOCK_BANKSAPI=false`).
 */
export function isMcpBanksapiBlockEnabled(): boolean {
  const raw = process.env.MCP_BLOCK_BANKSAPI;
  if (raw == null) return true;
  const value = raw.trim().toLowerCase();
  if (!value) return true;
  return value !== "false";
}

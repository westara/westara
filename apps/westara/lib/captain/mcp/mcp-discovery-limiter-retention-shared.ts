/**
 * Anonymous MCP discovery limiter rows (`audit_log`, scope `mcp_discovery_ip`).
 * The limiter only reads the last 60 seconds. Rows older than the retention
 * window are bookkeeping and can be deleted.
 */

export const MCP_DISCOVERY_LIMITER_RETENTION_DAYS = 7;

export const MCP_DISCOVERY_LIMITER_ACTION = "auth_attempt";

/** Literal prefix. Underscores are not wildcards. */
export const MCP_DISCOVERY_LIMITER_KEY_PREFIX = "mcp_discovery_ip:";

export const MCP_DISCOVERY_PURGE_BATCH = 1000;

/** Time budget in the purge loop is the run bound. This only stops a runaway. */
export const MCP_DISCOVERY_PURGE_MAX_BATCHES = 200;

const RETENTION_MS = MCP_DISCOVERY_LIMITER_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/** Instant before which a discovery-limiter row may be deleted. */
export function mcpDiscoveryLimiterCutoff(now: Date): Date {
  return new Date(now.getTime() - RETENTION_MS);
}

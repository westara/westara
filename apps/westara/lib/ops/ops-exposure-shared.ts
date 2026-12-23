import { resolveDeploymentModeFromEnv } from "@/lib/deployment/mode-shared";
import {
  isClientIpInOpsAllowlist,
  parseOpsIpAllowlist,
} from "@/lib/ops/ops-ip-allowlist-shared";

/** Env keys that decide whether `/ops` and `/api/ops/*` are reachable. */
export type OpsExposureEnv = {
  NODE_ENV?: string | undefined;
  DEPLOYMENT_MODE?: string | undefined;
  SOVEREIGN_MODE?: string | undefined;
  OPS_ENABLED?: string | undefined;
  OPS_IP_ALLOWLIST?: string | undefined;
  E2E_SKIP_RATE_LIMITS?: string | undefined;
};

export type OpsExposureVerdict =
  | "allow"
  /** `OPS_ENABLED` is off (default for deployed builds) or sovereign mode is active. */
  | "disabled"
  /** Production without `OPS_IP_ALLOWLIST`: fail closed. */
  | "allowlist_missing"
  /** Client IP is not on `OPS_IP_ALLOWLIST`. */
  | "ip_blocked";

function isLocalOrE2e(env: OpsExposureEnv): boolean {
  return env.NODE_ENV === "development" || env.E2E_SKIP_RATE_LIMITS === "true";
}

function isSovereignEnv(env: OpsExposureEnv): boolean {
  return (
    resolveDeploymentModeFromEnv({
      deploymentMode: env.DEPLOYMENT_MODE,
      sovereignModeFlag: env.SOVEREIGN_MODE,
    }) === "sovereign"
  );
}

/**
 * `OPS_ENABLED=true` turns the ops console on in SaaS mode. Any other value
 * turns it off. Unset: on for local dev and E2E only, so deployed builds (and
 * forks) ship with ops off until the operator opts in.
 * In sovereign mode (`DEPLOYMENT_MODE=sovereign`), ops is hard-disabled.
 */
export function isOpsEnabled(env: OpsExposureEnv): boolean {
  if (isSovereignEnv(env)) return false;
  const raw = env.OPS_ENABLED?.trim();
  if (raw) return raw === "true";
  return isLocalOrE2e(env);
}

/**
 * Network gate for ops surface paths, before auth. Anything but "allow" is a
 * 404. Sovereign mode is always disabled. Local dev and E2E skip the IP
 * allowlist; production requires one.
 */
export function resolveOpsExposure(
  env: OpsExposureEnv,
  clientIp: string | null | undefined,
): OpsExposureVerdict {
  if (!isOpsEnabled(env)) return "disabled";
  if (isLocalOrE2e(env)) return "allow";

  const allowlist = parseOpsIpAllowlist(env.OPS_IP_ALLOWLIST);
  if (allowlist.length === 0) {
    return env.NODE_ENV === "production" ? "allowlist_missing" : "allow";
  }
  return isClientIpInOpsAllowlist(clientIp, allowlist) ? "allow" : "ip_blocked";
}

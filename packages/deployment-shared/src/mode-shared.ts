/** Client-safe deployment mode types and parsers. */

export const DEPLOYMENT_MODES = ["sovereign", "saas"] as const;

export type DeploymentMode = (typeof DEPLOYMENT_MODES)[number];

export const DEFAULT_DEPLOYMENT_MODE: DeploymentMode = "saas";

export function parseDeploymentMode(
  value: string | null | undefined,
): DeploymentMode | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "sovereign" || normalized === "saas") {
    return normalized;
  }
  return null;
}

/** Legacy alias — SOVEREIGN_MODE=true forces sovereign when DEPLOYMENT_MODE is unset. */
export function isSovereignModeFlag(value: string | null | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes";
}

export function resolveDeploymentModeFromEnv(input: {
  deploymentMode?: string | null;
  sovereignModeFlag?: string | null;
}): DeploymentMode {
  const explicit = parseDeploymentMode(input.deploymentMode);
  if (explicit) return explicit;
  if (isSovereignModeFlag(input.sovereignModeFlag)) return "sovereign";
  return DEFAULT_DEPLOYMENT_MODE;
}

export function deploymentModeLabel(mode: DeploymentMode): string {
  return mode === "sovereign" ? "Sovereign (Start9OS)" : "SaaS (Vercel)";
}

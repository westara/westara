import "server-only";

import {
  type DeploymentMode,
  resolveDeploymentModeFromEnv,
} from "@/lib/deployment/mode-shared";

let cachedMode: DeploymentMode | undefined;

export function getDeploymentMode(): DeploymentMode {
  if (!cachedMode) {
    cachedMode = resolveDeploymentModeFromEnv({
      deploymentMode: process.env.DEPLOYMENT_MODE,
      sovereignModeFlag: process.env.SOVEREIGN_MODE,
    });
  }
  return cachedMode;
}

export function isSovereign(): boolean {
  return getDeploymentMode() === "sovereign";
}

export function isSaaS(): boolean {
  return getDeploymentMode() === "saas";
}

/** Test helper — reset cached mode between Vitest cases. */
export function resetDeploymentModeCacheForTests(): void {
  cachedMode = undefined;
}

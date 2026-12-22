import type { DeploymentMode } from "@/lib/deployment/mode-shared";

export type SetupStatus = {
  mode: DeploymentMode;
  needsSetup: boolean;
  registrationEnabled: boolean;
};

export const SOVEREIGN_BANNER_DISMISSED_KEY =
  "captain-sovereign-banner-dismissed";

import {
  type DeploymentMode,
  resolveDeploymentModeFromEnv,
} from "@captain/deployment-shared/mode-shared";

export type TriStateFlag = boolean | undefined;

/** Parse ALLOW_REGISTRATION / REGISTRATION_ENABLED style env values. */
export function parseTriStateEnvFlag(
  value: string | null | undefined,
): TriStateFlag {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  return undefined;
}

/**
 * Default registration policy per deployment mode when no explicit env flag is set.
 * Sovereign: closed in production (owner-controlled first-boot).
 * SaaS: open in production unless explicitly disabled.
 */
export function defaultRegistrationEnabled(
  mode: DeploymentMode,
  nodeEnv: string | undefined,
): boolean {
  if (nodeEnv !== "production") return true;
  return mode === "saas";
}

export function resolveRegistrationEnabled(input: {
  registrationEnabled?: string | null;
  allowRegistration?: string | null;
  deploymentMode?: string | null;
  sovereignModeFlag?: string | null;
  nodeEnv?: string | null;
}): boolean {
  const explicit =
    parseTriStateEnvFlag(input.registrationEnabled) ??
    parseTriStateEnvFlag(input.allowRegistration);

  if (explicit !== undefined) return explicit;

  const mode = resolveDeploymentModeFromEnv({
    deploymentMode: input.deploymentMode,
    sovereignModeFlag: input.sovereignModeFlag,
  });

  return defaultRegistrationEnabled(mode, input.nodeEnv ?? undefined);
}

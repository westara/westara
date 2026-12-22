import "server-only";

import { getDeploymentXaiModelId } from "@/lib/captain/ai/ai-assistant";
import { XAI_DEFAULT_MODEL_ID } from "@/lib/captain/integrations/xai-integration-shared";
import { isSaaS } from "@/lib/deployment/mode";
import {
  buildOpsAiReadinessFromFlags,
  buildOpsEffectiveModels,
  OPS_AI_CONSOLE_LINKS,
  type OpsAiIntegrationReport,
  platformRoutingHasOverrides,
} from "@/lib/ops/ai-integration-shared";
import { getPlatformAiRoutingMeta } from "@/lib/ops/platform-ai-routing";
import { resolvePlatformSlotModelId } from "@/lib/ops/platform-ai-routing-shared";
import { policyPlatformGrokEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";
import { buildOpsXaiPlatformTeamCheck } from "@/lib/ops/xai-platform-team";

export async function buildOpsAiIntegrationReport(): Promise<OpsAiIntegrationReport> {
  return withPlatformPolicy(async () => {
    const deploymentMode = isSaaS() ? "saas" : "sovereign";
    const xaiApiKeyConfigured = Boolean(process.env.XAI_API_KEY?.trim());
    const platformGrokEnabled = policyPlatformGrokEnabled();
    const integrationSecretsKeyConfigured = Boolean(
      process.env.INTEGRATION_SECRETS_KEY?.trim(),
    );
    const readiness = buildOpsAiReadinessFromFlags({
      deploymentMode,
      xaiApiKeyConfigured,
      platformGrokEnabled,
    });

    let xaiModelEnv: string = XAI_DEFAULT_MODEL_ID;
    try {
      xaiModelEnv = getDeploymentXaiModelId();
    } catch {
      // keep default
    }

    const routingMeta = await getPlatformAiRoutingMeta();
    const envRaw = process.env.XAI_MODEL?.trim() || null;
    const xaiModelDefault = resolvePlatformSlotModelId(
      "default",
      routingMeta.routing,
      envRaw,
    );

    return {
      generatedAt: new Date().toISOString(),
      deploymentMode,
      xaiApiKeyConfigured,
      xaiModelEnv,
      xaiModelDefault,
      platformGrokEnabled,
      integrationSecretsKeyConfigured,
      managementKeyConfigured: Boolean(process.env.XAI_MANAGEMENT_KEY?.trim()),
      teamIdConfigured: Boolean(process.env.XAI_TEAM_ID?.trim()),
      platformTeam: buildOpsXaiPlatformTeamCheck(),
      platformReadiness: readiness.platformReadiness,
      includedPlansCanUsePlatform: readiness.includedPlansCanUsePlatform,
      consoleLinks: OPS_AI_CONSOLE_LINKS,
      modelRouting: routingMeta.routing,
      modelRoutingMeta: {
        updatedAt: routingMeta.updatedAt,
        updatedBy: routingMeta.updatedBy,
        source: routingMeta.source,
      },
      modelRoutingHasOverrides: platformRoutingHasOverrides(
        routingMeta.routing,
      ),
      effectiveModels: buildOpsEffectiveModels(routingMeta.routing, envRaw),
    };
  });
}

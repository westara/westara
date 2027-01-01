import { revalidatePath } from "next/cache";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { parseMcpEnabled } from "@/lib/captain/mcp/mcp-flags";
import { effectiveLiveConnectSnapshot } from "@/lib/ops/live-connect-ops";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import {
  policyAppleLoginEnabled,
  policyBtcpayEnabled,
  policyBtcpayGraceDays,
  policyBtcpayPeriodDays,
  policyBtcpayPlanAmountEuros,
  policyBtcpayRenewalLeadDays,
  policyBtcWatchCustomIndexerAllowed,
  policyBtcWatchEsploraPaceMs,
  policyBtcWatchMaxAccountsPerUser,
  policyBtcWatchSyncBudgetMs,
  policyBtcWatchSyncEnabled,
  policyCalmOnboardingEnabled,
  policyGoogleLoginEnabled,
  policyMcpConnectorEnabled,
  policyPasskeysEnabled,
  policyPlatformEsploraResolution,
  policyPlatformGrokEnabled,
  policyReferralRewardsEnabled,
  policyReferralRewardsEnvHardOff,
  policyRegistrationEnabled,
  policySaasTrialDays,
  policySocialLoginEnabled,
  policyStripeSubscriptionsEnabled,
  policyTurnstileEnforced,
  policyXbtPlatformEsploraResolution,
} from "@/lib/ops/platform-policy";
import {
  applyPlatformRuntimeSettingsPatch,
  getPlatformRuntimeSettingsMeta,
} from "@/lib/ops/platform-runtime-settings";
import { platformRuntimeConnectorsPatchSchema } from "@/lib/ops/platform-runtime-settings-patch-schema";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const nullableBool = z.boolean().nullable().optional();
const nullableNum = z.number().finite().nullable().optional();
const nullableEsploraUrl = z.string().nullable().optional();

const patchSchema = z.object({
  flags: z
    .object({
      enablePlatformGrok: nullableBool,
      mcpConnectorEnabled: nullableBool,
      registrationEnabled: nullableBool,
      turnstileEnforced: nullableBool,
      socialLoginEnabled: nullableBool,
      googleLoginEnabled: nullableBool,
      appleLoginEnabled: nullableBool,
      passkeysEnabled: nullableBool,
      calmOnboardingEnabled: nullableBool,
      stripeSubscriptionsEnabled: nullableBool,
      referralRewardsEnabled: nullableBool,
      btcpayEnabled: nullableBool,
      overviewInsightsPhrasing: nullableBool,
      dataExportRestore: nullableBool,
    })
    .optional(),
  billing: z
    .object({
      saasTrialDays: nullableNum,
      btcpayAmountProEur: nullableNum,
      btcpayAmountFamilyEur: nullableNum,
      btcpayPeriodDays: nullableNum,
      btcpayRenewalLeadDays: nullableNum,
      btcpayGraceDays: nullableNum,
    })
    .optional(),
  btcWatch: z
    .object({
      syncEnabled: nullableBool,
      allowCustomIndexer: nullableBool,
      maxAccountsPerUser: nullableNum,
      syncBudgetMs: nullableNum,
      esploraPaceMs: nullableNum,
      platformEsploraUrl: nullableEsploraUrl,
      xbtPlatformEsploraUrl: nullableEsploraUrl,
    })
    .optional(),
  connectors: platformRuntimeConnectorsPatchSchema.optional(),
});

function effectiveSnapshot() {
  const esplora = policyPlatformEsploraResolution();
  const xbtEsplora = policyXbtPlatformEsploraResolution();
  return {
    enablePlatformGrok: policyPlatformGrokEnabled(),
    mcpConnectorEnabled: policyMcpConnectorEnabled(),
    registrationEnabled: policyRegistrationEnabled(),
    turnstileEnforced: policyTurnstileEnforced(),
    socialLoginEnabled: policySocialLoginEnabled(),
    googleLoginEnabled: policyGoogleLoginEnabled(),
    appleLoginEnabled: policyAppleLoginEnabled(),
    passkeysEnabled: policyPasskeysEnabled(),
    calmOnboardingEnabled: policyCalmOnboardingEnabled(),
    turnstileConfigured: Boolean(
      process.env.TURNSTILE_SECRET?.trim() &&
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim(),
    ),
    stripeSubscriptionsEnabled: policyStripeSubscriptionsEnabled(),
    referralRewardsEnabled: policyReferralRewardsEnabled(),
    btcpayEnabled: policyBtcpayEnabled(),
    saasTrialDays: policySaasTrialDays(),
    btcpayAmountProEur: policyBtcpayPlanAmountEuros("saas_pro"),
    btcpayAmountFamilyEur: policyBtcpayPlanAmountEuros("saas_family"),
    btcpayPeriodDays: policyBtcpayPeriodDays(),
    btcpayRenewalLeadDays: policyBtcpayRenewalLeadDays(),
    btcpayGraceDays: policyBtcpayGraceDays(),
    btcWatchSyncEnabled: policyBtcWatchSyncEnabled(),
    btcWatchCustomIndexerAllowed: policyBtcWatchCustomIndexerAllowed(),
    btcWatchMaxAccountsPerUser: policyBtcWatchMaxAccountsPerUser(),
    btcWatchSyncBudgetMs: policyBtcWatchSyncBudgetMs(),
    btcWatchEsploraPaceMs: policyBtcWatchEsploraPaceMs(),
    platformEsploraBaseUrl: esplora.baseUrl,
    platformEsploraSource: esplora.source,
    platformEsploraIgnoredPriority: esplora.ignoredPriority ?? null,
    platformEsploraIgnoredMessage: esplora.ignoredMessage ?? null,
    xbtPlatformEsploraBaseUrl: xbtEsplora.baseUrl,
    xbtPlatformEsploraSource: xbtEsplora.source,
    xbtPlatformEsploraIgnoredPriority: xbtEsplora.ignoredPriority ?? null,
    xbtPlatformEsploraIgnoredMessage: xbtEsplora.ignoredMessage ?? null,
    envHardOff: {
      enablePlatformGrok:
        process.env.ENABLE_PLATFORM_GROK?.trim().toLowerCase() === "false" ||
        process.env.ENABLE_PLATFORM_GROK?.trim().toLowerCase() === "0",
      mcpConnector: !parseMcpEnabled(process.env.MCP_CONNECTOR_ENABLED),
      stripeSubscriptions:
        process.env.STRIPE_SUBSCRIPTIONS_ENABLED?.trim().toLowerCase() ===
          "false" ||
        process.env.STRIPE_SUBSCRIPTIONS_ENABLED?.trim().toLowerCase() === "0",
      referralRewards: policyReferralRewardsEnvHardOff(),
      btcpay:
        process.env.BTCPAY_ENABLED?.trim().toLowerCase() === "false" ||
        process.env.BTCPAY_ENABLED?.trim().toLowerCase() === "0",
      registration:
        process.env.REGISTRATION_ENABLED?.trim().toLowerCase() === "false" ||
        process.env.ALLOW_REGISTRATION?.trim().toLowerCase() === "false",
      turnstile:
        process.env.TURNSTILE_ENABLED?.trim().toLowerCase() === "false" ||
        process.env.TURNSTILE_ENABLED?.trim().toLowerCase() === "0",
      socialLogin:
        process.env.SOCIAL_LOGIN_ENABLED?.trim().toLowerCase() === "false" ||
        process.env.SOCIAL_LOGIN_ENABLED?.trim().toLowerCase() === "0",
    },
    connectors: effectiveLiveConnectSnapshot(),
  };
}

/** Ops-editable non-secret platform policy. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const meta = await getPlatformRuntimeSettingsMeta();
    return Response.json({
      settings: {
        flags: meta.flags,
        billing: meta.billing,
        btcWatch: meta.btcWatch,
        connectors: meta.connectors,
      },
      meta: {
        updatedAt: meta.updatedAt,
        updatedBy: meta.updatedBy,
        source: meta.source,
      },
      effective: effectiveSnapshot(),
    });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.platform-runtime-settings",
      requestId,
      fallbackMessage: "Could not load platform runtime settings",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: err.issues[0]?.message ?? "Invalid platform settings" },
        { status: 400 },
      );
    }
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const { meta, platformEsploraAudit, xbtPlatformEsploraAudit } =
      await applyPlatformRuntimeSettingsPatch(
        {
          flags: body.flags as Record<string, unknown> | undefined,
          billing: body.billing as Record<string, unknown> | undefined,
          btcWatch: body.btcWatch as Record<string, unknown> | undefined,
          connectors: body.connectors as Record<string, unknown> | undefined,
        },
        userId,
      );

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.platform_runtime_settings_update",
      entityType: "platform",
      entityId: "runtime_settings",
      metadata: {
        keys: Object.keys(body),
        ...(body.flags && "turnstileEnforced" in body.flags
          ? { turnstileEnforced: body.flags.turnstileEnforced ?? null }
          : {}),
        ...(body.flags && "registrationEnabled" in body.flags
          ? { registrationEnabled: body.flags.registrationEnabled ?? null }
          : {}),
        ...(body.flags && "socialLoginEnabled" in body.flags
          ? { socialLoginEnabled: body.flags.socialLoginEnabled ?? null }
          : {}),
        ...(body.flags && "googleLoginEnabled" in body.flags
          ? { googleLoginEnabled: body.flags.googleLoginEnabled ?? null }
          : {}),
        ...(body.flags && "appleLoginEnabled" in body.flags
          ? { appleLoginEnabled: body.flags.appleLoginEnabled ?? null }
          : {}),
        ...(body.flags && "passkeysEnabled" in body.flags
          ? { passkeysEnabled: body.flags.passkeysEnabled ?? null }
          : {}),
        ...(body.flags && "calmOnboardingEnabled" in body.flags
          ? { calmOnboardingEnabled: body.flags.calmOnboardingEnabled ?? null }
          : {}),
        ...(body.flags && "mcpConnectorEnabled" in body.flags
          ? { mcpConnectorEnabled: body.flags.mcpConnectorEnabled ?? null }
          : {}),
        ...(body.flags && "overviewInsightsPhrasing" in body.flags
          ? {
              overviewInsightsPhrasing:
                body.flags.overviewInsightsPhrasing ?? null,
            }
          : {}),
        ...(body.flags && "dataExportRestore" in body.flags
          ? { dataExportRestore: body.flags.dataExportRestore ?? null }
          : {}),
        ...(body.flags && "referralRewardsEnabled" in body.flags
          ? {
              referralRewardsEnabled: body.flags.referralRewardsEnabled ?? null,
            }
          : {}),
        ...(platformEsploraAudit
          ? {
              platformEsploraHost: platformEsploraAudit.host,
              platformEsploraCleared: platformEsploraAudit.cleared,
              platformEsploraTipHeight: platformEsploraAudit.tipHeight ?? null,
            }
          : {}),
        ...(xbtPlatformEsploraAudit
          ? {
              xbtPlatformEsploraHost: xbtPlatformEsploraAudit.host,
              xbtPlatformEsploraCleared: xbtPlatformEsploraAudit.cleared,
              xbtPlatformEsploraTipHeight:
                xbtPlatformEsploraAudit.tipHeight ?? null,
            }
          : {}),
      },
    });

    revalidatePath("/ops");
    revalidatePath("/ops/ai");
    revalidatePath("/ops/infra");
    revalidatePath("/ops/btc");
    revalidatePath("/ops/banking");
    revalidatePath("/ops/etoro");
    revalidatePath("/ops/connect");
    revalidatePath("/", "layout");
    revalidatePath("/login");
    revalidatePath("/sign-up");
    revalidatePath("/settings/recommend");

    return Response.json({
      ok: true,
      settings: {
        flags: meta.flags,
        billing: meta.billing,
        btcWatch: meta.btcWatch,
        connectors: meta.connectors,
      },
      meta: {
        updatedAt: meta.updatedAt,
        updatedBy: meta.updatedBy,
        source: meta.source,
      },
      effective: effectiveSnapshot(),
    });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.platform-runtime-settings",
      requestId,
      fallbackMessage: "Could not save platform runtime settings",
    });
  }
}

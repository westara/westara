/**
 * Sync policy getters: warm DB cache + env hard-off / fallbacks.
 * On async paths prefer `withPlatformPolicy(fn)` or
 * `ensurePlatformRuntimeSettingsLoaded()` first.
 */
import "server-only";

import { XBT_PLATFORM_ESPLORA_DEFAULT } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  type LiveConnectKnob,
  type LiveConnectProviderId,
  liveConnectCatalogEntry,
  resolveLiveConnectKnob,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { liveConnectReady } from "@/lib/captain/live-connect/live-connect-ready";
import { getDeploymentMode } from "@/lib/deployment/mode";
import { defaultRegistrationEnabled } from "@/lib/deployment/registration-shared";
import { peekPlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings";
import {
  type PlatformEsploraResolution,
  type PlatformEsploraSource,
  parseTriStateFlag,
  referralRewardsEnvHardOff,
  resolveBtcpayEnabled,
  resolveMcpConnectorEnabled,
  resolveNumberPolicy,
  resolveOptionalPositiveNumber,
  resolvePlatformEsploraBaseUrl,
  resolvePlatformEsploraResolution,
  resolvePlatformEsploraSource,
  resolvePlatformGrokEnabled,
  resolveProviderSocialLoginEnabled,
  resolveReferralRewardsEnabled,
  resolveRegistrationWithPlatform,
  resolveSoftBooleanFlag,
  resolveStripeSubscriptionsEnabled,
  resolveTurnstileEnforced,
} from "@/lib/ops/platform-runtime-settings-shared";

const DEFAULT_SAAS_TRIAL_DAYS = 34;
const DEFAULT_BTCPAY_PERIOD_DAYS = 30;
const DEFAULT_BTCPAY_RENEWAL_LEAD_DAYS = 5;
const DEFAULT_BTCPAY_GRACE_DAYS = 3;
const DEFAULT_BTC_WATCH_MAX_ACCOUNTS = 5;
const DEFAULT_BTC_WATCH_SYNC_BUDGET_MS = 100_000;
const DEFAULT_BTC_WATCH_ESPLORA_PACE_MS = 140;

function flags() {
  return peekPlatformRuntimeSettings()?.flags;
}

function billing() {
  return peekPlatformRuntimeSettings()?.billing;
}

function btcWatch() {
  return peekPlatformRuntimeSettings()?.btcWatch;
}

function connectors() {
  return peekPlatformRuntimeSettings()?.connectors;
}

export function policyPlatformGrokEnabled(): boolean {
  return resolvePlatformGrokEnabled({
    envRaw: process.env.ENABLE_PLATFORM_GROK,
    dbValue: flags()?.enablePlatformGrok,
  });
}

/**
 * MCP connector effective state.
 *
 * The env flag is the deploy hard-off; the Ops flag is the soft pause.
 * Off unless the env says true — the connector ships dark.
 */
export function policyMcpConnectorEnabled(): boolean {
  return resolveMcpConnectorEnabled({
    envRaw: process.env.MCP_CONNECTOR_ENABLED,
    dbValue: flags()?.mcpConnectorEnabled,
  });
}
export function policyStripeSubscriptionsEnabled(): boolean {
  return resolveStripeSubscriptionsEnabled({
    envRaw: process.env.STRIPE_SUBSCRIPTIONS_ENABLED,
    dbValue: flags()?.stripeSubscriptionsEnabled,
    deploymentIsSaas: getDeploymentMode() === "saas",
  });
}

/** Reward promise. Default on. Ops false turns it off. Env false/0/no hard-off wins. */
export function policyReferralRewardsEnabled(): boolean {
  return resolveReferralRewardsEnabled({
    envRaw: process.env.REFERRAL_REWARDS_ENABLED,
    dbValue: flags()?.referralRewardsEnabled,
  });
}

/** Explicit `REFERRAL_REWARDS_ENABLED` false/0/no. Unset does not lock Ops. */
export function policyReferralRewardsEnvHardOff(): boolean {
  return referralRewardsEnvHardOff(process.env.REFERRAL_REWARDS_ENABLED);
}

function policyProviderSocialLoginEnabled(
  dbProviderValue: boolean | null | undefined,
): boolean {
  return resolveProviderSocialLoginEnabled({
    envRaw: process.env.SOCIAL_LOGIN_ENABLED,
    dbProviderValue,
    dbLegacySocialValue: flags()?.socialLoginEnabled ?? null,
    deploymentIsSaas: getDeploymentMode() === "saas",
  });
}

export function policyGoogleLoginEnabled(): boolean {
  return policyProviderSocialLoginEnabled(flags()?.googleLoginEnabled ?? null);
}

export function policyAppleLoginEnabled(): boolean {
  return policyProviderSocialLoginEnabled(flags()?.appleLoginEnabled ?? null);
}

/** Passkeys are on unless Ops turned them off. No env setting. */
export function policyPasskeysEnabled(): boolean {
  return flags()?.passkeysEnabled ?? true;
}

/**
 * Calm sign-up and first screens. On unless Ops turned them off, no env setting.
 * Self-hosted installs have no Ops pages to turn them off, so they keep the
 * flow they have.
 */
export function policyCalmOnboardingEnabled(): boolean {
  return flags()?.calmOnboardingEnabled ?? getDeploymentMode() === "saas";
}

/** Either Google or Apple is on (health summary). */
export function policySocialLoginEnabled(): boolean {
  return policyGoogleLoginEnabled() || policyAppleLoginEnabled();
}

export function policySocialLoginEnvHardOff(): boolean {
  return parseTriStateFlag(process.env.SOCIAL_LOGIN_ENABLED) === false;
}

export function policyBtcpayEnabled(): boolean {
  return resolveBtcpayEnabled({
    envRaw: process.env.BTCPAY_ENABLED,
    dbValue: flags()?.btcpayEnabled,
  });
}

export function policyRegistrationEnabled(): boolean {
  const mode = getDeploymentMode();
  const modeDefault = defaultRegistrationEnabled(mode, process.env.NODE_ENV);
  // Same resolution cold or warm: env hard-off → Ops → env true → mode default.
  // (Cold: dbValue null until ensurePlatformRuntimeSettingsLoaded / withPlatformPolicy.)
  return resolveRegistrationWithPlatform({
    registrationEnabledEnv: process.env.REGISTRATION_ENABLED,
    allowRegistrationEnv: process.env.ALLOW_REGISTRATION,
    dbValue: flags()?.registrationEnabled ?? null,
    modeDefault,
  });
}

/** Deploy hard-off (`REGISTRATION_ENABLED` / `ALLOW_REGISTRATION` false). */
export function policyRegistrationEnvHardOff(): boolean {
  return (
    parseTriStateFlag(process.env.REGISTRATION_ENABLED) === false ||
    parseTriStateFlag(process.env.ALLOW_REGISTRATION) === false
  );
}

/** Deploy hard-off (`TURNSTILE_ENABLED=false`). Ops cannot re-enable. */
export function policyTurnstileEnvHardOff(): boolean {
  return parseTriStateFlag(process.env.TURNSTILE_ENABLED) === false;
}

/** Effective Turnstile enforcement (keys + env hard-off + Ops kill). */
export function policyTurnstileEnforced(): boolean {
  if (process.env.E2E_SKIP_RATE_LIMITS === "true") return false;
  return resolveTurnstileEnforced({
    configured: Boolean(
      process.env.TURNSTILE_SECRET?.trim() &&
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim(),
    ),
    envRaw: process.env.TURNSTILE_ENABLED,
    dbValue: flags()?.turnstileEnforced ?? null,
  });
}

export function policySaasTrialDays(): number {
  return resolveNumberPolicy({
    dbValue: billing()?.saasTrialDays,
    envRaw: process.env.STRIPE_SAAS_TRIAL_DAYS,
    defaultValue: DEFAULT_SAAS_TRIAL_DAYS,
    min: 0,
    max: 365,
    int: true,
  });
}

export function policyBtcpayPlanAmountEuros(
  plan: "saas_pro" | "saas_family",
): number | null {
  const b = billing();
  if (plan === "saas_pro") {
    return resolveOptionalPositiveNumber({
      dbValue: b?.btcpayAmountProEur,
      envRaw: process.env.BTCPAY_AMOUNT_SAAS_PRO_EUR,
    });
  }
  return resolveOptionalPositiveNumber({
    dbValue: b?.btcpayAmountFamilyEur,
    envRaw: process.env.BTCPAY_AMOUNT_SAAS_FAMILY_EUR,
  });
}

export function policyBtcpayPeriodDays(): number {
  return resolveNumberPolicy({
    dbValue: billing()?.btcpayPeriodDays,
    envRaw: process.env.BTCPAY_PERIOD_DAYS,
    defaultValue: DEFAULT_BTCPAY_PERIOD_DAYS,
    min: 1,
    max: 366,
    int: true,
  });
}

export function policyBtcpayRenewalLeadDays(): number {
  return resolveNumberPolicy({
    dbValue: billing()?.btcpayRenewalLeadDays,
    envRaw: process.env.BTCPAY_RENEWAL_LEAD_DAYS,
    defaultValue: DEFAULT_BTCPAY_RENEWAL_LEAD_DAYS,
    min: 1,
    max: 30,
    int: true,
  });
}

export function policyBtcpayGraceDays(): number {
  return resolveNumberPolicy({
    dbValue: billing()?.btcpayGraceDays,
    envRaw: process.env.BTCPAY_GRACE_DAYS,
    defaultValue: DEFAULT_BTCPAY_GRACE_DAYS,
    min: 0,
    max: 30,
    int: true,
  });
}

export function policyBtcWatchSyncEnabled(): boolean {
  return resolveSoftBooleanFlag({
    envRaw: process.env.BTC_WATCH_SYNC_ENABLED,
    dbValue: btcWatch()?.syncEnabled,
    defaultValue: true,
  });
}

export function policyBtcWatchCustomIndexerAllowed(): boolean {
  return resolveSoftBooleanFlag({
    envRaw: process.env.BTC_WATCH_ALLOW_CUSTOM_INDEXER,
    dbValue: btcWatch()?.allowCustomIndexer,
    defaultValue: true,
  });
}

export function policyBtcWatchMaxAccountsPerUser(): number {
  return resolveNumberPolicy({
    dbValue: btcWatch()?.maxAccountsPerUser,
    envRaw: process.env.BTC_WATCH_MAX_ACCOUNTS_PER_USER,
    defaultValue: DEFAULT_BTC_WATCH_MAX_ACCOUNTS,
    min: 1,
    max: 50,
    int: true,
  });
}

export function policyBtcWatchSyncBudgetMs(): number {
  return resolveNumberPolicy({
    dbValue: btcWatch()?.syncBudgetMs,
    envRaw: process.env.BTC_WATCH_SYNC_BUDGET_MS,
    defaultValue: DEFAULT_BTC_WATCH_SYNC_BUDGET_MS,
    min: 15_000,
    max: 280_000,
    int: true,
  });
}

export function policyBtcWatchEsploraPaceMs(): number {
  return resolveNumberPolicy({
    dbValue: btcWatch()?.esploraPaceMs,
    envRaw: process.env.BTC_WATCH_ESPLORA_PACE_MS,
    defaultValue: DEFAULT_BTC_WATCH_ESPLORA_PACE_MS,
    min: 0,
    max: 5_000,
    int: true,
  });
}

/**
 * Env Esplora may use http on sovereign / local only (LAN indexer).
 * SaaS production always requires https + SSRF denylist for env too.
 */
function allowHttpEsploraEnv(): boolean {
  if (process.env.NODE_ENV === "development") return true;
  return getDeploymentMode() === "sovereign";
}

/** Full platform Esplora resolution (base + source + ignored override). */
export function policyPlatformEsploraResolution(): PlatformEsploraResolution {
  return resolvePlatformEsploraResolution({
    envRaw: process.env.BTC_ESPLORA_URL,
    dbValue: btcWatch()?.platformEsploraUrl,
    allowHttpEnv: allowHttpEsploraEnv(),
  });
}

/** Effective platform Esplora HTTP base (Ops → env → mempool default). */
export function policyPlatformEsploraBaseUrl(): string {
  return resolvePlatformEsploraBaseUrl({
    envRaw: process.env.BTC_ESPLORA_URL,
    dbValue: btcWatch()?.platformEsploraUrl,
    allowHttpEnv: allowHttpEsploraEnv(),
  });
}

export function policyPlatformEsploraSource(): PlatformEsploraSource {
  return resolvePlatformEsploraSource({
    envRaw: process.env.BTC_ESPLORA_URL,
    dbValue: btcWatch()?.platformEsploraUrl,
    allowHttpEnv: allowHttpEsploraEnv(),
  });
}

/** BLAKE2b Esplora: Ops → `XBT_ESPLORA_URL` → xbt.westara.io. Not a SHA-256 failover. */
export function policyXbtPlatformEsploraResolution(): PlatformEsploraResolution {
  return resolvePlatformEsploraResolution({
    envRaw: process.env.XBT_ESPLORA_URL,
    dbValue: btcWatch()?.xbtPlatformEsploraUrl,
    defaultUrl: XBT_PLATFORM_ESPLORA_DEFAULT,
    allowHttpEnv: allowHttpEsploraEnv(),
  });
}

export function policyXbtPlatformEsploraBaseUrl(): string {
  return policyXbtPlatformEsploraResolution().baseUrl;
}

export function policyLiveConnectEnvHardOff(
  id: LiveConnectProviderId,
): boolean {
  const entry = liveConnectCatalogEntry(id);
  return parseTriStateFlag(process.env[entry.envEnabledKey]) === false;
}

export function policyLiveConnectKnob(
  id: LiveConnectProviderId,
  knob: LiveConnectKnob,
): boolean {
  const entry = liveConnectCatalogEntry(id);
  const db = connectors()?.[id];
  return resolveLiveConnectKnob({
    envRaw: process.env[entry.envEnabledKey],
    dbValue: db?.[knob] ?? null,
    ready: liveConnectReady(id),
    defaultOnWhenReady: entry.defaultOnWhenReady,
    envOptIn: entry.envOptIn,
  });
}

export function policyLiveConnectNewConnects(
  id: LiveConnectProviderId,
): boolean {
  return policyLiveConnectKnob(id, "newConnects");
}

export function policyLiveConnectSync(id: LiveConnectProviderId): boolean {
  return policyLiveConnectKnob(id, "sync");
}

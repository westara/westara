/**
 * Pure resolution for platform runtime policy (Ops/DB + env).
 * No secrets. Env hard-off always wins when explicit false.
 */

import {
  normalizeStripeAccountMode,
  type StripeAccountMode,
} from "@/lib/billing/stripe-mode-shared";
import { parseBtcEsploraBaseUrl } from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";
import {
  emptyLiveConnectConnectorsPolicy,
  LIVE_CONNECT_CATALOG,
  type LiveConnectConnectorsPolicy,
  type LiveConnectKnobPolicy,
  type LiveConnectProviderId,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";

export const PLATFORM_RUNTIME_SETTINGS_ID = "default";

/** Default platform Esplora HTTP base (mempool public). */
export const DEFAULT_PLATFORM_ESPLORA_BASE_URL =
  "https://mempool.space/api" as const;

/** Nullable override — null means “use env / code default”. */
export type PlatformRuntimeFlags = {
  /** Included-plan Grok (Solo/Family) may use platform XAI_API_KEY. */
  enablePlatformGrok: boolean | null;
  /**
   * MCP connector soft pause. Null inherits the env flag.
   * Env MCP_CONNECTOR_ENABLED=false hard-off; default off.
   */
  mcpConnectorEnabled: boolean | null;
  /** Public sign-up open. */
  registrationEnabled: boolean | null;
  /**
   * Turnstile kill switch (not a product on-switch).
   * false = skip widget + siteverify even when keys are set.
   * true / null cannot enable Turnstile without keys.
   */
  turnstileEnforced: boolean | null;
  /** Soft enable for Stripe Checkout (env hard-off still wins). */
  stripeSubscriptionsEnabled: boolean | null;
  /**
   * Referral reward *promise* (share line + benefits gate).
   * Null / false = off. On only together with env `true`/`1`.
   * Env false/0/empty/unset is a hard-off. Env true alone does not bypass Ops.
   */
  referralRewardsEnabled: boolean | null;
  /** Soft enable for BTCPay rail (env hard-off still wins). */
  btcpayEnabled: boolean | null;
  /**
   * Legacy combined Google+Apple flag. Kept so an existing Ops “Social on”
   * still enables both until a per-provider flag is set.
   * Env SOCIAL_LOGIN_ENABLED=false hard-off; default off.
   */
  socialLoginEnabled: boolean | null;
  /** SaaS Google button. Null inherits `socialLoginEnabled`. */
  googleLoginEnabled: boolean | null;
  /** SaaS Apple button. Null inherits `socialLoginEnabled`. */
  appleLoginEnabled: boolean | null;
  /**
   * Passkey sign-in, adding one and the offer after an emailed sign-in.
   * Null = on (default). False refuses all three. Saved passkeys stay.
   */
  passkeysEnabled: boolean | null;
  /**
   * Calm sign-up and first screens (one auth card, then up to four questions).
   * Null = on for the hosted app, off for self-hosted. False = the earlier flow.
   */
  calmOnboardingEnabled: boolean | null;
  /**
   * Übersicht "Neu für dich": automatic model phrasing of the computed facts.
   * Null / false = templates only (default). Switch on only after the privacy
   * §6/§10 entry is published.
   */
  overviewInsightsPhrasing: boolean | null;
  /**
   * Datenexport ZIP restore into an empty household.
   * Null / false = hidden (default). On only when Ops sets true.
   */
  dataExportRestore: boolean | null;
};

export type PlatformRuntimeBilling = {
  /** Explicit Stripe account. Null means the row did not name one. Not a secret. */
  stripeMode: StripeAccountMode | null;
  saasTrialDays: number | null;
  btcpayAmountProEur: number | null;
  btcpayAmountFamilyEur: number | null;
  btcpayPeriodDays: number | null;
  btcpayRenewalLeadDays: number | null;
  btcpayGraceDays: number | null;
};

export type PlatformRuntimeBtcWatch = {
  syncEnabled: boolean | null;
  allowCustomIndexer: boolean | null;
  maxAccountsPerUser: number | null;
  syncBudgetMs: number | null;
  esploraPaceMs: number | null;
  /**
   * Ops override for the SHA-256 Esplora base URL (HTTPS, SSRF-checked).
   * null → fall back to `BTC_ESPLORA_URL` env, then mempool.space.
   * Not Electrum/Fulcrum — Esplora HTTP only.
   */
  platformEsploraUrl: string | null;
  /**
   * Ops override for the BLAKE2b Esplora base URL (HTTPS, SSRF-checked).
   * null → fall back to `XBT_ESPLORA_URL` env, then xbt.westara.io.
   * Never a failover target for the SHA-256 indexer.
   */
  xbtPlatformEsploraUrl: string | null;
};

export type PlatformEsploraSource = "ops" | "env" | "default";

export type PlatformRuntimeConnectors = LiveConnectConnectorsPolicy;

export type PlatformRuntimeSettings = {
  flags: PlatformRuntimeFlags;
  billing: PlatformRuntimeBilling;
  btcWatch: PlatformRuntimeBtcWatch;
  connectors: PlatformRuntimeConnectors;
};

export type PlatformRuntimeSettingsMeta = PlatformRuntimeSettings & {
  updatedAt: string | null;
  updatedBy: string | null;
  source: "db" | "defaults";
};

export const EMPTY_PLATFORM_RUNTIME_FLAGS: PlatformRuntimeFlags = {
  enablePlatformGrok: null,
  mcpConnectorEnabled: null,
  registrationEnabled: null,
  turnstileEnforced: null,
  stripeSubscriptionsEnabled: null,
  referralRewardsEnabled: null,
  btcpayEnabled: null,
  socialLoginEnabled: null,
  googleLoginEnabled: null,
  appleLoginEnabled: null,
  passkeysEnabled: null,
  calmOnboardingEnabled: null,
  overviewInsightsPhrasing: null,
  dataExportRestore: null,
};

export const EMPTY_PLATFORM_RUNTIME_BILLING: PlatformRuntimeBilling = {
  stripeMode: null,
  saasTrialDays: null,
  btcpayAmountProEur: null,
  btcpayAmountFamilyEur: null,
  btcpayPeriodDays: null,
  btcpayRenewalLeadDays: null,
  btcpayGraceDays: null,
};

export const EMPTY_PLATFORM_RUNTIME_BTC_WATCH: PlatformRuntimeBtcWatch = {
  syncEnabled: null,
  allowCustomIndexer: null,
  maxAccountsPerUser: null,
  syncBudgetMs: null,
  esploraPaceMs: null,
  platformEsploraUrl: null,
  xbtPlatformEsploraUrl: null,
};

export function emptyPlatformRuntimeConnectors(): PlatformRuntimeConnectors {
  return emptyLiveConnectConnectorsPolicy();
}

export function emptyPlatformRuntimeSettings(): PlatformRuntimeSettings {
  return {
    flags: { ...EMPTY_PLATFORM_RUNTIME_FLAGS },
    billing: { ...EMPTY_PLATFORM_RUNTIME_BILLING },
    btcWatch: { ...EMPTY_PLATFORM_RUNTIME_BTC_WATCH },
    connectors: emptyPlatformRuntimeConnectors(),
  };
}

export function platformRuntimeSettingsEqual(
  a: PlatformRuntimeSettings,
  b: PlatformRuntimeSettings,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export type TriState = boolean | undefined;

/** Parse true/false/1/0/yes/no; empty → undefined. */
export function parseTriStateFlag(value: string | null | undefined): TriState {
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

function asNullableBoolean(raw: unknown): boolean | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") {
    const t = parseTriStateFlag(raw);
    return t === undefined ? null : t;
  }
  return null;
}

function asNullablePositiveNumber(
  raw: unknown,
  opts?: { min?: number; max?: number; int?: boolean },
): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  // Do not silently floor floats for int fields — reject so PATCH can 400.
  if (opts?.int && !Number.isInteger(n)) return null;
  return clampNum(n, opts);
}

function clampNum(
  n: number,
  opts?: { min?: number; max?: number },
): number | null {
  if (opts?.min != null && n < opts.min) return null;
  if (opts?.max != null && n > opts.max) return null;
  if (n <= 0 && opts?.min == null) return null;
  return n;
}

export function normalizePlatformRuntimeFlags(
  raw: unknown,
): PlatformRuntimeFlags {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    enablePlatformGrok: asNullableBoolean(o.enablePlatformGrok),
    mcpConnectorEnabled: asNullableBoolean(o.mcpConnectorEnabled),
    registrationEnabled: asNullableBoolean(o.registrationEnabled),
    turnstileEnforced: asNullableBoolean(o.turnstileEnforced),
    stripeSubscriptionsEnabled: asNullableBoolean(o.stripeSubscriptionsEnabled),
    referralRewardsEnabled: asNullableBoolean(o.referralRewardsEnabled),
    btcpayEnabled: asNullableBoolean(o.btcpayEnabled),
    socialLoginEnabled: asNullableBoolean(o.socialLoginEnabled),
    googleLoginEnabled: asNullableBoolean(o.googleLoginEnabled),
    appleLoginEnabled: asNullableBoolean(o.appleLoginEnabled),
    passkeysEnabled: asNullableBoolean(o.passkeysEnabled),
    calmOnboardingEnabled: asNullableBoolean(o.calmOnboardingEnabled),
    overviewInsightsPhrasing: asNullableBoolean(o.overviewInsightsPhrasing),
    dataExportRestore: asNullableBoolean(o.dataExportRestore),
  };
}

export function normalizePlatformRuntimeBilling(
  raw: unknown,
): PlatformRuntimeBilling {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    stripeMode: normalizeStripeAccountMode(o.stripeMode),
    saasTrialDays: asNullablePositiveNumber(o.saasTrialDays, {
      min: 0,
      max: 365,
      int: true,
    }),
    btcpayAmountProEur: asNullablePositiveNumber(o.btcpayAmountProEur, {
      min: 0.01,
      max: 10_000,
    }),
    btcpayAmountFamilyEur: asNullablePositiveNumber(o.btcpayAmountFamilyEur, {
      min: 0.01,
      max: 10_000,
    }),
    btcpayPeriodDays: asNullablePositiveNumber(o.btcpayPeriodDays, {
      min: 1,
      max: 366,
      int: true,
    }),
    btcpayRenewalLeadDays: asNullablePositiveNumber(o.btcpayRenewalLeadDays, {
      min: 1,
      max: 30,
      int: true,
    }),
    btcpayGraceDays: asNullablePositiveNumber(o.btcpayGraceDays, {
      min: 0,
      max: 30,
      int: true,
    }),
  };
}

function asNullablePlatformEsploraUrl(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") return null;
  const parsed = parseBtcEsploraBaseUrl(raw);
  return parsed.ok ? parsed.baseUrl : null;
}

export function normalizePlatformRuntimeBtcWatch(
  raw: unknown,
): PlatformRuntimeBtcWatch {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    syncEnabled: asNullableBoolean(o.syncEnabled),
    allowCustomIndexer: asNullableBoolean(o.allowCustomIndexer),
    maxAccountsPerUser: asNullablePositiveNumber(o.maxAccountsPerUser, {
      min: 1,
      max: 50,
      int: true,
    }),
    syncBudgetMs: asNullablePositiveNumber(o.syncBudgetMs, {
      min: 15_000,
      max: 280_000,
      int: true,
    }),
    esploraPaceMs: asNullablePositiveNumber(o.esploraPaceMs, {
      min: 0,
      max: 5_000,
      int: true,
    }),
    platformEsploraUrl: asNullablePlatformEsploraUrl(o.platformEsploraUrl),
    xbtPlatformEsploraUrl: asNullablePlatformEsploraUrl(
      o.xbtPlatformEsploraUrl,
    ),
  };
}

function normalizeLiveConnectKnobPolicy(raw: unknown): LiveConnectKnobPolicy {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    newConnects: asNullableBoolean(o.newConnects),
    sync: asNullableBoolean(o.sync),
  };
}

export function mergePlatformRuntimeConnectorsPatch(
  current: PlatformRuntimeConnectors,
  partial:
    | Partial<Record<LiveConnectProviderId, Partial<LiveConnectKnobPolicy>>>
    | null
    | undefined,
): PlatformRuntimeConnectors {
  const next = emptyPlatformRuntimeConnectors();
  for (const entry of LIVE_CONNECT_CATALOG) {
    const id = entry.id;
    next[id] = {
      newConnects: current[id]?.newConnects ?? null,
      sync: current[id]?.sync ?? null,
    };
    const patch = partial?.[id];
    if (!patch) continue;
    if ("newConnects" in patch) {
      next[id].newConnects = asNullableBoolean(patch.newConnects);
    }
    if ("sync" in patch) {
      next[id].sync = asNullableBoolean(patch.sync);
    }
  }
  return next;
}

export function normalizePlatformRuntimeConnectors(
  raw: unknown,
): PlatformRuntimeConnectors {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const out = emptyPlatformRuntimeConnectors();
  for (const entry of LIVE_CONNECT_CATALOG) {
    out[entry.id] = normalizeLiveConnectKnobPolicy(o[entry.id]);
  }
  return out;
}

export function normalizePlatformRuntimeSettings(
  input: Partial<PlatformRuntimeSettings> | null | undefined,
): PlatformRuntimeSettings {
  return {
    flags: normalizePlatformRuntimeFlags(input?.flags),
    billing: normalizePlatformRuntimeBilling(input?.billing),
    btcWatch: normalizePlatformRuntimeBtcWatch(input?.btcWatch),
    connectors: normalizePlatformRuntimeConnectors(input?.connectors),
  };
}

/**
 * Normalize only keys present on `partial` (undefined omitted).
 * Prevents PATCH wipe of sibling section fields when a thin client
 * sends e.g. `{ platformEsploraUrl: "…" }` alone.
 *
 * Non-null inputs that fail validation are reported (not silently null-cleared).
 * Explicit `null` remains a deliberate clear.
 */
export type NormalizePresentKeysResult<T extends Record<string, unknown>> =
  | { ok: true; value: Partial<T> }
  | { ok: false; key: string; message: string };

export function normalizePresentSectionKeys<T extends Record<string, unknown>>(
  partial: Record<string, unknown> | null | undefined,
  normalizeFull: (raw: unknown) => T,
): NormalizePresentKeysResult<T> {
  if (!partial || typeof partial !== "object") {
    return { ok: true, value: {} };
  }
  const present = Object.fromEntries(
    Object.entries(partial).filter(([, v]) => v !== undefined),
  );
  if (Object.keys(present).length === 0) {
    return { ok: true, value: {} };
  }
  const full = normalizeFull(present);
  const out: Partial<T> = {};
  for (const key of Object.keys(present)) {
    if (!Object.hasOwn(full, key)) continue;
    const raw = present[key];
    const normalized = full[key as keyof T];
    // Explicit null = clear Ops override (allowed).
    if (raw === null) {
      (out as Record<string, unknown>)[key] = null;
      continue;
    }
    // Non-null input must survive normalization; else invalid (range/scheme/type).
    if (normalized === null || normalized === undefined) {
      return {
        ok: false,
        key,
        message: `Invalid value for ${key}`,
      };
    }
    (out as Record<string, unknown>)[key] = normalized;
  }
  return { ok: true, value: out };
}

export type PlatformRuntimeSettingsPatch = {
  flags?: Partial<PlatformRuntimeFlags>;
  billing?: Partial<PlatformRuntimeBilling>;
  btcWatch?: Partial<PlatformRuntimeBtcWatch>;
  connectors?: Partial<
    Record<LiveConnectProviderId, Partial<LiveConnectKnobPolicy>>
  >;
};

/**
 * Ops UI section surface for Platform policy card.
 * - flags: Platform Grok only (AI Now)
 * - billing: both rails (legacy / full)
 * - billingStripe: Stripe soft enable + trial + referral reward promise
 * - billingBtcpay: BTCPay soft enable + list EUR + lifecycle
 * - btcWatch: Esplora / sync policy
 * - connectorsAis: Open Banking aggregators (finAPI / BANKSapi)
 * - connectorsBroker: depot APIs (eToro / WealthAPI)
 */
export type OpsPlatformRuntimeSection =
  | "flags"
  | "billing"
  | "billingStripe"
  | "billingBtcpay"
  | "btcWatch"
  | "connectorsAis"
  | "connectorsBroker"
  | "all";

/**
 * Build a partial PATCH body for the given Ops section.
 * Only present keys are sent so one rail tab cannot wipe the other.
 */
export function buildPlatformPolicyPatch(
  section: OpsPlatformRuntimeSection,
  draft: PlatformRuntimeSettings,
): PlatformRuntimeSettingsPatch {
  const showFlags = section === "all" || section === "flags";
  const showBillingAll = section === "all" || section === "billing";
  const showBillingStripe = showBillingAll || section === "billingStripe";
  const showBillingBtcpay = showBillingAll || section === "billingBtcpay";
  const showBtc = section === "all" || section === "btcWatch";
  const showConnectorsAis = section === "all" || section === "connectorsAis";
  const showConnectorsBroker =
    section === "all" || section === "connectorsBroker";

  const body: PlatformRuntimeSettingsPatch = {};

  if (showFlags) {
    body.flags = {
      enablePlatformGrok: draft.flags.enablePlatformGrok,
      mcpConnectorEnabled: draft.flags.mcpConnectorEnabled,
      overviewInsightsPhrasing: draft.flags.overviewInsightsPhrasing,
      dataExportRestore: draft.flags.dataExportRestore,
    };
  }

  if (showBillingStripe || showBillingBtcpay) {
    body.flags = {
      ...(body.flags ?? {}),
      ...(showBillingStripe
        ? {
            stripeSubscriptionsEnabled: draft.flags.stripeSubscriptionsEnabled,
            referralRewardsEnabled: draft.flags.referralRewardsEnabled,
          }
        : {}),
      ...(showBillingBtcpay
        ? { btcpayEnabled: draft.flags.btcpayEnabled }
        : {}),
    };
    body.billing = {
      ...(showBillingStripe
        ? { saasTrialDays: draft.billing.saasTrialDays }
        : {}),
      ...(showBillingBtcpay
        ? {
            btcpayAmountProEur: draft.billing.btcpayAmountProEur,
            btcpayAmountFamilyEur: draft.billing.btcpayAmountFamilyEur,
            btcpayPeriodDays: draft.billing.btcpayPeriodDays,
            btcpayRenewalLeadDays: draft.billing.btcpayRenewalLeadDays,
            btcpayGraceDays: draft.billing.btcpayGraceDays,
          }
        : {}),
    };
  }

  if (showBtc) {
    body.btcWatch = { ...draft.btcWatch };
  }

  if (showConnectorsAis || showConnectorsBroker) {
    const connectors: PlatformRuntimeSettingsPatch["connectors"] = {};
    for (const entry of LIVE_CONNECT_CATALOG) {
      if (entry.family === "ais" && !showConnectorsAis) continue;
      if (entry.family === "broker" && !showConnectorsBroker) continue;
      connectors[entry.id] = { ...draft.connectors[entry.id] };
    }
    body.connectors = connectors;
  }

  return body;
}

/**
 * Soft flag with env hard-off.
 * 1) env false → false (deploy kill switch)
 * 2) DB non-null → DB
 * 3) env true → true
 * 4) defaultValue
 */
export function resolveSoftBooleanFlag(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
  defaultValue: boolean;
}): boolean {
  const env = parseTriStateFlag(input.envRaw);
  if (env === false) return false;
  if (input.dbValue != null) return input.dbValue;
  if (env === true) return true;
  return input.defaultValue;
}

/**
 * Referral reward promise. On unless Ops stores Off or the env hard-off
 * (`false` / `0` / `no`) is set. A first paid invoice inside 90 days records
 * the payment; 14 days later both households get one ledger month and a
 * Stripe balance credit for the next invoice.
 */
export function resolveReferralRewardsEnabled(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
}): boolean {
  return referralRewardsDraftEffective(
    input.dbValue,
    referralRewardsEnvHardOff(input.envRaw),
  );
}

/** Same rule as the resolver, using the hard-off bit the Ops page already has. */
export function referralRewardsDraftEffective(
  dbValue: boolean | null | undefined,
  envHardOff: boolean,
): boolean {
  if (envHardOff) return false;
  if (dbValue != null) return dbValue;
  return true;
}

/**
 * Deploy kill switch that locks the Ops control.
 * Explicit `false` / `0` / `no` only. Unset stays editable and does not
 * block an Ops On.
 */
export function referralRewardsEnvHardOff(
  envRaw: string | null | undefined,
): boolean {
  return parseTriStateFlag(envRaw) === false;
}

/** Prefer DB number, else env parse, else default. Re-validates min/max/int. */
export function resolveNumberPolicy(input: {
  dbValue: number | null | undefined;
  envRaw?: string | null;
  defaultValue: number;
  min?: number;
  max?: number;
  int?: boolean;
}): number {
  if (input.dbValue != null && Number.isFinite(input.dbValue)) {
    const v = input.dbValue;
    if (input.int && !Number.isInteger(v)) {
      // fall through
    } else if (input.min != null && v < input.min) {
      // fall through
    } else if (input.max != null && v > input.max) {
      // fall through
    } else {
      return v;
    }
  }
  if (input.envRaw?.trim()) {
    const n = Number.parseFloat(input.envRaw.trim());
    if (Number.isFinite(n)) {
      if (input.int && !Number.isInteger(n)) return input.defaultValue;
      const v = n;
      if (input.min != null && v < input.min) return input.defaultValue;
      if (input.max != null && v > input.max) return input.defaultValue;
      return v;
    }
  }
  return input.defaultValue;
}

/** Prefer DB positive amount, else env, else null. */
export function resolveOptionalPositiveNumber(input: {
  dbValue: number | null | undefined;
  envRaw?: string | null;
}): number | null {
  if (
    input.dbValue != null &&
    Number.isFinite(input.dbValue) &&
    input.dbValue > 0
  ) {
    return input.dbValue;
  }
  if (input.envRaw?.trim()) {
    const n = Number.parseFloat(input.envRaw.trim());
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

export function resolvePlatformGrokEnabled(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
}): boolean {
  return resolveSoftBooleanFlag({
    envRaw: input.envRaw,
    dbValue: input.dbValue,
    defaultValue: false,
  });
}

/**
 * MCP connector effective state.
 *
 * Off unless the env says true — the connector ships dark. The DB flag is
 * the Ops soft pause: it can only turn the connector off.
 */
export function resolveMcpConnectorEnabled(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
}): boolean {
  return parseTriStateFlag(input.envRaw) === true && input.dbValue !== false;
}

export function resolveBtcpayEnabled(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
}): boolean {
  return resolveSoftBooleanFlag({
    envRaw: input.envRaw,
    dbValue: input.dbValue,
    defaultValue: true,
  });
}

export function resolveStripeSubscriptionsEnabled(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
  deploymentIsSaas: boolean;
}): boolean {
  if (!input.deploymentIsSaas) return false;
  return resolveSoftBooleanFlag({
    envRaw: input.envRaw,
    dbValue: input.dbValue,
    defaultValue: false,
  });
}

export function resolveSocialLoginEnabled(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
  deploymentIsSaas: boolean;
}): boolean {
  if (!input.deploymentIsSaas) return false;
  return resolveSoftBooleanFlag({
    envRaw: input.envRaw,
    dbValue: input.dbValue,
    defaultValue: false,
  });
}

/**
 * Per-provider SaaS Google / Apple login.
 * `SOCIAL_LOGIN_ENABLED=false` hard-off for both. Provider DB flag wins
 * when set; otherwise inherit legacy `socialLoginEnabled` so an existing
 * combined Social-on still enables both until Ops sets one provider.
 */
export function resolveProviderSocialLoginEnabled(input: {
  envRaw?: string | null;
  dbProviderValue: boolean | null | undefined;
  dbLegacySocialValue: boolean | null | undefined;
  deploymentIsSaas: boolean;
}): boolean {
  if (!input.deploymentIsSaas) return false;
  return resolveSoftBooleanFlag({
    envRaw: input.envRaw,
    dbValue: input.dbProviderValue ?? input.dbLegacySocialValue ?? null,
    defaultValue: false,
  });
}

/**
 * Platform Esplora resolution with diagnostics.
 * 1) Ops DB override when set and valid (HTTPS, SSRF-checked — never allowHttp)
 * 2) env URL when valid (optional allowHttp for sovereign/dev LAN)
 * 3) caller default (mempool.space unless `defaultUrl` is set)
 *
 * Invalid higher-priority values are ignored (not used) and reported.
 */
export type PlatformEsploraResolution = {
  baseUrl: string;
  source: PlatformEsploraSource;
  /** Higher-priority override was set but rejected (SSRF / scheme / parse). */
  ignoredPriority?: "ops" | "env";
  ignoredMessage?: string;
};

export function resolvePlatformEsploraResolution(input: {
  envRaw?: string | null;
  dbValue: string | null | undefined;
  defaultUrl?: string;
  /**
   * When true, env path may use http:// (sovereign LAN / local only).
   * Ops DB overrides always require https.
   */
  allowHttpEnv?: boolean;
}): PlatformEsploraResolution {
  const fallback = (
    input.defaultUrl ?? DEFAULT_PLATFORM_ESPLORA_BASE_URL
  ).replace(/\/+$/, "");

  let ignoredPriority: "ops" | "env" | undefined;
  let ignoredMessage: string | undefined;

  if (input.dbValue?.trim()) {
    const parsed = parseBtcEsploraBaseUrl(input.dbValue);
    if (parsed.ok) {
      return { baseUrl: parsed.baseUrl, source: "ops" };
    }
    ignoredPriority = "ops";
    ignoredMessage = parsed.message;
  }

  if (input.envRaw?.trim()) {
    const parsed = parseBtcEsploraBaseUrl(input.envRaw, {
      allowHttp: Boolean(input.allowHttpEnv),
      allowPrivateHosts: Boolean(input.allowHttpEnv),
    });
    if (parsed.ok) {
      return {
        baseUrl: parsed.baseUrl,
        source: "env",
        ignoredPriority,
        ignoredMessage,
      };
    }
    // Prefer reporting env rejection if Ops was not already bad.
    if (!ignoredPriority) {
      ignoredPriority = "env";
      ignoredMessage = parsed.message;
    }
  }

  return {
    baseUrl: fallback,
    source: "default",
    ignoredPriority,
    ignoredMessage,
  };
}

/** Convenience: base URL only. */
export function resolvePlatformEsploraBaseUrl(input: {
  envRaw?: string | null;
  dbValue: string | null | undefined;
  defaultUrl?: string;
  allowHttpEnv?: boolean;
}): string {
  return resolvePlatformEsploraResolution(input).baseUrl;
}

export function resolvePlatformEsploraSource(input: {
  envRaw?: string | null;
  dbValue: string | null | undefined;
  allowHttpEnv?: boolean;
}): PlatformEsploraSource {
  return resolvePlatformEsploraResolution(input).source;
}

/**
 * Registration soft gate (aligned with other platform flags):
 * 1) env explicit false → hard closed (deploy kill switch)
 * 2) Ops/DB non-null → Ops
 * 3) env explicit true → open
 * 4) modeDefault (saas prod open, sovereign prod closed, …)
 *
 * So Ops can soft-close signup even when REGISTRATION_ENABLED=true on Vercel;
 * only env=false hard-kills open Ops.
 */
export function resolveRegistrationWithPlatform(input: {
  registrationEnabledEnv?: string | null;
  allowRegistrationEnv?: string | null;
  dbValue: boolean | null | undefined;
  modeDefault: boolean;
}): boolean {
  const env =
    parseTriStateFlag(input.registrationEnabledEnv) ??
    parseTriStateFlag(input.allowRegistrationEnv);
  return resolveSoftBooleanFlag({
    envRaw: env === undefined ? undefined : env ? "true" : "false",
    dbValue: input.dbValue,
    defaultValue: input.modeDefault,
  });
}

/**
 * Turnstile kill switch. Ops can only disable; keys remain deploy-time.
 * 1) keys missing → false (cannot enforce)
 * 2) env explicit false (`TURNSTILE_ENABLED`) → hard off
 * 3) Ops DB false → kill
 * 4) else true when configured (cold/null DB stays on — fail closed)
 */
export function resolveTurnstileEnforced(input: {
  configured: boolean;
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
}): boolean {
  if (!input.configured) return false;
  return resolveSoftBooleanFlag({
    envRaw: input.envRaw,
    dbValue: input.dbValue,
    defaultValue: true,
  });
}

/** Übersicht fact phrasing is off unless Ops switched it on explicitly. */
export function isOverviewInsightsPhrasingOn(
  flags: Pick<PlatformRuntimeFlags, "overviewInsightsPhrasing">,
): boolean {
  return flags.overviewInsightsPhrasing === true;
}

/** Datenexport restore is off unless Ops switched it on explicitly (SaaS). */
export function isDataExportRestoreOn(
  flags: Pick<PlatformRuntimeFlags, "dataExportRestore">,
): boolean {
  return flags.dataExportRestore === true;
}

/**
 * Effective Datenexport ZIP restore gate across both deployment modes.
 * - SaaS: Ops DB flag must be explicitly true (unchanged).
 * - Sovereign: on by default (since /ops is 404), overridable via
 *   `DATA_EXPORT_RESTORE_ENABLED=false` (env hard-off) or DB override.
 */
export function resolveDataExportRestoreEnabled(input: {
  flags: Pick<PlatformRuntimeFlags, "dataExportRestore">;
  deploymentIsSovereign: boolean;
  envRaw?: string | null;
}): boolean {
  if (!input.deploymentIsSovereign) {
    return isDataExportRestoreOn(input.flags);
  }
  return resolveSoftBooleanFlag({
    envRaw: input.envRaw,
    dbValue: input.flags.dataExportRestore,
    defaultValue: true,
  });
}

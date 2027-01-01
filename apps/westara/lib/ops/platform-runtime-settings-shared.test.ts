import { describe, expect, it } from "vitest";

import { XBT_PLATFORM_ESPLORA_DEFAULT } from "@/lib/captain/accounts/btc-wallet-chain-shared";

import {
  buildPlatformPolicyPatch,
  DEFAULT_PLATFORM_ESPLORA_BASE_URL,
  emptyPlatformRuntimeSettings,
  mergePlatformRuntimeConnectorsPatch,
  normalizePlatformRuntimeBilling,
  normalizePlatformRuntimeBtcWatch,
  normalizePlatformRuntimeFlags,
  normalizePlatformRuntimeSettings,
  normalizePresentSectionKeys,
  type PlatformRuntimeSettings,
  platformRuntimeSettingsEqual,
  referralRewardsEnvHardOff,
  resolveBtcpayEnabled,
  resolveDataExportRestoreEnabled,
  resolveNumberPolicy,
  resolveOptionalPositiveNumber,
  resolvePlatformEsploraBaseUrl,
  resolvePlatformEsploraResolution,
  resolvePlatformEsploraSource,
  resolvePlatformGrokEnabled,
  resolveProviderSocialLoginEnabled,
  resolveReferralRewardsEnabled,
  resolveRegistrationWithPlatform,
  resolveSocialLoginEnabled,
  resolveSoftBooleanFlag,
  resolveStripeSubscriptionsEnabled,
  resolveTurnstileEnforced,
} from "@/lib/ops/platform-runtime-settings-shared";

describe("resolveSoftBooleanFlag", () => {
  it("env false hard-kills even when DB is true", () => {
    expect(
      resolveSoftBooleanFlag({
        envRaw: "false",
        dbValue: true,
        defaultValue: true,
      }),
    ).toBe(false);
  });

  it("uses DB when env unset", () => {
    expect(
      resolveSoftBooleanFlag({
        envRaw: undefined,
        dbValue: true,
        defaultValue: false,
      }),
    ).toBe(true);
  });

  it("uses env true when DB null", () => {
    expect(
      resolveSoftBooleanFlag({
        envRaw: "true",
        dbValue: null,
        defaultValue: false,
      }),
    ).toBe(true);
  });

  it("falls back to default", () => {
    expect(
      resolveSoftBooleanFlag({
        envRaw: undefined,
        dbValue: null,
        defaultValue: true,
      }),
    ).toBe(true);
  });
});

describe("resolveReferralRewardsEnabled", () => {
  const cases: Array<{
    envRaw: string | null | undefined;
    dbValue: boolean | null;
    expected: boolean;
  }> = [
    { envRaw: undefined, dbValue: null, expected: true },
    { envRaw: undefined, dbValue: false, expected: false },
    { envRaw: undefined, dbValue: true, expected: true },
    { envRaw: "", dbValue: true, expected: true },
    { envRaw: "false", dbValue: true, expected: false },
    { envRaw: "0", dbValue: true, expected: false },
    { envRaw: "no", dbValue: true, expected: false },
    { envRaw: "yes", dbValue: true, expected: true },
    { envRaw: "true", dbValue: null, expected: true },
    { envRaw: "true", dbValue: false, expected: false },
    { envRaw: "1", dbValue: null, expected: true },
    { envRaw: "true", dbValue: true, expected: true },
    { envRaw: "1", dbValue: true, expected: true },
    { envRaw: "TRUE", dbValue: true, expected: true },
    { envRaw: " true ", dbValue: true, expected: true },
  ];

  it.each(cases)(
    "env $envRaw × ops $dbValue → $expected",
    ({ envRaw, dbValue, expected }) => {
      expect(resolveReferralRewardsEnabled({ envRaw, dbValue })).toBe(expected);
    },
  );

  it("defaults on when Ops has not stored a value", () => {
    expect(
      resolveReferralRewardsEnabled({ envRaw: "true", dbValue: null }),
    ).toBe(true);
    expect(
      resolveSoftBooleanFlag({
        envRaw: "true",
        dbValue: null,
        defaultValue: false,
      }),
    ).toBe(true);
  });

  it("follows Ops when the env hard-off is unset", () => {
    expect(
      resolveReferralRewardsEnabled({ envRaw: undefined, dbValue: true }),
    ).toBe(true);
    expect(
      resolveReferralRewardsEnabled({ envRaw: undefined, dbValue: false }),
    ).toBe(false);
  });

  it("treats explicit false/0/no as the control hard-off, not unset", () => {
    expect(referralRewardsEnvHardOff(undefined)).toBe(false);
    expect(referralRewardsEnvHardOff("")).toBe(false);
    expect(referralRewardsEnvHardOff("true")).toBe(false);
    expect(referralRewardsEnvHardOff("false")).toBe(true);
    expect(referralRewardsEnvHardOff("0")).toBe(true);
    expect(referralRewardsEnvHardOff("no")).toBe(true);
  });
});

describe("resolvePlatformGrokEnabled", () => {
  it("defaults off", () => {
    expect(resolvePlatformGrokEnabled({ envRaw: null, dbValue: null })).toBe(
      false,
    );
  });

  it("DB on without env", () => {
    expect(resolvePlatformGrokEnabled({ envRaw: null, dbValue: true })).toBe(
      true,
    );
  });
});

describe("resolveBtcpayEnabled", () => {
  it("defaults on", () => {
    expect(resolveBtcpayEnabled({ envRaw: null, dbValue: null })).toBe(true);
  });
});

describe("resolveStripeSubscriptionsEnabled", () => {
  it("false when not saas", () => {
    expect(
      resolveStripeSubscriptionsEnabled({
        envRaw: "true",
        dbValue: true,
        deploymentIsSaas: false,
      }),
    ).toBe(false);
  });
});

describe("resolveSocialLoginEnabled", () => {
  it("sovereign/not saas → false even if env true and db true", () => {
    expect(
      resolveSocialLoginEnabled({
        envRaw: "true",
        dbValue: true,
        deploymentIsSaas: false,
      }),
    ).toBe(false);
  });

  it("env false beats Ops true", () => {
    expect(
      resolveSocialLoginEnabled({
        envRaw: "false",
        dbValue: true,
        deploymentIsSaas: true,
      }),
    ).toBe(false);
  });

  it("Ops true when env unset", () => {
    expect(
      resolveSocialLoginEnabled({
        envRaw: undefined,
        dbValue: true,
        deploymentIsSaas: true,
      }),
    ).toBe(true);
  });

  it("env true when Ops null", () => {
    expect(
      resolveSocialLoginEnabled({
        envRaw: "true",
        dbValue: null,
        deploymentIsSaas: true,
      }),
    ).toBe(true);
  });

  it("both unset → false (default off)", () => {
    expect(
      resolveSocialLoginEnabled({
        envRaw: undefined,
        dbValue: null,
        deploymentIsSaas: true,
      }),
    ).toBe(false);
  });
});

describe("resolveProviderSocialLoginEnabled", () => {
  const saas = { deploymentIsSaas: true as const };

  it("sovereign → false even if provider and legacy are true", () => {
    expect(
      resolveProviderSocialLoginEnabled({
        ...saas,
        deploymentIsSaas: false,
        envRaw: "true",
        dbProviderValue: true,
        dbLegacySocialValue: true,
      }),
    ).toBe(false);
  });

  it("env false beats provider true", () => {
    expect(
      resolveProviderSocialLoginEnabled({
        ...saas,
        envRaw: "false",
        dbProviderValue: true,
        dbLegacySocialValue: true,
      }),
    ).toBe(false);
  });

  it("explicit provider true with legacy false → on", () => {
    expect(
      resolveProviderSocialLoginEnabled({
        ...saas,
        envRaw: undefined,
        dbProviderValue: true,
        dbLegacySocialValue: false,
      }),
    ).toBe(true);
  });

  it("explicit provider false with legacy true → off", () => {
    expect(
      resolveProviderSocialLoginEnabled({
        ...saas,
        envRaw: undefined,
        dbProviderValue: false,
        dbLegacySocialValue: true,
      }),
    ).toBe(false);
  });

  it("null provider inherits legacy Social on", () => {
    expect(
      resolveProviderSocialLoginEnabled({
        ...saas,
        envRaw: undefined,
        dbProviderValue: null,
        dbLegacySocialValue: true,
      }),
    ).toBe(true);
  });

  it("both unset → false (default off)", () => {
    expect(
      resolveProviderSocialLoginEnabled({
        ...saas,
        envRaw: undefined,
        dbProviderValue: null,
        dbLegacySocialValue: null,
      }),
    ).toBe(false);
  });
});

describe("resolveRegistrationWithPlatform", () => {
  it("env hard-off wins over Ops open", () => {
    expect(
      resolveRegistrationWithPlatform({
        registrationEnabledEnv: "false",
        dbValue: true,
        modeDefault: true,
      }),
    ).toBe(false);
  });

  it("Ops can soft-close even when env is true", () => {
    expect(
      resolveRegistrationWithPlatform({
        registrationEnabledEnv: "true",
        dbValue: false,
        modeDefault: true,
      }),
    ).toBe(false);
  });

  it("Ops can soft-open when env unset", () => {
    expect(
      resolveRegistrationWithPlatform({
        registrationEnabledEnv: undefined,
        allowRegistrationEnv: undefined,
        dbValue: true,
        modeDefault: false,
      }),
    ).toBe(true);
  });

  it("DB when env unset", () => {
    expect(
      resolveRegistrationWithPlatform({
        registrationEnabledEnv: undefined,
        allowRegistrationEnv: undefined,
        dbValue: false,
        modeDefault: true,
      }),
    ).toBe(false);
  });

  it("mode default when both unset", () => {
    expect(
      resolveRegistrationWithPlatform({
        dbValue: null,
        modeDefault: true,
      }),
    ).toBe(true);
  });

  it("env true when Ops null", () => {
    expect(
      resolveRegistrationWithPlatform({
        registrationEnabledEnv: "true",
        dbValue: null,
        modeDefault: false,
      }),
    ).toBe(true);
  });
});

describe("resolveTurnstileEnforced", () => {
  it("cannot enable without keys even when Ops is on", () => {
    expect(
      resolveTurnstileEnforced({
        configured: false,
        envRaw: "true",
        dbValue: true,
      }),
    ).toBe(false);
  });

  it("defaults on when configured and Ops unset (fail closed)", () => {
    expect(
      resolveTurnstileEnforced({
        configured: true,
        envRaw: undefined,
        dbValue: null,
      }),
    ).toBe(true);
  });

  it("Ops can kill when keys are present", () => {
    expect(
      resolveTurnstileEnforced({
        configured: true,
        envRaw: "true",
        dbValue: false,
      }),
    ).toBe(false);
  });

  it("env hard-off wins over Ops on", () => {
    expect(
      resolveTurnstileEnforced({
        configured: true,
        envRaw: "false",
        dbValue: true,
      }),
    ).toBe(false);
  });
});

describe("resolveNumberPolicy / amounts", () => {
  it("prefers DB over env", () => {
    expect(
      resolveNumberPolicy({
        dbValue: 14,
        envRaw: "34",
        defaultValue: 34,
        min: 0,
        max: 365,
        int: true,
      }),
    ).toBe(14);
  });

  it("amount null when neither set", () => {
    expect(
      resolveOptionalPositiveNumber({ dbValue: null, envRaw: undefined }),
    ).toBeNull();
  });

  it("amount from env", () => {
    expect(
      resolveOptionalPositiveNumber({ dbValue: null, envRaw: "12.99" }),
    ).toBe(12.99);
  });
});

describe("normalizePlatformRuntimeSettings", () => {
  it("leaves stripe mode absent until the row names one", () => {
    expect(emptyPlatformRuntimeSettings().billing.stripeMode).toBeNull();
    expect(normalizePlatformRuntimeBilling(undefined).stripeMode).toBeNull();
    expect(
      normalizePlatformRuntimeBilling({ stripeMode: "nope" }).stripeMode,
    ).toBeNull();
    expect(
      normalizePlatformRuntimeBilling({ stripeMode: "sandbox" }).stripeMode,
    ).toBe("sandbox");
    expect(
      normalizePlatformRuntimeBilling({ stripeMode: "live" }).stripeMode,
    ).toBe("live");
  });

  it("defaults Google/Apple login flags to null", () => {
    const n = normalizePlatformRuntimeFlags({});
    expect(n.googleLoginEnabled).toBeNull();
    expect(n.appleLoginEnabled).toBeNull();
    expect(n.passkeysEnabled).toBeNull();
    expect(n.calmOnboardingEnabled).toBeNull();
    expect(n.socialLoginEnabled).toBeNull();
    expect(n.dataExportRestore).toBeNull();
    expect(n.overviewInsightsPhrasing).toBeNull();
    expect(n.referralRewardsEnabled).toBeNull();
  });

  it("strips invalid numbers", () => {
    const n = normalizePlatformRuntimeSettings({
      billing: {
        stripeMode: "live",
        saasTrialDays: 9999 as unknown as null,
        btcpayAmountProEur: -1 as unknown as null,
        btcpayAmountFamilyEur: null,
        btcpayPeriodDays: null,
        btcpayRenewalLeadDays: null,
        btcpayGraceDays: null,
      },
    });
    expect(n.billing.saasTrialDays).toBeNull();
    expect(n.billing.btcpayAmountProEur).toBeNull();
  });

  it("normalizes valid platform Esplora URL and drops SSRF-blocked hosts", () => {
    const ok = normalizePlatformRuntimeSettings({
      btcWatch: {
        platformEsploraUrl: "https://mempool.space/api/",
      } as never,
    });
    expect(ok.btcWatch.platformEsploraUrl).toBe("https://mempool.space/api");
    expect(ok.btcWatch.xbtPlatformEsploraUrl).toBeNull();

    const blocked = normalizePlatformRuntimeSettings({
      btcWatch: {
        platformEsploraUrl: "https://127.0.0.1/api",
      } as never,
    });
    expect(blocked.btcWatch.platformEsploraUrl).toBeNull();
  });
});

describe("normalizePresentSectionKeys", () => {
  it("only returns keys present on the patch (no sibling null wipe)", () => {
    const partial = normalizePresentSectionKeys(
      { platformEsploraUrl: "https://mempool.space/api/" },
      normalizePlatformRuntimeBtcWatch,
    );
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(partial.value).toEqual({
      platformEsploraUrl: "https://mempool.space/api",
    });
    expect(partial.value).not.toHaveProperty("syncEnabled");
    expect(partial.value).not.toHaveProperty("maxAccountsPerUser");
  });

  it("preserves intentional null clears", () => {
    const partial = normalizePresentSectionKeys(
      { enablePlatformGrok: null },
      normalizePlatformRuntimeFlags,
    );
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(partial.value).toEqual({ enablePlatformGrok: null });
  });

  it("ignores undefined keys", () => {
    const partial = normalizePresentSectionKeys(
      { syncEnabled: true, maxAccountsPerUser: undefined },
      normalizePlatformRuntimeBtcWatch,
    );
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(partial.value).toEqual({ syncEnabled: true });
  });

  it("rejects out-of-range numbers instead of silent null-clear", () => {
    const partial = normalizePresentSectionKeys(
      { saasTrialDays: 9999 },
      normalizePlatformRuntimeBilling,
    );
    expect(partial.ok).toBe(false);
    if (partial.ok) return;
    expect(partial.key).toBe("saasTrialDays");
  });

  it("rejects non-integer for int fields", () => {
    const partial = normalizePresentSectionKeys(
      { maxAccountsPerUser: 3.5 },
      normalizePlatformRuntimeBtcWatch,
    );
    expect(partial.ok).toBe(false);
  });

  it("rejects SSRF-blocked Esplora instead of clearing", () => {
    const partial = normalizePresentSectionKeys(
      { platformEsploraUrl: "https://127.0.0.1/api" },
      normalizePlatformRuntimeBtcWatch,
    );
    expect(partial.ok).toBe(false);
    if (partial.ok) return;
    expect(partial.key).toBe("platformEsploraUrl");
  });
});

describe("resolvePlatformEsploraBaseUrl / source", () => {
  it("prefers Ops DB over env", () => {
    expect(
      resolvePlatformEsploraBaseUrl({
        dbValue: "https://blockstream.info/api",
        envRaw: "https://mempool.space/api",
      }),
    ).toBe("https://blockstream.info/api");
    expect(
      resolvePlatformEsploraSource({
        dbValue: "https://blockstream.info/api",
        envRaw: "https://mempool.space/api",
      }),
    ).toBe("ops");
  });

  it("uses env when Ops unset (SSRF-validated)", () => {
    expect(
      resolvePlatformEsploraBaseUrl({
        dbValue: null,
        envRaw: "https://example.com/api",
      }),
    ).toBe("https://example.com/api");
    expect(
      resolvePlatformEsploraSource({
        dbValue: null,
        envRaw: "https://example.com/api",
      }),
    ).toBe("env");
  });

  it("ignores private env URL without allowHttpEnv (SaaS-strict)", () => {
    const r = resolvePlatformEsploraResolution({
      dbValue: null,
      envRaw: "https://127.0.0.1/api",
      allowHttpEnv: false,
    });
    expect(r.source).toBe("default");
    expect(r.baseUrl).toBe(DEFAULT_PLATFORM_ESPLORA_BASE_URL);
    expect(r.ignoredPriority).toBe("env");
  });

  it("allows http and local/LAN env when allowHttpEnv (sovereign/dev), while still blocking cloud metadata", () => {
    const loop = resolvePlatformEsploraResolution({
      dbValue: null,
      envRaw: "http://127.0.0.1:3000/api",
      allowHttpEnv: true,
    });
    expect(loop.source).toBe("env");
    expect(loop.baseUrl).toBe("http://127.0.0.1:3000/api");

    const metadata = resolvePlatformEsploraResolution({
      dbValue: null,
      envRaw: "http://169.254.169.254/latest/meta-data",
      allowHttpEnv: true,
    });
    expect(metadata.source).toBe("default");
    expect(metadata.ignoredPriority).toBe("env");
  });

  it("reports corrupt Ops override and falls through to env", () => {
    const r = resolvePlatformEsploraResolution({
      dbValue: "https://127.0.0.1/api",
      envRaw: "https://mempool.space/api",
    });
    expect(r.source).toBe("env");
    expect(r.baseUrl).toBe("https://mempool.space/api");
    expect(r.ignoredPriority).toBe("ops");
  });

  it("falls back to mempool default", () => {
    expect(resolvePlatformEsploraBaseUrl({ dbValue: null, envRaw: null })).toBe(
      DEFAULT_PLATFORM_ESPLORA_BASE_URL,
    );
    expect(
      resolvePlatformEsploraSource({ dbValue: null, envRaw: undefined }),
    ).toBe("default");
  });

  it("uses the BLAKE2b default when the caller names xbt.westara.io", () => {
    expect(XBT_PLATFORM_ESPLORA_DEFAULT).toBe("https://xbt.westara.io/api");
    expect(
      resolvePlatformEsploraBaseUrl({
        dbValue: null,
        envRaw: null,
        defaultUrl: "https://xbt.westara.io/api",
      }),
    ).toBe("https://xbt.westara.io/api");
    expect(
      resolvePlatformEsploraBaseUrl({
        dbValue: "https://example.com/api/",
        envRaw: null,
        defaultUrl: "https://xbt.westara.io/api",
      }),
    ).toBe("https://example.com/api");
  });
});

describe("buildPlatformPolicyPatch", () => {
  const draft: PlatformRuntimeSettings = {
    ...emptyPlatformRuntimeSettings(),
    flags: {
      enablePlatformGrok: true,
      mcpConnectorEnabled: null,
      registrationEnabled: false,
      turnstileEnforced: null,
      stripeSubscriptionsEnabled: true,
      referralRewardsEnabled: true,
      btcpayEnabled: false,
      socialLoginEnabled: null,
      googleLoginEnabled: null,
      appleLoginEnabled: null,
      passkeysEnabled: false,
      calmOnboardingEnabled: true,
      overviewInsightsPhrasing: null,
      dataExportRestore: null,
    },
    billing: {
      stripeMode: "live",
      saasTrialDays: 14,
      btcpayAmountProEur: 12.99,
      btcpayAmountFamilyEur: 17.99,
      btcpayPeriodDays: 30,
      btcpayRenewalLeadDays: 5,
      btcpayGraceDays: 3,
    },
    btcWatch: {
      ...emptyPlatformRuntimeSettings().btcWatch,
      syncEnabled: true,
      platformEsploraUrl: "https://mempool.space/api",
    },
  };

  it("billingStripe only includes Stripe keys", () => {
    const p = buildPlatformPolicyPatch("billingStripe", draft);
    expect(Object.keys(p.flags ?? {}).sort()).toEqual([
      "referralRewardsEnabled",
      "stripeSubscriptionsEnabled",
    ]);
    expect(Object.keys(p.billing ?? {}).sort()).toEqual(["saasTrialDays"]);
    expect(p.btcWatch).toBeUndefined();
    expect(p.flags?.stripeSubscriptionsEnabled).toBe(true);
    expect(p.flags?.referralRewardsEnabled).toBe(true);
    expect(p.billing?.saasTrialDays).toBe(14);
  });

  it("billingBtcpay only includes BTCPay keys", () => {
    const p = buildPlatformPolicyPatch("billingBtcpay", draft);
    expect(Object.keys(p.flags ?? {}).sort()).toEqual(["btcpayEnabled"]);
    expect(Object.keys(p.billing ?? {}).sort()).toEqual([
      "btcpayAmountFamilyEur",
      "btcpayAmountProEur",
      "btcpayGraceDays",
      "btcpayPeriodDays",
      "btcpayRenewalLeadDays",
    ]);
    expect(p.billing?.saasTrialDays).toBeUndefined();
    expect(p.btcWatch).toBeUndefined();
  });

  it("flags includes Platform Grok and overview insights phrasing", () => {
    const p = buildPlatformPolicyPatch("flags", draft);
    expect(Object.keys(p.flags ?? {}).sort()).toEqual([
      "dataExportRestore",
      "enablePlatformGrok",
      "mcpConnectorEnabled",
      "overviewInsightsPhrasing",
    ]);
    expect(p.flags?.enablePlatformGrok).toBe(true);
    expect(p.flags?.mcpConnectorEnabled).toBeNull();
    expect(p.flags?.overviewInsightsPhrasing).toBeNull();
    expect(p.flags?.dataExportRestore).toBeNull();
    expect(p.flags).not.toHaveProperty("stripeSubscriptionsEnabled");
    expect(p.flags).not.toHaveProperty("referralRewardsEnabled");
    expect(p.flags).not.toHaveProperty("btcpayEnabled");
    expect(p.flags).not.toHaveProperty("registrationEnabled");
    expect(p.flags).not.toHaveProperty("turnstileEnforced");
    expect(p.flags).not.toHaveProperty("socialLoginEnabled");
    expect(p.flags).not.toHaveProperty("googleLoginEnabled");
    expect(p.flags).not.toHaveProperty("appleLoginEnabled");
    expect(p.flags).not.toHaveProperty("passkeysEnabled");
    expect(p.flags).not.toHaveProperty("calmOnboardingEnabled");
    expect(p.billing).toBeUndefined();
    expect(p.btcWatch).toBeUndefined();
  });

  it("billing (full) includes both rails without wiping-style full object dump", () => {
    const p = buildPlatformPolicyPatch("billing", draft);
    expect(p.flags?.stripeSubscriptionsEnabled).toBe(true);
    expect(p.flags?.referralRewardsEnabled).toBe(true);
    expect(p.flags?.btcpayEnabled).toBe(false);
    expect(p.flags?.enablePlatformGrok).toBeUndefined();
    expect(p.billing?.saasTrialDays).toBe(14);
    expect(p.billing?.btcpayAmountProEur).toBe(12.99);
    expect(p.btcWatch).toBeUndefined();
  });

  it("btcWatch only sends btcWatch section", () => {
    const p = buildPlatformPolicyPatch("btcWatch", draft);
    expect(p.flags).toBeUndefined();
    expect(p.billing).toBeUndefined();
    expect(p.btcWatch?.platformEsploraUrl).toBe("https://mempool.space/api");
  });
});

describe("mergePlatformRuntimeConnectorsPatch", () => {
  it("deep-merges one provider without wiping siblings", () => {
    const current = emptyPlatformRuntimeSettings().connectors;
    current.etoro = { newConnects: true, sync: true };
    const next = mergePlatformRuntimeConnectorsPatch(current, {
      finapi: { newConnects: false },
    });
    expect(next.finapi.newConnects).toBe(false);
    expect(next.finapi.sync).toBeNull();
    expect(next.etoro).toEqual({ newConnects: true, sync: true });
    expect(next.banksapi).toEqual({ newConnects: null, sync: null });
  });
});

describe("platformRuntimeSettingsEqual", () => {
  it("treats cloned empty settings as equal", () => {
    expect(
      platformRuntimeSettingsEqual(
        emptyPlatformRuntimeSettings(),
        emptyPlatformRuntimeSettings(),
      ),
    ).toBe(true);
  });

  it("detects a flag change", () => {
    const a = emptyPlatformRuntimeSettings();
    const b = emptyPlatformRuntimeSettings();
    b.flags.enablePlatformGrok = true;
    expect(platformRuntimeSettingsEqual(a, b)).toBe(false);
  });
});

describe("resolveDataExportRestoreEnabled", () => {
  it("stays gated on Ops flag in SaaS mode", () => {
    expect(
      resolveDataExportRestoreEnabled({
        flags: { dataExportRestore: null },
        deploymentIsSovereign: false,
        envRaw: "true",
      }),
    ).toBe(false);
    expect(
      resolveDataExportRestoreEnabled({
        flags: { dataExportRestore: true },
        deploymentIsSovereign: false,
      }),
    ).toBe(true);
  });

  it("defaults on in sovereign mode unless disabled via env", () => {
    expect(
      resolveDataExportRestoreEnabled({
        flags: { dataExportRestore: null },
        deploymentIsSovereign: true,
      }),
    ).toBe(true);
    expect(
      resolveDataExportRestoreEnabled({
        flags: { dataExportRestore: null },
        deploymentIsSovereign: true,
        envRaw: "false",
      }),
    ).toBe(false);
  });
});

describe("resolvePlatformEsploraResolution sovereign LAN hosts", () => {
  it("accepts LAN IP and .local Esplora URLs when allowHttpEnv is true", () => {
    expect(
      resolvePlatformEsploraResolution({
        envRaw: "http://192.168.1.50:3006/api",
        dbValue: null,
        allowHttpEnv: true,
      }),
    ).toMatchObject({
      baseUrl: "http://192.168.1.50:3006/api",
      source: "env",
    });

    expect(
      resolvePlatformEsploraResolution({
        envRaw: "https://mempool.local/api/",
        dbValue: null,
        allowHttpEnv: true,
      }),
    ).toMatchObject({
      baseUrl: "https://mempool.local/api",
      source: "env",
    });
  });

  it("still rejects private LAN Esplora URLs when allowHttpEnv is false (SaaS)", () => {
    const res = resolvePlatformEsploraResolution({
      envRaw: "https://192.168.1.50:3006/api",
      dbValue: null,
      allowHttpEnv: false,
    });
    expect(res.source).toBe("default");
    expect(res.ignoredPriority).toBe("env");
  });
});

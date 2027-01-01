import type { SelfHostTipAddresses } from "@/lib/captain/feedback/self-host-tips-shared";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";

import type { DeploymentMode } from "./mode-shared";

/** Serializable deployment context passed to the client provider. */
export type DeploymentRuntime = {
  mode: DeploymentMode;
  label: string;
  registrationEnabled: boolean;
  /** SaaS Google button — Ops Google flag + secrets + not Vercel preview. */
  googleLoginEnabled: boolean;
  /** SaaS Apple button — Ops Apple flag + secrets + not Vercel preview. */
  appleLoginEnabled: boolean;
  /** Ops passkey switch. Whether the browser can is checked there. */
  passkeysEnabled: boolean;
  /** Ops switch for the calm sign-up card and first screens. Absent means off. */
  calmOnboardingEnabled?: boolean;
  /** Effective Turnstile enforcement (keys + env + Ops kill). */
  turnstileEnforced: boolean;
  donationsEnabled: boolean;
  subscriptionsEnabled: boolean;
  aiEnabledByDefault: boolean;
  showSovereignBanner: boolean;
  showUpgradePrompts: boolean;
  /** MCP connector — the read-only connector for AI clients. Off by default. */
  mcpConnectorEnabled: boolean;
  /** Ops Datenexport restore. On SaaS requires Ops flag; on sovereign on unless env disables it. */
  dataExportRestoreEnabled: boolean;
  /** Outbound auth/invite email delivery configured (Resend or dev logger). */
  emailDeliveryConfigured?: boolean;
  /**
   * Display-only SaaS price labels — live public GTM offers first,
   * then catalog seed (DEFAULT_OFFER_SEED) — no env display vars.
   */
  /**
   * Self-host tip addresses from server config. Set only on sovereign and only
   * when at least one real (non REPLACE_ME) address exists.
   */
  selfHostTips?: SelfHostTipAddresses | null;
  saasPriceLabels: {
    pro: string | null;
    family: string | null;
  };
};

export type DeploymentClientState = {
  runtime: DeploymentRuntime;
  entitlements: EntitlementSnapshot | null;
};

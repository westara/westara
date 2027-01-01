/** Client-safe Ops Cockpit shared types — monitoring only. */

import type { OpsImportStatsSnapshot } from "@/lib/ops/import-stats-shared";
import type { OpsLiveConnectEffective } from "@/lib/ops/live-connect-ops-shared";
import type { OpsCockpitEarlyAccessPulse } from "@/lib/ops/ops-early-access-pulse-shared";
import type {
  OpsHealthStatus,
  OpsPlatformJobStatus,
} from "@/lib/ops/platform-health-shared";

export type { OpsImportStatsSnapshot };

export type OpsCockpitStackTileId =
  | "database"
  | "auth"
  | "prices"
  | "merchant-logos"
  | "jobs"
  | "ai"
  | "banking"
  | "btc-watch"
  | "etoro-connect"
  | "payment-infra"
  | "import"
  | "errors"
  | "billing"
  | "legal";

/** Auth flags — Cockpit kill switches + `/ops/auth` editor. */
export type OpsCockpitAuthControls = {
  turnstile: {
    enforced: boolean;
    configured: boolean;
    envHardOff: boolean;
  };
  registration: {
    open: boolean;
    envHardOff: boolean;
  };
  social: {
    envHardOff: boolean;
    saas: boolean;
    googleEnabled: boolean;
    appleEnabled: boolean;
    googleSecrets: boolean;
    appleSecrets: boolean;
    preview: boolean;
  };
  passkeys: {
    enabled: boolean;
  };
  calmOnboarding: {
    enabled: boolean;
  };
};

export type OpsCockpitStackTile = {
  id: OpsCockpitStackTileId;
  label: string;
  status: OpsHealthStatus;
  detail: string;
  /**
   * Domain page to open. Null = self-contained on Cockpit (not a link).
   */
  href: string | null;
  /** Sidebar count. Present on Merchant marks when the open queue was read. */
  count?: number;
  /** Present on the Auth tile only. */
  auth?: OpsCockpitAuthControls;
};

export type OpsCockpitAttentionItem = {
  id: string;
  severity: OpsHealthStatus;
  title: string;
  detail: string;
  href: string;
  cta: string;
};

export type OpsCockpitTenantPulse = {
  householdCount: number;
  /** Households owned by e2e-/vitest- @example.com fixtures (not real captains). */
  fixtureHouseholdCount: number;
  /** householdCount − fixtureHouseholdCount. */
  realHouseholdCount: number;
  byPlan: { planId: string; count: number }[];
  byBillingMode: { mode: string; count: number }[];
  /**
   * Households whose owner has null onboardingCompletedAt (excludes fixture owners).
   * Same definition as early-access pulse — comparable to realHouseholdCount.
   */
  onboardingIncomplete: number;
};

export type OpsCockpitFeedbackPulse = {
  newCount: number;
  triagedCount: number;
  totalOpen: number;
  /** New rows from the public website contact form. */
  contactNew: number;
};

export type OpsCockpitSupportPulse = {
  ticketsDue: number;
  ticketsOpen: number;
  ticketsUrgent: number;
  ticketsPrivacy: number;
};

export type OpsCockpitContractsPulse = {
  pendingReview: number;
  slaOverdue: number;
  refundDue: number;
};

export type OpsCockpitBillingPulse = {
  stripeConfigured: boolean;
  subscriptionsEnabled: boolean;
  webhookSecretConfigured: boolean;
  lastWebhookProcessedAt: string | null;
  /** BTCPay / Bitcoin rail readiness. */
  btcpayConfigured: boolean;
  btcpayWebhookConfigured: boolean;
  btcpayReady: boolean;
  stripeReady: boolean;
  status: OpsHealthStatus;
  detail: string;
};

export type { OpsCockpitEarlyAccessPulse };

export type OpsCockpitShortcut = {
  href: string;
  label: string;
  description: string;
};

export type OpsCockpitSections = {
  platform: boolean;
  tenants: boolean;
  support: boolean;
  feedback: boolean;
  contracts: boolean;
  billing: boolean;
  ai: boolean;
  audit: boolean;
  staff: boolean;
};

export type OpsCockpitReconciliationSnapshot = {
  lastRunAt: string | null;
  usersScanned: number;
  mismatchesFound: number;
  healed: number;
};

export type OpsCockpitReport = {
  generatedAt: string;
  /** Short git commit of this deploy. */
  version: string | null;
  /** Public product version (`0.9.0-beta.1`). */
  release: string;
  overallStatus: OpsHealthStatus;
  overallLabel: string;
  overallSummary: string;
  sections: OpsCockpitSections;
  stack: OpsCockpitStackTile[] | null;
  jobs: OpsPlatformJobStatus[] | null;
  attention: OpsCockpitAttentionItem[];
  tenants: OpsCockpitTenantPulse | null;
  support?: OpsCockpitSupportPulse | null;
  feedback: OpsCockpitFeedbackPulse | null;
  contracts?: OpsCockpitContractsPulse | null;
  billing: OpsCockpitBillingPulse | null;
  /** Early-access funnel counts — null when neither tenants nor billing section. */
  earlyAccess: OpsCockpitEarlyAccessPulse | null;
  /**
   * Fleet reconcile last-run — shown under Jobs (not a stack tile).
   * Null without platform:health.
   */
  reconciliation: OpsCockpitReconciliationSnapshot | null;
  /**
   * Portfolio import_jobs + bank file activity (7d).
   * Null without platform:health.
   */
  importHealth: OpsImportStatsSnapshot | null;
  /**
   * Live-connect catalog (AIS + broker). Null without platform:health.
   * Off / not registered stay quiet — radar stays on Open Banking / eToro tiles.
   */
  connectors: OpsLiveConnectEffective[] | null;
};

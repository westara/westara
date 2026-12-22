/**
 * Connect page (Banks + Brokers) — decision strip + ranked tips.
 * Client-safe. No secrets, IBANs, keys, or Logbook rows.
 */

import type { OpsEtoroConnectPlatformSummary } from "@/lib/ops/etoro-connect-ops-shared";
import type { OpsLiveConnectEffective } from "@/lib/ops/live-connect-ops-shared";
import { opsConnectHref } from "@/lib/ops/ops-connect-tabs-shared";
import type {
  OpsHealthStatus,
  OpsOpenBankingPlatformSummary,
  OpsPlatformJobStatus,
} from "@/lib/ops/platform-health-shared";
import { openBankingPlatformStatus } from "@/lib/ops/platform-health-shared";

export type OpsConnectTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
  href?: string;
  cta?: string;
};

export type OpsConnectDecision = {
  status: OpsHealthStatus;
  headline: string;
  detail: string;
  tips: OpsConnectTip[];
  next: OpsConnectTip | null;
};

function worstStatus(statuses: readonly OpsHealthStatus[]): OpsHealthStatus {
  if (statuses.includes("error")) return "error";
  if (statuses.includes("warn")) return "warn";
  return "ok";
}

function sortTips(tips: readonly OpsConnectTip[]): OpsConnectTip[] {
  const rank = { action: 0, warn: 1, info: 2 };
  return [...tips].sort((a, b) => {
    const d = rank[a.severity] - rank[b.severity];
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}

function pickNext(tips: readonly OpsConnectTip[]): OpsConnectTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

/**
 * Connection-level incidents the captain can renew or finish.
 * Stale bookings are a successful Holen with an old booked day — not this count.
 */
function aisNeedsCaptainCount(
  banking: OpsOpenBankingPlatformSummary | null,
): number {
  if (!banking) return 0;
  return (
    banking.errorCount +
    banking.expiredCount +
    banking.reauthSoonCount +
    banking.pendingCount
  );
}

function aisNonErrorNeedsCaptainCount(
  banking: OpsOpenBankingPlatformSummary | null,
): number {
  if (!banking) return 0;
  return banking.expiredCount + banking.reauthSoonCount + banking.pendingCount;
}

export function buildOpsConnectDecision(input: {
  banking: OpsOpenBankingPlatformSummary | null;
  etoro: OpsEtoroConnectPlatformSummary | null;
  aisCronJob?: OpsPlatformJobStatus | null;
  connectors?: readonly OpsLiveConnectEffective[] | null;
}): OpsConnectDecision {
  const tips: OpsConnectTip[] = [];
  const bankingStatus = input.banking
    ? openBankingPlatformStatus(input.banking)
    : "warn";
  const etoroStatus = input.etoro ? input.etoro.status : "warn";
  const status = worstStatus([bankingStatus, etoroStatus]);
  const needsCaptain = aisNeedsCaptainCount(input.banking);
  const otherNeeds = aisNonErrorNeedsCaptainCount(input.banking);
  const finapi = input.connectors?.find((row) => row.id === "finapi");

  if (!input.banking) {
    tips.push({
      id: "ais-unavailable",
      severity: "warn",
      title: "Bank radar did not load",
      detail:
        "Refresh. File import stays first-class until AIS posture returns.",
      href: opsConnectHref("banks"),
      cta: "Banks",
    });
  }

  if (!input.etoro) {
    tips.push({
      id: "etoro-unavailable",
      severity: "warn",
      title: "Broker radar did not load",
      detail:
        "Refresh. CSV import stays first-class until eToro posture returns.",
      href: opsConnectHref("brokers"),
      cta: "Brokers",
    });
  }

  if (input.etoro?.migrationRequired && input.etoro.connectEnabled) {
    tips.push({
      id: "etoro-migration",
      severity: "action",
      title: "eToro migration 0101 missing",
      detail:
        "Connect is blocked until the table exists. CSV import still works.",
      href: opsConnectHref("brokers"),
      cta: "Brokers",
    });
  }

  if (
    input.etoro &&
    !input.etoro.encryptionConfigured &&
    input.etoro.connectEnabled
  ) {
    tips.push({
      id: "encrypt-missing",
      severity: "action",
      title: "Encrypt missing — brokers cannot store keys",
      detail:
        "Set INTEGRATION_SECRETS_KEY on this deployment. Ops never pastes Read keys.",
      href: opsConnectHref("brokers"),
      cta: "Brokers",
    });
  }

  if (input.etoro && input.etoro.errorCount > 0) {
    tips.push({
      id: "etoro-errors",
      severity: "action",
      title: `${input.etoro.errorCount} eToro connection${input.etoro.errorCount === 1 ? "" : "s"} in error`,
      detail:
        "Guide the captain: Accounts → Depot → Sync, or Disconnect + new Read key. Never Write keys.",
      href: opsConnectHref("brokers"),
      cta: "Brokers",
    });
  }

  if (input.banking && input.banking.errorCount > 0) {
    tips.push({
      id: "ais-errors",
      severity: "action",
      title: `${input.banking.errorCount} Open Banking error${input.banking.errorCount === 1 ? "" : "s"}`,
      detail:
        "They Holen again on Accounts. If several tenants fail the same way, check the AIS cron. Ops cannot sign in for them.",
      href: opsConnectHref("banks"),
      cta: "Banks",
    });
  }

  if (otherNeeds > 0) {
    tips.push({
      id: "needs-captain",
      severity: "action",
      title: `${otherNeeds} connection${otherNeeds === 1 ? "" : "s"} need a captain`,
      detail:
        "They renew or Holen on Accounts. Ops cannot do it for them. Counts are on Banks. Incomplete form is not a live error.",
      href: opsConnectHref("banks"),
      cta: "Banks",
    });
  }

  if (input.aisCronJob?.lastRunOutcome === "failure") {
    tips.push({
      id: "ais-cron-failed",
      severity: "action",
      title: "AIS cron failed",
      detail:
        input.aisCronJob.detail || "Last Open Banking sync reported failure.",
      href: "/ops#jobs",
      cta: "Jobs",
    });
  }

  if (finapi?.state === "secrets_missing" && finapi.defaultOnWhenReady) {
    tips.push({
      id: "ais-secrets-missing",
      severity: "warn",
      title: "finAPI secrets missing",
      detail:
        "SaaS AIS is default-on when credentials exist. Set FINAPI_CLIENT_ID / SECRET in Vercel, then redeploy.",
      href: opsConnectHref("banks"),
      cta: "Banks",
    });
  }

  if (
    input.etoro?.connectEnabled &&
    input.etoro.errorCount === 0 &&
    (input.etoro.staleActiveCount > 0 || input.etoro.neverSyncedCount > 0)
  ) {
    tips.push({
      id: "etoro-stale",
      severity: "warn",
      title: "eToro history is stale or never synced",
      detail:
        "Daily cron retries. Partial history often self-heals. CSV remains first-class.",
      href: opsConnectHref("brokers"),
      cta: "Brokers",
    });
  }

  if (input.banking && !input.banking.configured) {
    tips.push({
      id: "ais-unconfigured",
      severity: "warn",
      title: "No AIS aggregator wired",
      detail:
        "File import stays live. Cron skip is healthy until secrets are set.",
      href: opsConnectHref("banks"),
    });
  }

  const sorted = sortTips(tips);
  const next = pickNext(sorted);

  const bits: string[] = [];
  if (input.banking?.configured) bits.push("AIS wired");
  else bits.push("AIS off");
  if (input.etoro?.connectEnabled) bits.push("eToro on");
  else bits.push("eToro off");
  if (needsCaptain > 0) {
    bits.push(
      `${needsCaptain} connection${needsCaptain === 1 ? "" : "s"} need a captain`,
    );
  }

  const headline =
    status === "ok"
      ? "Connect quiet"
      : status === "error"
        ? "Connect critical"
        : "Connect needs attention";

  return {
    status,
    headline,
    detail: bits.join(" · "),
    tips: sorted,
    next,
  };
}

/** Lightweight nav cues derived from the cockpit snapshot (no extra API). */

import type { OpsCockpitReport } from "@/lib/ops/ops-cockpit-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type OpsNavSignal = {
  href: string;
  /** Small count badge (e.g. new feedback). */
  count?: number;
  /** Status for a quiet leading dot (e.g. platform degraded). */
  status?: OpsHealthStatus;
  label: string;
};

/**
 * One Feedback badge for unread mail: new captain notes plus new website
 * messages. The sidebar keeps one signal per path, so a second website href
 * would replace this count. Triaged notes and votes stay off the badge.
 */
export function opsFeedbackNavSignal(
  report: Pick<OpsCockpitReport, "sections" | "feedback">,
): OpsNavSignal | null {
  if (!report.sections.feedback || !report.feedback) return null;
  const notes = report.feedback.newCount;
  const website = report.feedback.contactNew;
  const count = notes + website;
  if (count <= 0) return null;
  const parts: string[] = [];
  if (notes > 0) parts.push(`${notes} new feedback`);
  if (website > 0) parts.push(`${website} new contact`);
  return {
    href: "/ops/feedback",
    count,
    label: parts.join(", "),
  };
}

export function buildOpsNavSignals(
  report: OpsCockpitReport | null | undefined,
): OpsNavSignal[] {
  if (!report) return [];
  const signals: OpsNavSignal[] = [];

  if (report.sections.platform && report.overallStatus !== "ok") {
    signals.push({
      href: "/ops",
      status: report.overallStatus,
      label:
        report.overallStatus === "error"
          ? "Stack critical"
          : "Stack needs attention",
    });
  }

  if (report.sections.platform && report.stack) {
    const authTile = report.stack.find((t) => t.id === "auth");
    if (authTile && authTile.status !== "ok") {
      signals.push({
        href: authTile.href ?? "/ops/auth",
        status: authTile.status,
        label: `Auth ${authTile.status}`,
      });
    }
    const neonTile = report.stack.find((t) => t.id === "database");
    if (neonTile && neonTile.status !== "ok") {
      signals.push({
        href: neonTile.href ?? "/ops/neon",
        status: neonTile.status,
        label: `Database ${neonTile.status}`,
      });
    }
    const marketTile = report.stack.find((t) => t.id === "prices");
    if (marketTile && marketTile.status !== "ok") {
      signals.push({
        href: "/ops/market-data",
        status: marketTile.status,
        label: `Market data ${marketTile.status}`,
      });
    }
    const logoTile = report.stack.find((t) => t.id === "merchant-logos");
    if (logoTile && (logoTile.count ?? 0) > 0) {
      const open = logoTile.count ?? 0;
      signals.push({
        href: "/ops/logos",
        count: open,
        label: open === 1 ? "1 open" : `${open} open`,
      });
    } else if (logoTile && logoTile.status !== "ok") {
      signals.push({
        href: "/ops/logos",
        status: logoTile.status,
        label: `Merchant marks ${logoTile.status}`,
      });
    }
    const btcTile = report.stack.find((t) => t.id === "btc-watch");
    if (btcTile && btcTile.status !== "ok") {
      signals.push({
        href: "/ops/btc",
        status: btcTile.status,
        label: `BTC ${btcTile.status}`,
      });
    }
    const bankingTile = report.stack.find((t) => t.id === "banking");
    if (bankingTile && bankingTile.status !== "ok") {
      signals.push({
        href: "/ops/connect",
        status: bankingTile.status,
        label: `Banks ${bankingTile.status}`,
      });
    }
    const etoroTile = report.stack.find((t) => t.id === "etoro-connect");
    if (etoroTile && etoroTile.status !== "ok") {
      signals.push({
        href: "/ops/connect?tab=brokers",
        status: etoroTile.status,
        label: `Brokers ${etoroTile.status}`,
      });
    }
    const infraTile = report.stack.find((t) => t.id === "payment-infra");
    if (infraTile && infraTile.status !== "ok") {
      signals.push({
        href: infraTile.href ?? "/ops/infra",
        status: infraTile.status,
        label: `Payment infra ${infraTile.status}`,
      });
    }
    const sentryTile = report.stack.find((t) => t.id === "errors");
    if (sentryTile && sentryTile.status !== "ok") {
      signals.push({
        href: "/ops/sentry",
        status: sentryTile.status,
        label: `Sentry ${sentryTile.status}`,
      });
    }
    const legalTile = report.stack.find((t) => t.id === "legal");
    if (legalTile && legalTile.status !== "ok") {
      signals.push({
        href: "/ops/legal",
        status: legalTile.status,
        label: `Legal ${legalTile.status}`,
      });
    }
  }

  if (
    report.sections.support &&
    report.support &&
    report.support.ticketsOpen > 0
  ) {
    const due = report.support.ticketsDue;
    const open = report.support.ticketsOpen;
    const urgent = report.support.ticketsUrgent;
    signals.push({
      href: "/ops/support",
      count: due > 0 ? due : open,
      status: urgent > 0 ? "error" : due > 0 ? "warn" : undefined,
      label:
        urgent > 0
          ? `${urgent} S0–S1, ${open} open`
          : due > 0
            ? `${due} due today`
            : `${open} open`,
    });
  }

  const feedbackSignal = opsFeedbackNavSignal(report);
  if (feedbackSignal) signals.push(feedbackSignal);

  if (
    report.sections.contracts &&
    report.contracts &&
    (report.contracts.pendingReview > 0 || report.contracts.refundDue > 0)
  ) {
    const count =
      report.contracts.pendingReview > 0
        ? report.contracts.pendingReview
        : report.contracts.refundDue;
    signals.push({
      href: "/ops/contracts",
      count,
      status: report.contracts.slaOverdue > 0 ? "error" : "warn",
      label:
        report.contracts.slaOverdue > 0
          ? `${report.contracts.slaOverdue} SLA overdue`
          : `${count} pending review`,
    });
  }

  const aiTile = report.stack?.find((t) => t.id === "ai");
  if (report.sections.ai && aiTile && aiTile.status !== "ok") {
    signals.push({
      href: "/ops/ai",
      status: aiTile.status,
      label: `AI ${aiTile.status}`,
    });
  }

  return signals;
}

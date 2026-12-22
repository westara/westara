"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsStripeDashboardLink } from "@/components/ops/ops-stripe-link";
import { OpsStripeModeSwitch } from "@/components/ops/ops-stripe-mode-switch";
import { StatusPill } from "@/components/ops/status-pill";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  type OpsBillingIntegrationReport,
  stripeModeSecretLine,
} from "@/lib/ops/billing-integration-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import type { OpsStatusKey } from "@/lib/ops/ops-status-tone";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";

export const OPS_BILLING_INTEGRATION_QUERY_KEY = [
  "ops-billing-integration",
] as const;

export type OpsBillingIntegrationSection = "stripe" | "btcpay" | "all";

function statusBadge(
  ok: boolean,
  okLabel = "OK",
  failLabel = "Missing",
  failStatus: OpsStatusKey = "optional_missing",
) {
  return (
    <StatusPill
      status={ok ? "set" : failStatus}
      label={ok ? okLabel : failLabel}
    />
  );
}

function PriceRow({
  label,
  configured,
  priceIdMasked,
  required = false,
}: OpsBillingIntegrationReport["saasPrices"][number] & { required?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{label}</span>
      <span className="flex items-center gap-2 text-sm text-[var(--ops-muted)]">
        {statusBadge(
          configured,
          "Set",
          "Unset",
          required ? "missing_required" : "not_configured",
        )}
        {priceIdMasked ? (
          <span className="font-mono">{priceIdMasked}</span>
        ) : null}
      </span>
    </div>
  );
}

export function useBillingIntegrationReport() {
  return useQuery({
    queryKey: OPS_BILLING_INTEGRATION_QUERY_KEY,
    queryFn: () =>
      fetchOpsReport<OpsBillingIntegrationReport>(
        "/api/ops/billing/integration",
      ),
  });
}

function StripeIntegrationCard({
  report,
}: {
  report: OpsBillingIntegrationReport;
}) {
  const required =
    report.deploymentMode === "saas" ? "missing_required" : "not_configured";
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Stripe</CardTitle>
        <CardDescription>
          Keys, webhook, and price IDs. Trial length is the policy above.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <OpsStripeModeSwitch
          mode={report.stripeAccountMode}
          canSwitch={report.canSwitchStripeMode}
        />
        {report.stripeAccountMode != null ? (
          <p className="text-sm text-[var(--ops-muted)]">
            {stripeModeSecretLine(
              report.stripeAccountMode,
              report.stripeSecretClass,
            )}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {statusBadge(
            report.stripeConfigured,
            "Keys set",
            "Keys unset",
            required,
          )}
          {statusBadge(
            report.webhookSecretConfigured,
            "Webhook set",
            "Webhook unset",
            required,
          )}
        </div>

        <div className="space-y-2">
          <p>
            <span className="text-[var(--ops-muted)]">Webhook URL · </span>
            <span className="font-mono">{report.webhookEndpointUrl}</span>
          </p>
          <p>
            <span className="text-[var(--ops-muted)]">Last webhook · </span>
            {report.lastWebhookProcessedAt
              ? `${formatOpsWhen(report.lastWebhookProcessedAt)} (${report.lastWebhookEventType ?? "unknown"})`
              : "No events processed yet"}
          </p>
        </div>

        {report.deploymentMode === "saas" ? (
          <div className="space-y-2">
            <p className="font-medium">Catalog price IDs</p>
            <div className="space-y-2">
              {report.saasPrices.map((row) => (
                <PriceRow key={row.label} {...row} required />
              ))}
            </div>
          </div>
        ) : null}

        {report.donationStripeEnabled ? (
          <p className="text-sm text-[var(--ops-muted)]">
            Card support charges the amount the supporter chooses. No catalog
            price ID.
          </p>
        ) : null}

        {report.dashboardLinks.length > 0 ? (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {report.dashboardLinks.map((link) => (
              <OpsStripeDashboardLink
                key={link.href}
                href={link.href}
                label={link.label}
              />
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function BtcpayIntegrationCard({
  btcpay,
}: {
  btcpay: OpsBillingIntegrationReport["btcpay"];
}) {
  const required = btcpay.enabled ? "missing_required" : "not_configured";
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">BTCPay</CardTitle>
        <CardDescription>
          URL, store, API key, and webhook. The rail switch, list EUR, and
          lifecycle are the policy above.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {statusBadge(
            btcpay.baseUrlConfigured,
            "URL set",
            "URL unset",
            required,
          )}
          {statusBadge(
            btcpay.storeIdConfigured,
            "Store set",
            "Store unset",
            required,
          )}
          {statusBadge(
            btcpay.apiKeyConfigured,
            "API key set",
            "API key unset",
            required,
          )}
          {statusBadge(
            btcpay.webhookSecretConfigured,
            "Webhook set",
            "Webhook unset",
            required,
          )}
          <OpsMetricChip className="text-sm">
            {btcpay.openInvoiceCount} open invoices
          </OpsMetricChip>
        </div>

        <div className="space-y-2">
          <p>
            <span className="text-[var(--ops-muted)]">Webhook URL · </span>
            <span className="font-mono">{btcpay.webhookEndpointUrl}</span>
          </p>
          <p>
            <span className="text-[var(--ops-muted)]">Last webhook · </span>
            {btcpay.lastWebhookProcessedAt
              ? `${formatOpsWhen(btcpay.lastWebhookProcessedAt)} (${btcpay.lastWebhookEventType ?? "unknown"})`
              : "No events processed yet"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {btcpay.storeDashboardUrl ? (
            <a
              href={btcpay.storeDashboardUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="captain-focus-ring font-medium underline-offset-2 hover:underline"
            >
              Open BTCPay stores
            </a>
          ) : null}
          <Link
            href="/ops/billing"
            className="captain-focus-ring text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
          >
            Grants
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Read-only Stripe / BTCPay wiring cards.
 * Use `section` to render one rail (Payment infra tabs) or both.
 */
export function OpsBillingIntegrationPanel({
  section = "all",
  report,
}: {
  section?: OpsBillingIntegrationSection;
  report: OpsBillingIntegrationReport | undefined;
}) {
  if (!report) return null;
  const showStripe = section === "all" || section === "stripe";
  const showBtcpay = section === "all" || section === "btcpay";

  return (
    <div className="space-y-5">
      {showStripe ? <StripeIntegrationCard report={report} /> : null}
      {showBtcpay ? <BtcpayIntegrationCard btcpay={report.btcpay} /> : null}
    </div>
  );
}

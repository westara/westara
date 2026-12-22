"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  OpsDetailSheet,
  OpsDetailTabPanel,
  OpsDetailTabs,
  OpsSheetEmpty,
  OpsSheetError,
  OpsSheetMetaItem,
  OpsSheetMetaList,
} from "@/components/ops/ops-detail-sheet";
import { OpsPaymentTimeline } from "@/components/ops/ops-payment-timeline";
import { OpsStripeDashboardLink } from "@/components/ops/ops-stripe-link";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
import {
  type ArchivedTenantDetailTab,
  planLabel,
} from "@/components/ops/tenant-search-ui-shared";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCompedUntilLabel } from "@/lib/billing/comped-plan-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen, OPS_STAFF_LOCALE } from "@/lib/ops/ops-time-shared";
import type { OpsArchivedTenantDetail } from "@/lib/ops/tenant-billing-archive-shared";
import {
  formatArchivedAmount,
  formatArchiveReason,
} from "@/lib/ops/tenant-billing-archive-shared";
import type { OpsTenantPaymentsSnapshot } from "@/lib/ops/tenant-payments-shared";

export function ArchivedTenantDetailSheet({
  archiveId,
  open,
  onOpenChange,
}: {
  archiveId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [tab, setTab] = useState<ArchivedTenantDetailTab>("overview");

  const { data, isLoading, error } = useQuery({
    queryKey: ["ops-tenant-archive-detail", archiveId],
    enabled: open && Boolean(archiveId),
    queryFn: () =>
      fetchOpsJson<{ household: OpsArchivedTenantDetail }>(
        `/api/ops/tenants/archive/${archiveId}`,
      ),
  });

  const tenant = data?.household ?? null;
  const compedUntilLabel = tenant
    ? formatCompedUntilLabel(tenant.compedUntil, OPS_STAFF_LOCALE)
    : null;

  const {
    data: payments,
    isLoading: paymentsLoading,
    error: paymentsError,
  } = useQuery({
    queryKey: ["ops-tenant-archive-payments", archiveId],
    enabled: open && tab === "payments" && Boolean(archiveId),
    queryFn: () =>
      fetchOpsJson<OpsTenantPaymentsSnapshot>(
        `/api/ops/tenants/archive/${archiveId}/payments`,
      ),
  });

  const detailTabs = [
    { id: "overview", label: "Overview" },
    { id: "billing", label: "Billing" },
    { id: "payments", label: "Payments" },
  ] as const;

  const sheetTitle =
    isLoading || !tenant
      ? "Archived household"
      : `${tenant.householdName} (deleted)`;

  return (
    <OpsDetailSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setTab("overview");
        onOpenChange(next);
      }}
      title={sheetTitle}
      description="Archived billing snapshot — household was deleted. Open Stripe for invoices and payments."
      size="md"
      loading={isLoading}
      tabs={
        tenant ? (
          <OpsDetailTabs
            tabs={detailTabs}
            activeTab={tab}
            onTabChange={(id) => setTab(id as ArchivedTenantDetailTab)}
            aria-label="Archived household detail sections"
          />
        ) : undefined
      }
    >
      {error ? <OpsSheetError message={error.message} /> : null}
      {!isLoading && !error && !tenant ? (
        <OpsSheetEmpty message="Archive not found." />
      ) : null}
      {tenant ? (
        <OpsDetailTabPanel
          id="overview"
          labelledBy="tab-overview"
          active={tab === "overview"}
        >
          <OpsSheetMetaList>
            <OpsSheetMetaItem label="Status">
              <StatusPill status="warn" label="Deleted household" />
            </OpsSheetMetaItem>
            <OpsSheetMetaItem label="Archive reason">
              {formatArchiveReason(tenant.archiveReason)}
            </OpsSheetMetaItem>
            <OpsSheetMetaItem label="Archived at">
              {formatOpsWhen(tenant.archivedAt)}
            </OpsSheetMetaItem>
            <OpsSheetMetaItem label="Household ID">
              <span className="font-mono text-xs">{tenant.householdId}</span>
            </OpsSheetMetaItem>
            <OpsSheetMetaItem label="Owner">
              <span>{tenant.ownerEmail}</span>
              <span className="mt-1 block font-mono text-[10px] text-[var(--ops-muted)]">
                {tenant.ownerUserId}
              </span>
            </OpsSheetMetaItem>
            <OpsSheetMetaItem label="Household created">
              {formatOpsWhen(tenant.householdCreatedAt)}
            </OpsSheetMetaItem>
          </OpsSheetMetaList>
        </OpsDetailTabPanel>
      ) : null}
      {tenant ? (
        <OpsDetailTabPanel
          id="billing"
          labelledBy="tab-billing"
          active={tab === "billing"}
        >
          <OpsSheetMetaList>
            <OpsSheetMetaItem label="Plan at deletion">
              {planLabel(tenant.planId)} · {tenant.billingMode}
              {tenant.subscriptionStatus ? (
                <span className="text-[var(--ops-muted)]">
                  {" "}
                  ({tenant.subscriptionStatus})
                </span>
              ) : null}
            </OpsSheetMetaItem>
            {tenant.compedNote ? (
              <OpsSheetMetaItem label="Comped note">
                {tenant.compedNote}
              </OpsSheetMetaItem>
            ) : null}
            {compedUntilLabel ? (
              <OpsSheetMetaItem label="Comped until">
                {compedUntilLabel}
              </OpsSheetMetaItem>
            ) : null}
            {tenant.stripeCustomerId ? (
              <OpsSheetMetaItem label="Stripe customer">
                <span className="font-mono text-[10px]">
                  {tenant.stripeCustomerId}
                </span>
              </OpsSheetMetaItem>
            ) : null}
            {tenant.stripeSubscriptionId ? (
              <OpsSheetMetaItem label="Stripe subscription">
                <span className="font-mono text-[10px]">
                  {tenant.stripeSubscriptionId}
                </span>
              </OpsSheetMetaItem>
            ) : null}
            {tenant.stripePrimaryUrl ? (
              <OpsSheetMetaItem label="Stripe dashboard">
                <OpsStripeDashboardLink
                  href={tenant.stripePrimaryUrl}
                  label={tenant.stripePrimaryLabel ?? "Open in Stripe"}
                />
              </OpsSheetMetaItem>
            ) : (
              <p className="text-xs text-[var(--ops-muted)]">
                No Stripe customer was linked when archived.
              </p>
            )}
            {tenant.stripeSubscriptionUrl ? (
              <OpsSheetMetaItem label="Subscription link">
                <OpsStripeDashboardLink
                  href={tenant.stripeSubscriptionUrl}
                  label="Open subscription in Stripe"
                />
              </OpsSheetMetaItem>
            ) : null}
            {tenant.currentPeriodEnd ? (
              <OpsSheetMetaItem label="Period end (snapshot)">
                {formatOpsWhen(tenant.currentPeriodEnd)}
              </OpsSheetMetaItem>
            ) : null}
          </OpsSheetMetaList>
        </OpsDetailTabPanel>
      ) : null}
      {tenant ? (
        <OpsDetailTabPanel
          id="payments"
          labelledBy="tab-payments"
          active={tab === "payments"}
        >
          <OpsPaymentTimeline
            payments={payments}
            isLoading={paymentsLoading}
            error={paymentsError}
            note="Stripe invoices and withdrawal consent. Bitcoin invoices are purged when the household is deleted"
            emptyMessage="No Stripe invoices or withdrawal consent for this household"
          />
          {tenant.donationEvents.length > 0 ? (
            <div className="mt-6 space-y-2">
              <p className="text-sm font-medium">Archived donations</p>
              <OpsTableFrame>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Stripe</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tenant.donationEvents.map((event) => (
                      <TableRow key={event.id}>
                        <TableCell className="text-xs">
                          {formatOpsWhen(event.eventCreatedAt)}
                        </TableCell>
                        <TableCell className="text-xs">{event.kind}</TableCell>
                        <TableCell className="text-xs">
                          {formatArchivedAmount(
                            event.amountCents,
                            event.currency,
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          {event.status}
                        </TableCell>
                        <TableCell className="text-xs">
                          {event.stripePaymentIntentUrl ? (
                            <OpsStripeDashboardLink
                              href={event.stripePaymentIntentUrl}
                              compact
                            />
                          ) : (
                            <span className="text-[var(--ops-muted)]">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </OpsTableFrame>
            </div>
          ) : null}
        </OpsDetailTabPanel>
      ) : null}
    </OpsDetailSheet>
  );
}

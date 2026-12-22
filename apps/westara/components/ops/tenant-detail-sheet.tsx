"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  FeedbackPriorityMark,
  FeedbackStatusPill,
} from "@/components/ops/feedback/feedback-status-pill";
import { OpsCustomerTimeline } from "@/components/ops/ops-customer-timeline";
import {
  OpsConfirmSheet,
  OpsDetailTabPanel,
  OpsDetailTabs,
  OpsSheetEmpty,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsHouseholdAiAutoControl } from "@/components/ops/ops-household-ai-auto-control";
import { OpsHouseholdSupportTickets } from "@/components/ops/ops-household-support-tickets";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsPaymentTimeline } from "@/components/ops/ops-payment-timeline";
import { OpsSessionSecurityPanel } from "@/components/ops/ops-session-security-panel";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsStripeDashboardLink } from "@/components/ops/ops-stripe-link";
import { OwnerNotesOptInPill } from "@/components/ops/owner-notes-opt-in-pill";
import { StatusPill } from "@/components/ops/status-pill";
import { TenantDeleteSheet } from "@/components/ops/tenant-delete-sheet";
import { planLabel } from "@/components/ops/tenant-search-ui-shared";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { CustomerTimelineSnapshot } from "@/lib/ops/customer-timeline-shared";
import { OPS_FEEDBACK_TOPIC_LABELS } from "@/lib/ops/feedback-inbox-shared";
import { compactOpsOpenBankingPlaybookSteps } from "@/lib/ops/ops-open-banking-attention-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  isOpsSupportRef,
  opsSupportTicketPath,
} from "@/lib/ops/ops-support-ticket-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";
import type { OpsTenantPaymentsSnapshot } from "@/lib/ops/tenant-payments-shared";
import {
  buildOpsTenantDetailPath,
  type OpsTenantDetail,
  type OpsTenantDetailTab,
  parseOpsTenantDetailTab,
} from "@/lib/ops/tenant-search-shared";
import {
  formatOpsTenantConnectLoginsBlock,
  formatOpsTenantOpenBankingDetail,
  labelOpsTenantOpenBankingStatus,
  type OpsTenantOpenBankingSummary,
  resolveOpsTenantOpenBankingPlaybook,
} from "@/lib/ops/tenant-support-context-shared";

export function TenantDetailPanel({
  householdId,
  canDelete = false,
  canEditAiAuto = false,
  canViewSupport = false,
}: {
  householdId: string;
  canDelete?: boolean;
  /** Super_admin only — Art. 21 automatic-AI objection. */
  canEditAiAuto?: boolean;
  /** Hilfe & Kontakt rows. support:view only. */
  canViewSupport?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = parseOpsTenantDetailTab(searchParams.get("tab"));
  const ticketParam = searchParams.get("ticket");
  const ticketRef =
    ticketParam && isOpsSupportRef(ticketParam) ? ticketParam : null;
  const queryClient = useQueryClient();

  function onTabChange(next: OpsTenantDetailTab) {
    router.replace(buildOpsTenantDetailPath(householdId, next), {
      scroll: false,
    });
  }
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reopenOnboardingOpen, setReopenOnboardingOpen] = useState(false);
  const [resetPreferenceWizardOpen, setResetPreferenceWizardOpen] =
    useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["ops-tenant-detail", householdId],
    enabled: Boolean(householdId),
    queryFn: () =>
      fetchOpsJson<{ household: OpsTenantDetail }>(
        `/api/ops/tenants/${householdId}`,
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: async (input: {
      confirmEmail: string;
      confirmPhrase: string;
      deleteOwnerAccount: boolean;
    }) => {
      return captainFetchJson<{ message?: string }>(
        `/api/ops/tenants/${householdId}`,
        {
          method: "DELETE",
          body: JSON.stringify(input),
        },
      );
    },
    onSuccess: (body) => {
      toast.success(body?.message ?? "Tenant deleted");
      setDeleteOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["ops-tenant-search"] });
      void queryClient.invalidateQueries({
        queryKey: ["ops-tenant-detail", householdId],
      });
      router.push("/ops/search");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reopenOnboardingMutation = useMutation({
    mutationFn: async () => {
      return captainFetchJson<{ message?: string; alreadyOpen?: boolean }>(
        `/api/ops/tenants/${householdId}/reopen-onboarding`,
        { method: "POST" },
      );
    },
    onSuccess: (body) => {
      toast.success(body?.message ?? "Onboarding reopened");
      setReopenOnboardingOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["ops-tenant-search"] });
      void queryClient.invalidateQueries({
        queryKey: ["ops-tenant-detail", householdId],
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const resetPreferenceWizardMutation = useMutation({
    mutationFn: async () => {
      return captainFetchJson<{
        message?: string;
        alreadyRequired?: boolean;
      }>(`/api/ops/tenants/${householdId}/reset-preference-onboarding`, {
        method: "POST",
      });
    },
    onSuccess: (body) => {
      toast.success(body?.message ?? "Preference wizard reopened");
      setResetPreferenceWizardOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["ops-tenant-search"] });
      void queryClient.invalidateQueries({
        queryKey: ["ops-tenant-detail", householdId],
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const tenant = data?.household ?? null;
  const ctx = tenant?.supportContext;

  const {
    data: payments,
    isLoading: paymentsLoading,
    error: paymentsError,
  } = useQuery({
    queryKey: ["ops-tenant-payments", householdId],
    enabled: tab === "billing" && Boolean(householdId),
    queryFn: () =>
      fetchOpsJson<OpsTenantPaymentsSnapshot>(
        `/api/ops/tenants/${householdId}/payments`,
      ),
  });

  const ownerUserId = tenant?.ownerUserId ?? null;
  const {
    data: customerTimeline,
    isLoading: timelineLoading,
    error: timelineError,
  } = useQuery({
    queryKey: ["ops-customer-timeline", ownerUserId, householdId],
    enabled: tab === "billing" && Boolean(ownerUserId),
    queryFn: () => {
      if (!ownerUserId) throw new Error("Missing user");
      const params = new URLSearchParams({ householdId });
      return fetchOpsJson<CustomerTimelineSnapshot>(
        `/api/ops/users/${ownerUserId}/timeline?${params}`,
      );
    },
  });

  const detailTabs = [
    { id: "overview", label: "Overview" },
    { id: "support", label: "Support" },
    { id: "billing", label: "Billing" },
  ] as const;

  const warnItems =
    ctx?.checklist.filter((item) => item.status === "warn") ?? [];
  const pageTitle = tenant?.householdName ?? "Household";
  const pageDescription = tenant
    ? `${tenant.ownerEmail} · ${planLabel(tenant.planId)}`
    : "Safe metadata only. No portfolio or budget rows.";

  return (
    <>
      <OpsPageHeader
        title={pageTitle}
        description={pageDescription}
        backHref="/ops/search"
        backLabel="Tenants"
        actions={
          ticketRef ? (
            <Link
              href={opsSupportTicketPath(ticketRef, "due")}
              className="inline-flex h-8 items-center rounded-md border border-[var(--ops-border)] px-3 text-sm font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
            >
              {ticketRef}
            </Link>
          ) : null
        }
      />

      {isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading household…</span>
          <Skeleton className="h-16 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error ? (
        <div className="mt-4">
          <OpsErrorCard
            title="Could not load this household"
            message={error.message}
          />
        </div>
      ) : null}

      {!isLoading && !error && !tenant ? (
        <Card className={`${OPS_CARD_CLASS} mt-4`}>
          <CardContent className="py-8 text-sm text-[var(--ops-muted)]">
            Household not found.
          </CardContent>
        </Card>
      ) : null}

      {tenant ? (
        <div className="mt-4 space-y-4">
          <section
            aria-label="Household status"
            className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3 sm:px-5"
          >
            <StatusPill
              status={warnItems.length > 0 ? "warn" : "ok"}
              label={warnItems.length > 0 ? "Warn" : "OK"}
              className={warnItems.length > 0 ? "mt-0.5" : undefined}
            />
            {warnItems.length === 0 ? (
              <p className="text-sm text-[var(--ops-muted)]">No action</p>
            ) : (
              <ul className="m-0 min-w-0 flex-1 list-none divide-y divide-[var(--ops-border)] p-0">
                {warnItems.map((item) => (
                  <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-medium text-[var(--ops-fg)]">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
                      {item.detail}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <OpsDetailTabs
            tabs={detailTabs}
            activeTab={tab}
            onTabChange={(id) => onTabChange(id as OpsTenantDetailTab)}
            aria-label="Household sections"
          />

          <OpsDetailTabPanel
            id="overview"
            labelledBy="tab-overview"
            active={tab === "overview"}
            className="space-y-4"
          >
            <Card className={OPS_CARD_CLASS}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Household</CardTitle>
                <CardDescription>
                  Identity and membership. No portfolio or budget rows.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <OpsSheetMetaList>
                  <OpsSheetMetaItem label="Household ID">
                    <span className="font-mono text-xs">
                      {tenant.householdId}
                    </span>
                  </OpsSheetMetaItem>
                  <OpsSheetMetaItem label="Owner">
                    <span>{tenant.ownerEmail}</span>
                    <span className="mt-1 block font-mono text-sm text-[var(--ops-muted)]">
                      {tenant.ownerUserId}
                    </span>
                  </OpsSheetMetaItem>
                  <OpsSheetMetaItem
                    label="Notes"
                    hint="Owner opt-in for product notes — same buckets as Mail stats"
                  >
                    <OwnerNotesOptInPill state={tenant.ownerNotesOptIn} />
                  </OpsSheetMetaItem>
                  <OpsSheetMetaItem label="Members">
                    {tenant.memberCount}
                    {tenant.pendingInviteCount > 0 ? (
                      <span className="text-[var(--ops-muted)]">
                        {" "}
                        · {tenant.pendingInviteCount} pending invite
                        {tenant.pendingInviteCount === 1 ? "" : "s"}
                      </span>
                    ) : null}
                  </OpsSheetMetaItem>
                  <OpsSheetMetaItem label="Last activity">
                    {formatOpsWhen(tenant.lastActivityAt)}
                  </OpsSheetMetaItem>
                  <OpsSheetMetaItem label="Created">
                    {formatOpsWhen(tenant.householdCreatedAt)}
                  </OpsSheetMetaItem>
                </OpsSheetMetaList>
              </CardContent>
            </Card>
            {canEditAiAuto ? (
              <OpsHouseholdAiAutoControl
                key={`${tenant.aiAuto.aiAutoDisabled}:${tenant.aiAuto.aiAutoDisabledAt ?? ""}`}
                householdId={tenant.householdId}
                state={tenant.aiAuto}
              />
            ) : null}
            {canDelete ? (
              <div className="mt-6 space-y-3 rounded-md border border-[var(--ops-destructive)]/35 bg-[var(--ops-destructive)]/5 px-3 py-3">
                <div>
                  <p className="text-sm font-medium text-[var(--ops-destructive)]">
                    Danger zone
                  </p>
                  <p className="mt-1 text-xs text-[var(--ops-muted)]">
                    Permanently delete this household. Super_admin only — type
                    owner email + DELETE. Billing is archived. Owner fleet and
                    budget are only removed if you also delete the owner
                    account.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 border-[var(--ops-destructive)]/50 text-[var(--ops-destructive)] hover:bg-[var(--ops-destructive)]/10"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                  Delete tenant…
                </Button>
              </div>
            ) : null}
          </OpsDetailTabPanel>

          <OpsDetailTabPanel
            id="billing"
            labelledBy="tab-billing"
            active={tab === "billing"}
            className="space-y-4"
          >
            <Card className={OPS_CARD_CLASS}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Billing</CardTitle>
                <CardDescription>
                  Payment rail and the ids Ops can open. No ledger rows.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <OpsSheetMetaList>
                  <OpsSheetMetaItem label="Plan">
                    {planLabel(tenant.planId)} · {tenant.billingMode}
                    {tenant.subscriptionStatus ? (
                      <span className="text-[var(--ops-muted)]">
                        {" "}
                        ({tenant.subscriptionStatus})
                      </span>
                    ) : null}
                  </OpsSheetMetaItem>
                  <OpsSheetMetaItem label="Payment rail">
                    {tenant.paymentMethod === "btcpay"
                      ? "Bitcoin (BTCPay)"
                      : tenant.paymentMethod === "stripe"
                        ? "Card (Stripe)"
                        : "—"}
                  </OpsSheetMetaItem>
                  {tenant.currentPeriodEnd ? (
                    <OpsSheetMetaItem label="Period end">
                      {formatOpsWhen(tenant.currentPeriodEnd)}
                    </OpsSheetMetaItem>
                  ) : null}
                  {tenant.btcpayInvoiceId ? (
                    <OpsSheetMetaItem label="BTCPay invoice">
                      {tenant.btcpayInvoiceUrl ? (
                        <a
                          href={tenant.btcpayInvoiceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-sm text-[var(--captain-gold)] underline-offset-2 hover:underline"
                        >
                          {tenant.btcpayInvoiceId}
                        </a>
                      ) : (
                        <span className="font-mono text-sm">
                          {tenant.btcpayInvoiceId}
                        </span>
                      )}
                    </OpsSheetMetaItem>
                  ) : null}
                  {tenant.stripeCustomerId ? (
                    <OpsSheetMetaItem label="Stripe customer">
                      <span className="font-mono text-sm">
                        {tenant.stripeCustomerId}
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
                  ) : tenant.paymentMethod !== "btcpay" ? (
                    <p className="text-xs text-[var(--ops-muted)]">
                      No Stripe customer linked yet.
                    </p>
                  ) : null}
                  {tenant.stripeSubscriptionUrl ? (
                    <OpsSheetMetaItem label="Subscription link">
                      <OpsStripeDashboardLink
                        href={tenant.stripeSubscriptionUrl}
                        label="Open subscription in Stripe"
                      />
                    </OpsSheetMetaItem>
                  ) : null}
                  {tenant.stripeCustomerUrl && tenant.stripeSubscriptionUrl ? (
                    <OpsSheetMetaItem label="Customer link">
                      <OpsStripeDashboardLink
                        href={tenant.stripeCustomerUrl}
                        label="Open customer in Stripe"
                      />
                    </OpsSheetMetaItem>
                  ) : null}
                  {ctx?.lastCompedGrantAt ? (
                    <OpsSheetMetaItem label="Last comped grant">
                      {formatOpsWhen(ctx.lastCompedGrantAt)}
                    </OpsSheetMetaItem>
                  ) : null}
                  <p className="text-xs text-[var(--ops-muted)]">
                    Bitcoin checkout uses fixed EUR amounts — Stripe
                    promos/coupons do not apply.
                  </p>
                </OpsSheetMetaList>
              </CardContent>
            </Card>
            <OpsCustomerTimeline
              timeline={customerTimeline}
              isLoading={timelineLoading}
              error={timelineError}
            />
            <OpsPaymentTimeline
              payments={payments}
              isLoading={paymentsLoading}
              error={paymentsError}
              note="Recent Stripe invoices, Bitcoin invoices, and withdrawal consent. Amounts come from the payment rail — not a second ledger"
            />
          </OpsDetailTabPanel>

          <OpsDetailTabPanel
            id="support"
            labelledBy="tab-support"
            active={tab === "support"}
            className="space-y-4"
          >
            {canViewSupport && householdId ? (
              <OpsHouseholdSupportTickets
                householdId={householdId}
                active={tab === "support"}
              />
            ) : null}
            {householdId ? (
              <OpsSessionSecurityPanel
                householdId={householdId}
                active={tab === "support"}
              />
            ) : null}
            {ctx ? (
              <Card className={OPS_CARD_CLASS}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Support</CardTitle>
                  <CardDescription>
                    Account checks. In-app notes stay in{" "}
                    <Link
                      href="/ops/feedback"
                      className="font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                    >
                      Feedback
                    </Link>
                    .
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <OpsSheetMetaList>
                    {ctx.openBanking ? (
                      <OpsSheetMetaItem
                        label="Open Banking"
                        hint="Kinds, login counts, and short brand only — no IBANs, holders, amounts, or legal-entity names. Captains connect on Accounts."
                      >
                        <OpsTenantOpenBankingSupportBlock
                          summary={ctx.openBanking}
                        />
                      </OpsSheetMetaItem>
                    ) : null}
                    {ctx.checklist.length > 0 ? (
                      <OpsSheetMetaItem
                        label="Operator checklist"
                        hint="Metadata only — no portfolio or budget data."
                      >
                        <ul className="m-0 space-y-2 p-0 list-none">
                          {ctx.checklist.map((item) => (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-start gap-2 rounded-md border border-[var(--ops-border)] px-2 py-1.5 text-xs"
                            >
                              <StatusPill
                                status={
                                  item.status === "ok"
                                    ? "ok"
                                    : item.status === "warn"
                                      ? "warn"
                                      : item.status === "pending"
                                        ? "pending"
                                        : "not_applicable"
                                }
                                label={
                                  item.status === "ok"
                                    ? "OK"
                                    : item.status === "warn"
                                      ? "Warn"
                                      : item.status === "pending"
                                        ? "Open"
                                        : "N/A"
                                }
                              />
                              <div className="min-w-0 flex-1">
                                <p className="font-medium text-[var(--ops-fg)]">
                                  {item.label}
                                </p>
                                <p className="text-[var(--ops-muted)]">
                                  {item.detail}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </OpsSheetMetaItem>
                    ) : null}
                    <OpsSheetMetaItem
                      label="Last active"
                      hint={
                        ctx.ownerLastActiveSource === "explicit"
                          ? "Updated on each successful sign-in."
                          : ctx.ownerLastActiveSource === "audit_log"
                            ? "Fallback from audit_log — sign-in tracking not recorded yet."
                            : "No activity recorded yet."
                      }
                    >
                      {formatOpsWhen(ctx.ownerLastSeenAt)}
                    </OpsSheetMetaItem>
                    <OpsSheetMetaItem
                      label="Onboarding"
                      hint="Reopen wizard re-gates multi-step /onboarding (questions). Force Einrichten only opens the Overview checklist and skips the wizard. Neither wipes fleet or budget."
                    >
                      <div className="space-y-2">
                        <div className="space-y-1">
                          <StatusPill
                            status={
                              ctx.onboardingStatus === "complete"
                                ? "done"
                                : "pending"
                            }
                            label={
                              ctx.onboardingStatus === "complete"
                                ? "Complete"
                                : "In progress"
                            }
                          />
                          {ctx.onboardingStep ? (
                            <p className="text-xs text-[var(--ops-muted)]">
                              {ctx.onboardingStepSource === "persisted"
                                ? "Last completed step"
                                : "Estimated step"}
                              : {ctx.onboardingStep}
                            </p>
                          ) : null}
                          {ctx.onboardingCompletedAt ? (
                            <p className="text-xs text-[var(--ops-muted)]">
                              Completed{" "}
                              {formatOpsWhen(ctx.onboardingCompletedAt)}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            className="gap-1.5"
                            disabled={resetPreferenceWizardMutation.isPending}
                            onClick={() => setResetPreferenceWizardOpen(true)}
                          >
                            <RotateCcw className="size-3.5" aria-hidden />
                            Reopen wizard…
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="gap-1.5"
                            disabled={reopenOnboardingMutation.isPending}
                            onClick={() => setReopenOnboardingOpen(true)}
                          >
                            <RotateCcw className="size-3.5" aria-hidden />
                            Force Einrichten only…
                          </Button>
                        </div>
                      </div>
                    </OpsSheetMetaItem>
                    {ctx.captainFocus ? (
                      <OpsSheetMetaItem label="Captain focus">
                        {ctx.captainFocus}
                      </OpsSheetMetaItem>
                    ) : null}
                    {ctx.onboardingIntent ? (
                      <OpsSheetMetaItem label="Onboarding intent">
                        {ctx.onboardingIntent}
                      </OpsSheetMetaItem>
                    ) : null}
                    <OpsSheetMetaItem
                      label={`Recent activity (${ctx.recentActivity.windowDays}d)`}
                    >
                      {ctx.recentActivity.totalEvents} audit events ·{" "}
                      {ctx.recentActivity.logbookEvents} logbook ·{" "}
                      {ctx.recentActivity.aiChatEvents} AI (
                      {ctx.recentActivity.aiEstimatedCredits} credits
                      {ctx.recentActivity.aiFailures > 0
                        ? ` · ${ctx.recentActivity.aiFailures} failed`
                        : ""}
                      )
                    </OpsSheetMetaItem>
                    {ctx.grokPath ? (
                      <OpsSheetMetaItem
                        label="Grok path"
                        hint="Owner effective path — platform prepaid vs personal key. Not customer secrets."
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill
                            status={
                              ctx.grokPath.live
                                ? "live"
                                : ctx.grokPath.kind === "included_setup"
                                  ? "pending"
                                  : ctx.grokPath.kind === "plan_required"
                                    ? "warn"
                                    : "not_configured"
                            }
                            label={
                              ctx.grokPath.live
                                ? ctx.grokPath.kind === "live_byok"
                                  ? "Live · BYOK"
                                  : "Live · platform"
                                : ctx.grokPath.kind === "included_setup"
                                  ? "Setup needed"
                                  : ctx.grokPath.kind === "plan_required"
                                    ? "Plan required"
                                    : "Not connected"
                            }
                          />
                          <span className="text-xs text-[var(--ops-muted)]">
                            {ctx.grokPath.whoPays === "platform"
                              ? "platform pays"
                              : ctx.grokPath.whoPays === "customer"
                                ? "customer pays"
                                : "no live path"}
                            {ctx.grokPath.hasUserApiKey
                              ? " · personal key saved"
                              : ""}
                            {ctx.grokPath.platformGrokEnabled
                              ? " · platform flag on"
                              : " · platform flag off"}
                          </span>
                        </div>
                      </OpsSheetMetaItem>
                    ) : null}
                    {ctx.recentFeedback.length > 0 ? (
                      <OpsSheetMetaItem label="Recent feedback">
                        <div className="space-y-2">
                          {ctx.recentFeedback.map((item) => (
                            <div
                              key={item.id}
                              className="rounded-md border border-[var(--ops-border)] px-2 py-1.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <FeedbackStatusPill status={item.status} />
                                <FeedbackPriorityMark
                                  priority={item.priority}
                                />
                                <OpsMetricChip className="text-sm">
                                  {OPS_FEEDBACK_TOPIC_LABELS[item.topic]}
                                </OpsMetricChip>
                                <span aria-hidden>{item.sentiment}</span>
                              </div>
                              <p className="mt-1 text-[var(--ops-fg)]">
                                {item.bodyPreview}
                              </p>
                              <p className="mt-1 text-sm text-[var(--ops-muted)]">
                                {item.userEmail ?? "Unknown user"} ·{" "}
                                {formatOpsWhen(item.createdAt)}
                              </p>
                              <Link
                                href={`/ops/feedback?id=${item.id}`}
                                className="mt-1 inline-block text-sm underline-offset-2 hover:underline"
                              >
                                Open in feedback inbox
                              </Link>
                            </div>
                          ))}
                        </div>
                      </OpsSheetMetaItem>
                    ) : null}
                    {ctx.signals.length > 0 ? (
                      <OpsSheetMetaItem label="Signals">
                        <div className="space-y-2">
                          {ctx.signals.map((signal) => (
                            <div
                              key={`${signal.kind}-${signal.message}-${signal.at ?? ""}`}
                              className="rounded-md border border-[var(--ops-border)] px-2 py-1.5 text-xs"
                            >
                              <p>{signal.message}</p>
                              {signal.at ? (
                                <p className="text-sm text-[var(--ops-muted)]">
                                  {formatOpsWhen(signal.at)}
                                </p>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </OpsSheetMetaItem>
                    ) : (
                      <p className="text-xs text-[var(--ops-muted)]">
                        No support signals in the recent window.
                      </p>
                    )}
                  </OpsSheetMetaList>
                </CardContent>
              </Card>
            ) : (
              <OpsSheetEmpty message="Support context unavailable." />
            )}
          </OpsDetailTabPanel>
        </div>
      ) : null}

      {tenant ? (
        <OpsConfirmSheet
          open={reopenOnboardingOpen}
          onOpenChange={setReopenOnboardingOpen}
          title="Force Einrichten only?"
          description="Owner will see the Overview Einrichten checklist only — the preference wizard is skipped (ops_force_setup). Use Reopen wizard if you need the gated /onboarding questions. Fleet, budget, and profile data are kept. Dismiss on their side clears the force flag."
          confirmLabel="Force Einrichten"
          confirmVariant="default"
          busy={reopenOnboardingMutation.isPending}
          onConfirm={() => reopenOnboardingMutation.mutate()}
          summary={
            <OpsSheetSummary>
              <OpsSheetMetaList>
                <OpsSheetMetaItem label="Household">
                  <span className="font-medium">{tenant.householdName}</span>
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Owner">
                  {tenant.ownerEmail}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Current status">
                  {ctx?.onboardingStatus === "complete"
                    ? "Complete"
                    : "In progress"}
                  {ctx?.onboardingStep ? ` · step ${ctx.onboardingStep}` : ""}
                </OpsSheetMetaItem>
              </OpsSheetMetaList>
            </OpsSheetSummary>
          }
        />
      ) : null}

      {tenant ? (
        <OpsConfirmSheet
          open={resetPreferenceWizardOpen}
          onOpenChange={setResetPreferenceWizardOpen}
          title="Reopen preference wizard?"
          description="Owner is gated to multi-step /onboarding on next tenant visit (name, focus, currency, data path). Fleet and budget stay intact. Finishing re-applies preference answers and fills missing starter shells only when that Ops policy is on — it does not wipe holdings or actuals."
          confirmLabel="Reopen wizard"
          confirmVariant="default"
          busy={resetPreferenceWizardMutation.isPending}
          onConfirm={() => resetPreferenceWizardMutation.mutate()}
          summary={
            <OpsSheetSummary>
              <OpsSheetMetaList>
                <OpsSheetMetaItem label="Household">
                  <span className="font-medium">{tenant.householdName}</span>
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Owner">
                  {tenant.ownerEmail}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Current status">
                  {ctx?.onboardingStatus === "complete"
                    ? "Complete"
                    : "In progress"}
                  {ctx?.onboardingStep ? ` · step ${ctx.onboardingStep}` : ""}
                </OpsSheetMetaItem>
              </OpsSheetMetaList>
              <p className="mt-3 text-xs text-[var(--ops-muted)]">
                Clears completion and any force-Einrichten flag. If the owner
                still has partial wizard state in this browser, clear
                sessionStorage key{" "}
                <span className="font-mono">captain.onboarding.wizard</span>.
              </p>
            </OpsSheetSummary>
          }
        />
      ) : null}

      {tenant && canDelete ? (
        <TenantDeleteSheet
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          householdName={tenant.householdName}
          ownerEmail={tenant.ownerEmail}
          busy={deleteMutation.isPending}
          onConfirm={(input) => deleteMutation.mutate(input)}
        />
      ) : null}
    </>
  );
}

function OpsTenantOpenBankingSupportBlock({
  summary,
  compact = false,
}: {
  summary: OpsTenantOpenBankingSummary;
  compact?: boolean;
}) {
  const tone = labelOpsTenantOpenBankingStatus(summary);
  const playbook = resolveOpsTenantOpenBankingPlaybook(summary);
  const loginLines = formatOpsTenantConnectLoginsBlock(summary);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill
          status={
            tone.status === "ok" && summary.connectionCount > 0
              ? "connected"
              : tone.status === "warn"
                ? "warn"
                : "not_configured"
          }
          label={tone.label}
        />
      </div>
      <p className="text-xs text-[var(--ops-muted)]">
        {formatOpsTenantOpenBankingDetail(summary)}
        {summary.lastSyncedAt
          ? ` · last sync ${formatOpsWhen(summary.lastSyncedAt)}`
          : ""}
      </p>
      {loginLines.length > 0 ? (
        <ul className="m-0 space-y-1 p-0 list-none">
          {loginLines.map((line) => (
            <li
              key={line}
              className="text-xs leading-snug text-[var(--ops-fg)]"
            >
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {playbook ? (
        <div className="space-y-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 px-2.5 py-2">
          <p className="text-xs font-medium text-[var(--ops-fg)]">
            {playbook.headline}
          </p>
          <ol className="m-0 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[var(--ops-muted)]">
            {(compact
              ? compactOpsOpenBankingPlaybookSteps(playbook.steps)
              : playbook.steps
            ).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {compact ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Full steps are on the Support tab
            </p>
          ) : (
            <Link
              href="/ops/connect"
              className="inline-block text-sm underline-offset-2 hover:underline"
            >
              Open Banking radar
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}

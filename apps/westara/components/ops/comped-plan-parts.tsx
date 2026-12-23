"use client";

import { Gift } from "lucide-react";
import { useState } from "react";
import {
  OpsDetailSheet,
  OpsSheetActions,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsStripeDashboardLink } from "@/components/ops/ops-stripe-link";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  COMPED_GRANTABLE_PLANS,
  type CompedGrantablePlan,
  type CompedHouseholdAdminRow,
  formatCompedUntilLabel,
  isCompedBillingMode,
} from "@/lib/billing/comped-plan-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { PLAN_CATALOG } from "@/lib/entitlements/plans-shared";
import {
  daysUntilCompedExpiry,
  isCompedExpiringSoon,
} from "@/lib/ops/ops-early-access-pulse-shared";
import { OPS_STAFF_LOCALE } from "@/lib/ops/ops-time-shared";

export function planLabel(planId: PlanId): string {
  return PLAN_CATALOG[planId]?.label ?? planId;
}

const GRANT_PLAN_OPTIONS = COMPED_GRANTABLE_PLANS.map((plan) => ({
  value: plan,
  label: planLabel(plan),
}));

type CompedGrantSheetProps = {
  household: CompedHouseholdAdminRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onConfirm: (input: {
    householdId: string;
    plan: CompedGrantablePlan;
    until: string | null;
    note: string | null;
  }) => void;
};

export function CompedGrantSheet({
  household,
  open,
  onOpenChange,
  busy,
  onConfirm,
}: CompedGrantSheetProps) {
  const [plan, setPlan] = useState<CompedGrantablePlan>("saas_family");
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("");

  function handleOpenChange(next: boolean) {
    if (!next) {
      setPlan("saas_family");
      setUntil("");
      setNote("");
    }
    onOpenChange(next);
  }

  if (!household) return null;

  return (
    <OpsDetailSheet
      open={open}
      onOpenChange={handleOpenChange}
      title="Grant complimentary access"
      description="Beta Solo or Family without Stripe checkout. This action is audited."
      size="md"
      contentClassName="space-y-5"
      footer={
        <OpsSheetActions
          onCancel={() => handleOpenChange(false)}
          confirmLabel={`Grant ${planLabel(plan)}`}
          onConfirm={() =>
            onConfirm({
              householdId: household.householdId,
              plan,
              until: until.trim() || null,
              note: note.trim() || null,
            })
          }
          busy={busy}
        />
      }
    >
      <OpsSheetSummary>
        <OpsSheetMetaList>
          <OpsSheetMetaItem label="Household">
            <span className="font-medium">{household.householdName}</span>
          </OpsSheetMetaItem>
          <OpsSheetMetaItem label="Owner">
            {household.ownerEmail}
          </OpsSheetMetaItem>
          <OpsSheetMetaItem label="Current plan">
            {planLabel(household.planId)}
          </OpsSheetMetaItem>
          {household.stripePrimaryUrl ? (
            <OpsSheetMetaItem label="Stripe">
              <OpsStripeDashboardLink
                href={household.stripePrimaryUrl}
                label={household.stripePrimaryLabel ?? "Open in Stripe"}
              />
            </OpsSheetMetaItem>
          ) : null}
        </OpsSheetMetaList>
      </OpsSheetSummary>

      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--ops-muted)]">
          Complimentary plan
        </p>
        <SegmentedControl
          aria-label="Complimentary plan tier"
          options={GRANT_PLAN_OPTIONS}
          value={plan}
          onChange={setPlan}
          disabled={busy}
          className="max-w-sm"
        />
      </div>

      <div className="space-y-2">
        <label
          className="text-xs font-medium text-[var(--ops-muted)]"
          htmlFor="comped-until"
        >
          Expires (optional)
        </label>
        <LocaleDateInput
          id="comped-until"
          value={until}
          onChange={setUntil}
          className="h-10 rounded-lg border border-input bg-transparent px-2.5 text-sm"
          wrapperClassName="max-w-xs"
          disabled={busy}
        />
        <p className="text-xs text-[var(--ops-muted)]">
          Leave blank for open-ended beta access.
        </p>
      </div>

      <div className="space-y-2">
        <label
          className="text-xs font-medium text-[var(--ops-muted)]"
          htmlFor="comped-note"
        >
          Operator note (optional)
        </label>
        <Input
          id="comped-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. early-access beta"
          className="h-10"
          disabled={busy}
        />
      </div>
    </OpsDetailSheet>
  );
}

type CompedRevokeSheetProps = {
  household: CompedHouseholdAdminRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onConfirm: (householdId: string) => void;
};

export function CompedRevokeSheet({
  household,
  open,
  onOpenChange,
  busy,
  onConfirm,
}: CompedRevokeSheetProps) {
  if (!household) return null;

  const untilLabel = formatCompedUntilLabel(
    household.compedUntil,
    OPS_STAFF_LOCALE,
  );

  return (
    <OpsDetailSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Revoke complimentary access"
      description="The household reverts to the Free plan immediately. Stripe is not affected."
      size="md"
      footer={
        <OpsSheetActions
          onCancel={() => onOpenChange(false)}
          confirmLabel="Revoke access"
          onConfirm={() => onConfirm(household.householdId)}
          confirmVariant="destructive"
          busy={busy}
        />
      }
    >
      <OpsSheetSummary>
        <OpsSheetMetaList>
          <OpsSheetMetaItem label="Household">
            <span className="font-medium">{household.householdName}</span>
          </OpsSheetMetaItem>
          <OpsSheetMetaItem label="Owner">
            {household.ownerEmail}
          </OpsSheetMetaItem>
          <OpsSheetMetaItem label="Current complimentary plan">
            {planLabel(household.planId)}
          </OpsSheetMetaItem>
          {untilLabel ? (
            <OpsSheetMetaItem label="Expires">{untilLabel}</OpsSheetMetaItem>
          ) : null}
          {household.compedNote ? (
            <OpsSheetMetaItem label="Note">
              {household.compedNote}
            </OpsSheetMetaItem>
          ) : null}
          {household.stripePrimaryUrl ? (
            <OpsSheetMetaItem label="Stripe">
              <OpsStripeDashboardLink
                href={household.stripePrimaryUrl}
                label={household.stripePrimaryLabel ?? "Open in Stripe"}
              />
            </OpsSheetMetaItem>
          ) : null}
        </OpsSheetMetaList>
      </OpsSheetSummary>
    </OpsDetailSheet>
  );
}

export function CompedStatusBadge({ row }: { row: CompedHouseholdAdminRow }) {
  const isComped = isCompedBillingMode(row.billingMode);
  const untilLabel = formatCompedUntilLabel(row.compedUntil, OPS_STAFF_LOCALE);
  const daysLeft = daysUntilCompedExpiry(row.compedUntil);
  const expiringSoon = isCompedExpiringSoon(row.compedUntil);

  if (isComped) {
    return (
      <div className="space-y-1">
        <StatusPill
          status={expiringSoon ? "expiring" : "complimentary"}
          label="Complimentary"
        />
        <p className="text-[10px] text-[var(--ops-muted)]">
          {untilLabel
            ? `Until ${untilLabel}${daysLeft != null ? ` · ${daysLeft}d` : ""}`
            : "No expiry"}
        </p>
        {row.compedNote ? (
          <p className="max-w-[200px] truncate text-[10px] text-[var(--ops-muted)]">
            {row.compedNote}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <span className="text-xs text-[var(--ops-muted)]">
      {row.subscriptionStatus ?? "No subscription"}
    </span>
  );
}

type CompedHouseholdListProps = {
  households: CompedHouseholdAdminRow[];
  mode: "active" | "search";
  busy: boolean;
  onGrant: (row: CompedHouseholdAdminRow) => void;
  onRevoke: (row: CompedHouseholdAdminRow) => void;
};

export function CompedHouseholdList({
  households,
  mode,
  busy,
  onGrant,
  onRevoke,
}: CompedHouseholdListProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <ul className="space-y-3">
        {households.map((row) => {
          const isComped = isCompedBillingMode(row.billingMode);
          return (
            <li
              key={row.householdId}
              className="rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] p-4"
            >
              <div className="space-y-3">
                <div>
                  <p className="font-medium">{row.householdName}</p>
                  <p className="text-sm text-[var(--ops-muted)]">
                    {row.ownerEmail}
                  </p>
                  <p className="break-all font-mono text-sm text-[var(--ops-muted)]">
                    {row.householdId}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm text-[var(--ops-muted)]">Plan</p>
                    <p className="text-sm">{planLabel(row.planId)}</p>
                  </div>
                  <CompedStatusBadge row={row} />
                </div>
                {row.stripePrimaryUrl ? (
                  <OpsStripeDashboardLink href={row.stripePrimaryUrl} compact />
                ) : null}
                <div className="flex gap-2">
                  {isComped ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 flex-1"
                      disabled={busy}
                      onClick={() => onRevoke(row)}
                    >
                      Revoke
                    </Button>
                  ) : mode === "search" ? (
                    <Button
                      type="button"
                      className="min-h-11 flex-1"
                      disabled={busy}
                      onClick={() => onGrant(row)}
                    >
                      Grant access
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <OpsTableFrame>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Household</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead>Plan</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Stripe</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {households.map((row) => {
            const isComped = isCompedBillingMode(row.billingMode);
            return (
              <TableRow key={row.householdId}>
                <TableCell data-label="Household" className="font-medium">
                  <p className="max-w-[180px] truncate">{row.householdName}</p>
                  <p
                    title={row.householdId}
                    className="font-mono text-xs text-[var(--ops-muted)]"
                  >
                    {row.householdId.slice(0, 8)}
                  </p>
                </TableCell>
                <TableCell data-label="Owner" className="text-sm">
                  <span
                    title={row.ownerEmail}
                    className="block max-w-[200px] truncate"
                  >
                    {row.ownerEmail}
                  </span>
                </TableCell>
                <TableCell data-label="Plan">{planLabel(row.planId)}</TableCell>
                <TableCell data-label="Status">
                  <CompedStatusBadge row={row} />
                </TableCell>
                <TableCell data-label="Stripe" className="text-sm">
                  {row.stripePrimaryUrl ? (
                    <OpsStripeDashboardLink
                      href={row.stripePrimaryUrl}
                      compact
                    />
                  ) : (
                    <span className="text-[var(--ops-muted)]">—</span>
                  )}
                </TableCell>
                <TableCell data-label="Actions" className="text-right">
                  {isComped ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-10"
                      disabled={busy}
                      onClick={() => onRevoke(row)}
                    >
                      Revoke
                    </Button>
                  ) : mode === "search" ? (
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-10"
                      disabled={busy}
                      onClick={() => onGrant(row)}
                    >
                      Grant access
                    </Button>
                  ) : (
                    <span className="text-xs text-[var(--ops-muted)]">—</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </OpsTableFrame>
  );
}

export function CompedEmptyState({
  variant,
  onClearSearch,
}: {
  variant: "active" | "search";
  onClearSearch?: () => void;
}) {
  return (
    <OpsEmptyState
      icon={Gift}
      className="items-center text-center"
      title={
        variant === "search"
          ? "No households matched your search"
          : "No active complimentary plans"
      }
      message={
        variant === "search"
          ? "Try owner email, household name, or the household UUID."
          : "Search above to find a household and grant beta Solo or Family access."
      }
      action={
        variant === "search" && onClearSearch ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10"
            onClick={onClearSearch}
          >
            View active grants
          </Button>
        ) : null
      }
    />
  );
}

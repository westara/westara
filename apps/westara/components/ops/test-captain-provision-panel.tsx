"use client";

import { useMutation } from "@tanstack/react-query";
import { Check, Copy, UserPlus, Wand2 } from "lucide-react";
import { useState } from "react";
import {
  OpsConfirmSheet,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  COMPED_GRANTABLE_PLANS,
  type CompedGrantablePlan,
} from "@/lib/billing/comped-plan-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { PLAN_CATALOG } from "@/lib/entitlements/plans-shared";
import {
  defaultDisplayNameFromEmail,
  defaultHouseholdNameFromDisplayName,
  generateOpsTestCaptainPassword,
  type TestCaptainProvisionResult,
} from "@/lib/ops/test-captain-provision-shared";

function planLabel(planId: PlanId): string {
  return PLAN_CATALOG[planId]?.label ?? planId;
}

const PLAN_OPTIONS = COMPED_GRANTABLE_PLANS.map((plan) => ({
  value: plan,
  label: planLabel(plan),
}));

type ProvisionSuccess = TestCaptainProvisionResult & {
  password: string;
  planLabel: string;
};

export function OpsTestCaptainProvisionPanel() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [householdName, setHouseholdName] = useState("");
  const [plan, setPlan] = useState<CompedGrantablePlan>("saas_family");
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("Beta test access");
  const [skipOnboarding, setSkipOnboarding] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [success, setSuccess] = useState<ProvisionSuccess | null>(null);
  const [copied, setCopied] = useState(false);

  const provisionMutation = useMutation({
    mutationFn: async () => {
      const body = await captainFetchJson<{
        result?: TestCaptainProvisionResult;
      }>("/api/ops/test-captains", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password,
          plan,
          displayName: displayName.trim() || undefined,
          householdName: householdName.trim() || undefined,
          until: until.trim() || null,
          note: note.trim() || null,
          skipOnboarding,
        }),
      });
      if (!body.result) {
        throw new Error("Provision failed");
      }
      return body.result;
    },
    onSuccess: (result) => {
      setSuccess({
        ...result,
        password,
        planLabel: planLabel(result.planId),
      });
      setConfirmOpen(false);
      toast.success(
        result.created ? "Test tenant created" : "Test tenant updated",
      );
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function handleEmailBlur() {
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) return;
    if (!displayName.trim()) {
      setDisplayName(defaultDisplayNameFromEmail(normalized));
    }
    if (!householdName.trim()) {
      const name =
        displayName.trim() || defaultDisplayNameFromEmail(normalized);
      setHouseholdName(defaultHouseholdNameFromDisplayName(name));
    }
  }

  function generatePassword() {
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) {
      toast.error("Enter an email first");
      return;
    }
    setPassword(generateOpsTestCaptainPassword(normalized));
  }

  async function copyCredentials() {
    if (!success) return;
    const loginUrl = `${window.location.origin}/login`;
    const lines = [
      `Westara — test access`,
      `Login: ${loginUrl}`,
      `Email: ${success.email}`,
      `Password: ${success.password}`,
      `Plan: ${success.planLabel}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      toast.success("Credentials copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy — select and copy manually");
    }
  }

  const canSubmit =
    email.trim().includes("@") &&
    password.length >= 10 &&
    !provisionMutation.isPending;

  return (
    <div className="space-y-6">
      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="size-4 text-[var(--ops-muted)]" aria-hidden />
            Provision test tenant
          </CardTitle>
          <CardDescription>
            Create or refresh a tenant account with a complimentary household
            for beta testing. Sets a password, verifies email, skips onboarding
            by default, and grants Solo or Family without Stripe.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <label
                className="text-xs text-[var(--ops-muted)]"
                htmlFor="test-captain-email"
              >
                Email
              </label>
              <Input
                id="test-captain-email"
                type="email"
                autoComplete="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onBlur={handleEmailBlur}
                placeholder="ana.k@example.org"
                className="h-10"
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <label
                className="text-xs text-[var(--ops-muted)]"
                htmlFor="test-captain-password"
              >
                Password
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="test-captain-password"
                  type="text"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Min. 10 characters"
                  className="h-10 min-w-0 flex-1 font-mono text-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10 shrink-0 gap-1.5"
                  onClick={generatePassword}
                >
                  <Wand2 className="size-3.5" aria-hidden />
                  Generate
                </Button>
              </div>
              <p className="text-xs text-[var(--ops-muted)]">
                Must be 10+ characters and cannot contain the email name.
              </p>
            </div>

            <div className="space-y-2">
              <label
                className="text-xs text-[var(--ops-muted)]"
                htmlFor="test-captain-display-name"
              >
                Display name
              </label>
              <Input
                id="test-captain-display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Auto from email"
                className="h-10"
              />
            </div>

            <div className="space-y-2">
              <label
                className="text-xs text-[var(--ops-muted)]"
                htmlFor="test-captain-household"
              >
                Household name
              </label>
              <Input
                id="test-captain-household"
                value={householdName}
                onChange={(event) => setHouseholdName(event.target.value)}
                placeholder="Auto from display name"
                className="h-10"
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <span className="text-xs text-[var(--ops-muted)]">Plan</span>
              <SegmentedControl
                aria-label="Complimentary plan tier"
                value={plan}
                onChange={setPlan}
                options={PLAN_OPTIONS}
                className="w-full sm:w-auto sm:min-w-[14rem]"
              />
            </div>

            <div className="space-y-2">
              <label
                className="text-xs text-[var(--ops-muted)]"
                htmlFor="test-captain-until"
              >
                Complimentary until (optional)
              </label>
              <LocaleDateInput
                id="test-captain-until"
                value={until}
                onChange={setUntil}
                className="h-10 rounded-lg border border-input bg-transparent px-2.5 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label
                className="text-xs text-[var(--ops-muted)]"
                htmlFor="test-captain-note"
              >
                Internal note
              </label>
              <Input
                id="test-captain-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="h-10"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={skipOnboarding}
              onChange={(event) => setSkipOnboarding(event.target.checked)}
              className="size-4 rounded border-input"
            />
            Skip onboarding — land on Bridge after first sign-in
          </label>

          <Button
            type="button"
            className="min-h-10 w-full sm:w-auto"
            disabled={!canSubmit}
            onClick={() => setConfirmOpen(true)}
          >
            Review & provision
          </Button>
        </CardContent>
      </Card>

      {success ? (
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-[var(--ops-fg)]">
              <Check className="size-4 text-[var(--ops-muted)]" aria-hidden />
              Ready for testing
            </CardTitle>
            <CardDescription>
              Share these credentials once — passwords are not stored in ops
              audit logs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <StatusPill
                status="done"
                label={success.created ? "New account" : "Updated account"}
              />
              <OpsMetricChip>{success.planLabel}</OpsMetricChip>
            </div>
            <dl className="grid gap-2 text-sm">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                <dt className="w-28 shrink-0 text-[var(--ops-muted)]">Email</dt>
                <dd className="font-mono">{success.email}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                <dt className="w-28 shrink-0 text-[var(--ops-muted)]">
                  Password
                </dt>
                <dd className="font-mono break-all">{success.password}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                <dt className="w-28 shrink-0 text-[var(--ops-muted)]">
                  Household
                </dt>
                <dd>{success.householdName}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                <dt className="w-28 shrink-0 text-[var(--ops-muted)]">
                  Sign in
                </dt>
                <dd>
                  <a
                    href="/login"
                    className="underline underline-offset-2"
                    target="_blank"
                    rel="noreferrer"
                  >
                    /login
                  </a>
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-10 gap-1.5"
                onClick={() => void copyCredentials()}
              >
                {copied ? (
                  <Check className="size-3.5" aria-hidden />
                ) : (
                  <Copy className="size-3.5" aria-hidden />
                )}
                Copy credentials
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-10"
                onClick={() => setSuccess(null)}
              >
                Dismiss
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <OpsConfirmSheet
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Provision test tenant"
        description="Creates or updates account, household, and complimentary plan. Password is not audited."
        confirmLabel="Provision"
        confirmDisabled={!canSubmit}
        busy={provisionMutation.isPending}
        onConfirm={() => provisionMutation.mutate()}
        summary={
          <OpsSheetSummary>
            <OpsSheetMetaList>
              <OpsSheetMetaItem label="Email">
                <span className="font-mono">{email.trim().toLowerCase()}</span>
              </OpsSheetMetaItem>
              <OpsSheetMetaItem label="Plan">
                {planLabel(plan)}
              </OpsSheetMetaItem>
              <OpsSheetMetaItem label="Household">
                {householdName.trim() ||
                  defaultHouseholdNameFromDisplayName(
                    displayName.trim() ||
                      defaultDisplayNameFromEmail(email.trim()),
                  )}
              </OpsSheetMetaItem>
              <OpsSheetMetaItem label="Onboarding">
                {skipOnboarding ? "Skip — open Bridge" : "Require wizard"}
              </OpsSheetMetaItem>
              {until.trim() ? (
                <OpsSheetMetaItem label="Until">{until}</OpsSheetMetaItem>
              ) : null}
            </OpsSheetMetaList>
          </OpsSheetSummary>
        }
      />
    </div>
  );
}

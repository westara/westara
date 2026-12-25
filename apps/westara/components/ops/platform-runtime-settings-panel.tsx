"use client";

/**
 * Ops editor for non-secret platform policy (flags, billing knobs, BTC watch).
 * Secrets stay in Vercel — never shown or editable here.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useState } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsMetricChip } from "@/components/ops/ops-status";
import {
  PlatformRuntimeFlagRow as FlagRow,
  PlatformRuntimeNumField as NumField,
  PlatformRuntimeSectionHeading as SectionHeading,
} from "@/components/ops/platform-runtime-settings-fields";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatEur } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { OPS_AI_INTEGRATION_QUERY_KEY } from "@/lib/ops/ai-integration-query-shared";
import { OPS_BTC_WATCH_QUERY_KEY } from "@/lib/ops/btc-watch-query-shared";
import {
  formatOpsEuropeanWhen,
  opsBtcIndexerCopy,
  opsStaffLocale,
} from "@/lib/ops/ops-btc-indexer-shared";
import { OPS_COCKPIT_QUERY_KEY } from "@/lib/ops/ops-cockpit-query-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { OPS_PLATFORM_RUNTIME_QUERY_KEY } from "@/lib/ops/platform-runtime-settings-query-shared";
import {
  buildPlatformPolicyPatch,
  isOverviewInsightsPhrasingOn,
  type OpsPlatformRuntimeSection,
  type PlatformRuntimeSettings,
  type PlatformRuntimeSettingsPatch,
  platformRuntimeSettingsEqual,
  referralRewardsDraftEffective,
} from "@/lib/ops/platform-runtime-settings-shared";
import { cn } from "@/lib/utils";

export { OPS_PLATFORM_RUNTIME_QUERY_KEY };

type EffectiveSnapshot = {
  enablePlatformGrok: boolean;
  mcpConnectorEnabled: boolean;
  registrationEnabled: boolean;
  turnstileEnforced: boolean;
  turnstileConfigured: boolean;
  socialLoginEnabled: boolean;
  googleLoginEnabled: boolean;
  appleLoginEnabled: boolean;
  stripeSubscriptionsEnabled: boolean;
  referralRewardsEnabled: boolean;
  btcpayEnabled: boolean;
  saasTrialDays: number;
  btcpayAmountProEur: number | null;
  btcpayAmountFamilyEur: number | null;
  btcpayPeriodDays: number;
  btcpayRenewalLeadDays: number;
  btcpayGraceDays: number;
  btcWatchSyncEnabled: boolean;
  btcWatchCustomIndexerAllowed: boolean;
  btcWatchMaxAccountsPerUser: number;
  btcWatchSyncBudgetMs: number;
  btcWatchEsploraPaceMs: number;
  platformEsploraBaseUrl: string;
  platformEsploraSource: "ops" | "env" | "default";
  platformEsploraIgnoredPriority: "ops" | "env" | null;
  platformEsploraIgnoredMessage: string | null;
  xbtPlatformEsploraBaseUrl: string;
  xbtPlatformEsploraSource: "ops" | "env" | "default";
  xbtPlatformEsploraIgnoredPriority: "ops" | "env" | null;
  xbtPlatformEsploraIgnoredMessage: string | null;
  envHardOff: {
    enablePlatformGrok: boolean;
    mcpConnector: boolean;
    stripeSubscriptions: boolean;
    referralRewards: boolean;
    btcpay: boolean;
    registration: boolean;
    turnstile: boolean;
    socialLogin: boolean;
  };
};

type ApiPayload = {
  settings: PlatformRuntimeSettings;
  meta: {
    updatedAt: string | null;
    updatedBy: string | null;
    source: "db" | "defaults";
  };
  effective: EffectiveSnapshot;
};

export type { OpsPlatformRuntimeSection };

function EsploraUrlField({
  id,
  label,
  placeholder,
  hint,
  draftUrl,
  effectiveUrl,
  source,
  ignoredPriority,
  busy,
  copy,
  onChange,
  onClear,
}: {
  id: string;
  label: string;
  placeholder: string;
  hint?: string;
  draftUrl: string | null;
  effectiveUrl: string;
  source: "ops" | "env" | "default";
  ignoredPriority: "ops" | "env" | null;
  busy: boolean;
  copy: {
    effectiveOps: string;
    effectiveEnv: string;
    effectiveDefault: string;
    ignoredOps: string;
    ignoredEnv: string;
    clearOverride: string;
  };
  onChange: (next: string | null) => void;
  onClear: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-[var(--ops-border)] px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="text-sm text-[var(--ops-muted)]">
          {label}
        </Label>
        <div className="flex flex-wrap gap-1.5">
          <OpsMetricChip>
            {source === "ops"
              ? copy.effectiveOps
              : source === "env"
                ? copy.effectiveEnv
                : copy.effectiveDefault}
          </OpsMetricChip>
          {ignoredPriority ? (
            <StatusPill
              status="warn"
              label={
                ignoredPriority === "ops" ? copy.ignoredOps : copy.ignoredEnv
              }
            />
          ) : null}
        </div>
      </div>
      {draftUrl == null ||
      draftUrl !== effectiveUrl ||
      ignoredPriority != null ? (
        <p className="font-mono text-sm break-all text-[var(--ops-fg)]">
          {effectiveUrl}
        </p>
      ) : null}
      <Input
        id={id}
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        disabled={busy}
        className="font-mono text-sm"
        placeholder={placeholder}
        value={draftUrl ?? ""}
        onChange={(e) => {
          const raw = e.target.value.trim();
          onChange(raw.length > 0 ? raw : null);
        }}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0"
          disabled={busy || draftUrl == null}
          onClick={onClear}
        >
          {copy.clearOverride}
        </Button>
        {hint ? (
          <p className="text-sm leading-relaxed text-[var(--ops-muted)]">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

type Section = OpsPlatformRuntimeSection;

export function OpsPlatformRuntimeSettingsPanel({
  section = "all",
  className,
}: {
  section?: Section;
  className?: string;
}) {
  const staffLocale = opsStaffLocale(useLocale());
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: OPS_PLATFORM_RUNTIME_QUERY_KEY,
    queryFn: () =>
      fetchOpsJson<ApiPayload>("/api/ops/platform-runtime-settings"),
  });

  /**
   * Local edit overlay — null means “use server query settings”.
   * Avoids setState-in-effect to mirror query → draft (react-hooks/set-state-in-effect).
   */
  const [localDraft, setLocalDraft] = useState<PlatformRuntimeSettings | null>(
    null,
  );
  const draft = localDraft ?? query.data?.settings ?? null;
  const saved = query.data?.settings ?? null;
  const dirty = Boolean(
    draft && saved && !platformRuntimeSettingsEqual(draft, saved),
  );

  const patchDraft = useCallback(
    (
      updater: (current: PlatformRuntimeSettings) => PlatformRuntimeSettings,
    ) => {
      setLocalDraft((prev) => {
        const server = qc.getQueryData<ApiPayload>(
          OPS_PLATFORM_RUNTIME_QUERY_KEY,
        )?.settings;
        const base = prev ?? server;
        if (!base) return prev;
        return updater(base);
      });
    },
    [qc],
  );

  const save = useMutation({
    mutationFn: (body: PlatformRuntimeSettingsPatch) =>
      fetchOpsJson<ApiPayload & { ok: true }>(
        "/api/ops/platform-runtime-settings",
        {
          method: "PATCH",
          body: JSON.stringify(body),
        },
      ),
    onSuccess: (data) => {
      qc.setQueryData(OPS_PLATFORM_RUNTIME_QUERY_KEY, data);
      setLocalDraft(null);
      toast.message("Platform settings saved");
      void qc.invalidateQueries({ queryKey: ["ops-billing-integration"] });
      void qc.invalidateQueries({ queryKey: OPS_AI_INTEGRATION_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: OPS_BTC_WATCH_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not save settings");
    },
  });

  const effective = query.data?.effective;
  const meta = query.data?.meta;
  const busy = save.isPending || query.isFetching;

  if (query.isLoading && !draft) {
    return (
      <Card
        className={cn(
          "border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none",
          className,
        )}
      >
        <CardHeader>
          <CardTitle className="text-base">Platform policy</CardTitle>
          <CardDescription>Loading…</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (query.error && !draft) {
    return (
      <div className={className}>
        <OpsErrorCard
          title="Platform policy"
          message={query.error.message}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </div>
    );
  }

  if (!draft || !effective) return null;

  const showFlags = section === "all" || section === "flags";
  const showBillingAll = section === "all" || section === "billing";
  const showBillingStripe = showBillingAll || section === "billingStripe";
  const showBillingBtcpay = showBillingAll || section === "billingBtcpay";
  const showAnyBilling = showBillingStripe || showBillingBtcpay;
  const showBtc = section === "all" || section === "btcWatch";
  const btcOnly = showBtc && !showFlags && !showAnyBilling;
  const btcFields = showBtc ? opsBtcIndexerCopy(staffLocale) : null;
  const btcCopy = btcOnly ? btcFields : null;
  const btcChoices = btcCopy
    ? {
        onOps: btcCopy.onOps,
        offOps: btcCopy.offOps,
        envDefault: btcCopy.inherit,
        effectiveOn: btcCopy.effectiveOn,
        effectiveOff: btcCopy.effectiveOff,
        choiceInherit: btcCopy.choiceInherit,
        choiceOn: btcCopy.choiceOn,
        choiceOff: btcCopy.choiceOff,
      }
    : undefined;

  const cardTitle =
    section === "flags"
      ? "Platform Grok"
      : section === "billingStripe"
        ? "Platform policy · Stripe"
        : section === "billingBtcpay"
          ? "Platform policy · Bitcoin"
          : (btcCopy?.controlsTitle ?? "Platform policy");

  const cardDescription =
    section === "flags"
      ? "Included-plan inference. Env ENABLE_PLATFORM_GROK=false hard-kills. Secrets stay in Vercel"
      : section === "billingStripe"
        ? "Stripe soft enable, trial, and the referral reward promise. Catalog price_… IDs stay in Vercel"
        : section === "billingBtcpay"
          ? "BTCPay soft enable, list EUR, and lifecycle. Secrets stay in Vercel"
          : btcCopy
            ? btcCopy.controlsDescription
            : "Non-secret knobs. Env hard-off still wins. Secrets stay in Vercel";

  const saveLabel = save.isPending
    ? (btcCopy?.saving ?? "Saving…")
    : btcOnly || dirty
      ? (btcCopy?.save ?? "Save")
      : (btcCopy?.saved ?? "Saved");
  const saveButton = (
    <Button
      type="button"
      size="sm"
      disabled={busy || !dirty}
      onClick={() => {
        save.mutate(buildPlatformPolicyPatch(section, draft));
      }}
    >
      {saveLabel}
    </Button>
  );

  return (
    <Card
      className={cn(
        "border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none",
        className,
      )}
    >
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            {btcOnly ? null : (
              <Settings2
                className="size-4 text-[var(--ops-muted)]"
                aria-hidden
              />
            )}
            {cardTitle}
          </CardTitle>
          <CardDescription>{cardDescription}</CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {meta?.updatedAt ? (
            <OpsMetricChip>
              {btcCopy ? btcCopy.saved : "Saved"}{" "}
              {btcOnly
                ? formatOpsEuropeanWhen(meta.updatedAt)
                : formatOpsWhen(meta.updatedAt)}
            </OpsMetricChip>
          ) : (
            <OpsMetricChip>
              {btcCopy ? btcCopy.usingDefaults : "Using defaults"}
            </OpsMetricChip>
          )}
          {btcOnly ? null : saveButton}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {showFlags ? (
          <section className="space-y-3">
            {section === "flags" ? null : (
              <SectionHeading title="Product flags">
                Soft on/off. Env hard-off still wins. Registration and Turnstile
                live on Cockpit → Auth. Rail knobs also on Payment infra
              </SectionHeading>
            )}
            <FlagRow
              label="Platform Grok (included plans)"
              title="ENABLE_PLATFORM_GROK + Ops override"
              value={draft.flags.enablePlatformGrok}
              effective={effective.enablePlatformGrok}
              hardOff={effective.envHardOff.enablePlatformGrok}
              disabled={busy}
              onChange={(v) =>
                patchDraft((d) => ({
                  ...d,
                  flags: { ...d.flags, enablePlatformGrok: v },
                }))
              }
            />
            <FlagRow
              label="MCP connector (AI clients)"
              title="MCP_CONNECTOR_ENABLED + Ops override"
              value={draft.flags.mcpConnectorEnabled}
              effective={effective.mcpConnectorEnabled}
              hardOff={effective.envHardOff.mcpConnector}
              disabled={busy}
              onChange={(v) =>
                patchDraft((d) => ({
                  ...d,
                  flags: { ...d.flags, mcpConnectorEnabled: v },
                }))
              }
            />
            <FlagRow
              label="Übersicht insights phrasing (KI)"
              title="overviewInsightsPhrasing — automatic Übersicht copy via model"
              value={draft.flags.overviewInsightsPhrasing}
              effective={isOverviewInsightsPhrasingOn(draft.flags)}
              disabled={busy}
              onChange={(v) =>
                patchDraft((d) => ({
                  ...d,
                  flags: { ...d.flags, overviewInsightsPhrasing: v },
                }))
              }
            />
            <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
              Nur nach Legal-Freigabe (LA-Q38) einschalten
            </p>
            <FlagRow
              label="Datenexport restore"
              title="dataExportRestore — upload a Datenexport ZIP into an empty household"
              value={draft.flags.dataExportRestore}
              effective={draft.flags.dataExportRestore === true}
              disabled={busy}
              onChange={(v) =>
                patchDraft((d) => ({
                  ...d,
                  flags: { ...d.flags, dataExportRestore: v },
                }))
              }
            />
          </section>
        ) : null}

        {showBillingStripe ? (
          <div className="space-y-6">
            <section className="space-y-3">
              <SectionHeading title="Stripe rail">
                Soft enable. Env hard-off still wins. Catalog{" "}
                <span className="font-mono">price_…</span> IDs stay in Vercel —
                wiring card below
              </SectionHeading>
              <FlagRow
                label="Stripe subscriptions"
                title="STRIPE_SUBSCRIPTIONS_ENABLED hard-off in env"
                value={draft.flags.stripeSubscriptionsEnabled}
                effective={effective.stripeSubscriptionsEnabled}
                hardOff={effective.envHardOff.stripeSubscriptions}
                disabled={busy}
                onChange={(v) =>
                  patchDraft((d) => ({
                    ...d,
                    flags: {
                      ...d.flags,
                      stripeSubscriptionsEnabled: v,
                    },
                  }))
                }
              />
            </section>

            <section className="space-y-3">
              <SectionHeading title="Referral rewards">
                Default on. Ops Off turns it off. Env false/0/no is a hard-off.
                Marketing /einladung reads{" "}
                <span className="font-mono">REFERRAL_REWARDS_ENABLED</span> only
              </SectionHeading>
              <FlagRow
                label="Referral rewards"
                title="REFERRAL_REWARDS_ENABLED hard-off in env"
                value={draft.flags.referralRewardsEnabled}
                effective={referralRewardsDraftEffective(
                  draft.flags.referralRewardsEnabled,
                  effective.envHardOff.referralRewards,
                )}
                hardOff={effective.envHardOff.referralRewards}
                disabled={busy}
                choiceLabels={{ envDefault: "Default on" }}
                onChange={(v) =>
                  patchDraft((d) => ({
                    ...d,
                    flags: {
                      ...d.flags,
                      referralRewardsEnabled: v,
                    },
                  }))
                }
              />
            </section>

            <section className="space-y-3">
              <SectionHeading title="Trial">
                Checkout trial for new Solo/Family subscriptions. Empty = env /
                code default (effective{" "}
                <span className="font-mono tabular-nums">
                  {effective.saasTrialDays}
                </span>{" "}
                days). Does not change Stripe Price amounts
              </SectionHeading>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <NumField
                  id="saas-trial"
                  label="Trial days"
                  value={draft.billing.saasTrialDays}
                  placeholder={String(effective.saasTrialDays)}
                  disabled={busy}
                  hint="0 = no trial"
                  onChange={(n) =>
                    patchDraft((d) => ({
                      ...d,
                      billing: { ...d.billing, saasTrialDays: n },
                    }))
                  }
                />
              </div>
            </section>
          </div>
        ) : null}

        {showBillingBtcpay ? (
          <div className="space-y-6">
            <section className="space-y-3">
              <SectionHeading title="BTCPay rail">
                Soft enable. Env hard-off still wins. Greenfield secrets stay in
                Vercel — wiring card below
              </SectionHeading>
              <FlagRow
                label="BTCPay rail"
                title="BTCPAY_ENABLED hard-off in env"
                value={draft.flags.btcpayEnabled}
                effective={effective.btcpayEnabled}
                hardOff={effective.envHardOff.btcpay}
                disabled={busy}
                onChange={(v) =>
                  patchDraft((d) => ({
                    ...d,
                    flags: { ...d.flags, btcpayEnabled: v },
                  }))
                }
              />
            </section>

            <section className="space-y-3">
              <SectionHeading title="List EUR">
                Invoice amounts for Bitcoin/Lightning checkout (not Stripe).
                Both required for the rail to be ready. Empty = env. Effective
                Solo{" "}
                <span className="font-mono tabular-nums">
                  {effective.btcpayAmountProEur == null
                    ? "—"
                    : formatEur(effective.btcpayAmountProEur, true)}
                </span>{" "}
                · Family{" "}
                <span className="font-mono tabular-nums">
                  {effective.btcpayAmountFamilyEur == null
                    ? "—"
                    : formatEur(effective.btcpayAmountFamilyEur, true)}
                </span>
              </SectionHeading>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumField
                  id="btcpay-pro"
                  label="Solo EUR"
                  step="0.01"
                  value={draft.billing.btcpayAmountProEur}
                  placeholder={
                    effective.btcpayAmountProEur != null
                      ? formatEur(effective.btcpayAmountProEur, true)
                      : "Env"
                  }
                  disabled={busy}
                  hint="New invoices only"
                  onChange={(n) =>
                    patchDraft((d) => ({
                      ...d,
                      billing: {
                        ...d.billing,
                        btcpayAmountProEur: n,
                      },
                    }))
                  }
                />
                <NumField
                  id="btcpay-family"
                  label="Family EUR"
                  step="0.01"
                  value={draft.billing.btcpayAmountFamilyEur}
                  placeholder={
                    effective.btcpayAmountFamilyEur != null
                      ? formatEur(effective.btcpayAmountFamilyEur, true)
                      : "Env"
                  }
                  disabled={busy}
                  hint="New invoices only"
                  onChange={(n) =>
                    patchDraft((d) => ({
                      ...d,
                      billing: {
                        ...d.billing,
                        btcpayAmountFamilyEur: n,
                      },
                    }))
                  }
                />
              </div>
            </section>

            <section className="space-y-3">
              <SectionHeading title="Lifecycle">
                Rarely change. Period = entitlement length per paid invoice.
                Renewal lead = when to create the next invoice. Grace = days
                after period end before free
              </SectionHeading>
              <div className="grid gap-3 sm:grid-cols-3">
                <NumField
                  id="btcpay-period"
                  label="Period days"
                  value={draft.billing.btcpayPeriodDays}
                  placeholder={String(effective.btcpayPeriodDays)}
                  disabled={busy}
                  onChange={(n) =>
                    patchDraft((d) => ({
                      ...d,
                      billing: {
                        ...d.billing,
                        btcpayPeriodDays: n,
                      },
                    }))
                  }
                />
                <NumField
                  id="btcpay-renewal"
                  label="Renewal lead days"
                  value={draft.billing.btcpayRenewalLeadDays}
                  placeholder={String(effective.btcpayRenewalLeadDays)}
                  disabled={busy}
                  onChange={(n) =>
                    patchDraft((d) => ({
                      ...d,
                      billing: {
                        ...d.billing,
                        btcpayRenewalLeadDays: n,
                      },
                    }))
                  }
                />
                <NumField
                  id="btcpay-grace"
                  label="Grace days"
                  value={draft.billing.btcpayGraceDays}
                  placeholder={String(effective.btcpayGraceDays)}
                  disabled={busy}
                  onChange={(n) =>
                    patchDraft((d) => ({
                      ...d,
                      billing: { ...d.billing, btcpayGraceDays: n },
                    }))
                  }
                />
              </div>
            </section>
          </div>
        ) : null}

        {showBtc && btcFields ? (
          <section className="space-y-3">
            {btcOnly ? null : (
              <SectionHeading title="BTC Indexer">
                HTTPS Esplora only. Not Electrum or Fulcrum.
              </SectionHeading>
            )}
            <EsploraUrlField
              id="btc-platform-esplora"
              label={btcFields.esploraLabel}
              placeholder="https://mempool.space/api"
              hint={btcFields.clearHint}
              draftUrl={draft.btcWatch.platformEsploraUrl}
              effectiveUrl={effective.platformEsploraBaseUrl}
              source={effective.platformEsploraSource}
              ignoredPriority={effective.platformEsploraIgnoredPriority}
              busy={busy}
              copy={btcFields}
              onChange={(next) =>
                patchDraft((d) => ({
                  ...d,
                  btcWatch: { ...d.btcWatch, platformEsploraUrl: next },
                }))
              }
              onClear={() =>
                patchDraft((d) => ({
                  ...d,
                  btcWatch: { ...d.btcWatch, platformEsploraUrl: null },
                }))
              }
            />
            <EsploraUrlField
              id="xbt-platform-esplora"
              label={btcFields.xbtEsploraLabel}
              placeholder="https://esplora.example.com/api"
              hint={btcFields.xbtHint}
              draftUrl={draft.btcWatch.xbtPlatformEsploraUrl}
              effectiveUrl={effective.xbtPlatformEsploraBaseUrl}
              source={effective.xbtPlatformEsploraSource}
              ignoredPriority={effective.xbtPlatformEsploraIgnoredPriority}
              busy={busy}
              copy={btcFields}
              onChange={(next) =>
                patchDraft((d) => ({
                  ...d,
                  btcWatch: { ...d.btcWatch, xbtPlatformEsploraUrl: next },
                }))
              }
              onClear={() =>
                patchDraft((d) => ({
                  ...d,
                  btcWatch: { ...d.btcWatch, xbtPlatformEsploraUrl: null },
                }))
              }
            />
            <FlagRow
              label={btcFields.syncEnabled}
              value={draft.btcWatch.syncEnabled}
              effective={effective.btcWatchSyncEnabled}
              disabled={busy}
              choiceLabels={btcChoices}
              onChange={(v) =>
                patchDraft((d) => ({
                  ...d,
                  btcWatch: { ...d.btcWatch, syncEnabled: v },
                }))
              }
            />
            <FlagRow
              label={btcFields.captainIndexer}
              value={draft.btcWatch.allowCustomIndexer}
              effective={effective.btcWatchCustomIndexerAllowed}
              disabled={busy}
              choiceLabels={btcChoices}
              onChange={(v) =>
                patchDraft((d) => ({
                  ...d,
                  btcWatch: { ...d.btcWatch, allowCustomIndexer: v },
                }))
              }
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <NumField
                id="btc-max"
                label={btcFields.maxAccounts}
                hint={btcFields.maxAccountsHint}
                value={draft.btcWatch.maxAccountsPerUser}
                placeholder={String(effective.btcWatchMaxAccountsPerUser)}
                disabled={busy}
                onChange={(n) =>
                  patchDraft((d) => ({
                    ...d,
                    btcWatch: { ...d.btcWatch, maxAccountsPerUser: n },
                  }))
                }
              />
              <NumField
                id="btc-budget"
                label={btcFields.syncBudget}
                hint={btcFields.syncBudgetHint}
                value={draft.btcWatch.syncBudgetMs}
                placeholder={String(effective.btcWatchSyncBudgetMs)}
                disabled={busy}
                onChange={(n) =>
                  patchDraft((d) => ({
                    ...d,
                    btcWatch: { ...d.btcWatch, syncBudgetMs: n },
                  }))
                }
              />
              <NumField
                id="btc-pace"
                label={btcFields.pace}
                hint={btcFields.paceHint}
                value={draft.btcWatch.esploraPaceMs}
                placeholder={String(effective.btcWatchEsploraPaceMs)}
                disabled={busy}
                onChange={(n) =>
                  patchDraft((d) => ({
                    ...d,
                    btcWatch: { ...d.btcWatch, esploraPaceMs: n },
                  }))
                }
              />
            </div>
            {btcOnly ? (
              <div className="border-t border-[var(--ops-border)] pt-3">
                {saveButton}
              </div>
            ) : null}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}

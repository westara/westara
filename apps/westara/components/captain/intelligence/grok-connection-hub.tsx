"use client";

import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  MessageSquare,
  Radio,
  Settings2,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CaptainProgress } from "@/components/captain/captain-progress";
import { GrokErrorCard } from "@/components/captain/grok-error-card";
import {
  IntegrationInsetPanel,
  IntegrationPanelShell,
} from "@/components/captain/integration-shell";
import { GrokMonthlyUsageMeter } from "@/components/captain/intelligence/grok-monthly-usage-meter";
import { CaptainStatusDot } from "@/components/captain/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAiAssistantCopy } from "@/hooks/use-ai-assistant-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  type GrokHubCopy,
  type GrokHubTabId,
  useGrokHubCopy,
} from "@/hooks/use-grok-hub-copy";
import { type GrokPlanCopy, useGrokPlanCopy } from "@/hooks/use-grok-plan-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { buildHouseholdUsageUpgradeHref } from "@/lib/billing/plan-upgrade-rescue-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import {
  type GrokConnectionPathSnapshot,
  grokPathToIntegrationStatus,
  resolveGrokConnectionPath,
} from "@/lib/captain/integrations/grok-connection-path-shared";
import {
  grokErrorContextFromStatus,
  isGrokDemoModeEnabled,
  isGrokTradingHeavyEnabled,
  requestCaptainAiAssistant,
  setGrokDemoModeEnabled,
  setGrokTradingHeavyEnabled,
  XAI_CONSOLE_API_KEYS_URL,
  type XaiConnectionTestResult,
  type XaiErrorKind,
  type XaiIntegrationStatus,
  type XaiModelId,
} from "@/lib/captain/integrations/xai-integration-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useRadarPreviewAccess } from "@/providers/captain-radar-access";

type GrokConnectionHubProps = {
  initial: XaiIntegrationStatus;
};

const HUB_TAB_ICONS: Record<GrokHubTabId, typeof Settings2> = {
  overview: Settings2,
  connect: KeyRound,
};

function UsageMeter({
  used,
  limit,
  usage,
}: {
  used: number;
  limit: number;
  usage: GrokHubCopy["usage"];
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const remaining = Math.max(0, limit - used);
  const tone =
    pct >= 90
      ? "bg-rose-500"
      : pct >= 70
        ? "bg-amber-500"
        : "bg-[var(--captain-gold)]";

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-foreground">{usage.dailyQuota}</span>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className="font-mono text-xs text-muted-foreground underline decoration-dotted underline-offset-2"
              />
            }
          >
            {usage.usedOfLimit(used, limit, remaining)}
          </TooltipTrigger>
          <TooltipContent>{usage.tooltip}</TooltipContent>
        </Tooltip>
      </div>
      <CaptainProgress
        variant="quota"
        value={pct}
        indicatorClassName={tone}
        aria-label={usage.progressAria(used, limit)}
      />
      <p className="captain-type-meta text-muted-foreground">
        {usage.resetsUtc}
      </p>
    </div>
  );
}

function pathStatusLabel(
  path: GrokConnectionPathSnapshot,
  testResult: XaiConnectionTestResult | null,
  copy: GrokHubCopy,
): { label: string; tone: "ok" | "warn" | "idle"; whoPays: string } {
  const whoPays =
    path.whoPays === "customer"
      ? copy.path.whoPaysCustomer
      : path.whoPays === "platform"
        ? copy.path.whoPaysPlatform
        : copy.path.whoPaysNone;

  if (path.kind === "live_byok") {
    if (testResult?.ok) {
      return { label: copy.path.testVerified, tone: "ok", whoPays };
    }
    if (testResult === null) {
      return { label: copy.path.liveByok, tone: "ok", whoPays };
    }
    return { label: copy.path.keySavedTest, tone: "warn", whoPays };
  }
  if (path.kind === "live_platform") {
    if (testResult?.ok) {
      return { label: copy.path.testVerified, tone: "ok", whoPays };
    }
    return { label: copy.path.livePlatform, tone: "ok", whoPays };
  }
  if (path.kind === "included_setup") {
    return { label: copy.path.includedSetup, tone: "warn", whoPays };
  }
  if (path.kind === "plan_required") {
    return { label: copy.path.planRequired, tone: "warn", whoPays };
  }
  return { label: copy.path.notConnected, tone: "idle", whoPays };
}

function FreePlanUpgradePanel({ copy }: { copy: GrokHubCopy }) {
  // No unconditional trial badge: the Solo trial is one per new household,
  // so most Free households are not trial-eligible (see #28).
  const upgradeHref = buildHouseholdUsageUpgradeHref("saas_pro", "grok_hub");

  return (
    <IntegrationInsetPanel className="space-y-3 border-[var(--captain-gold)]/20 bg-[var(--captain-gold)]/5">
      <p className="text-sm font-medium text-foreground">
        {copy.connect.freePlanTitle}
      </p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {copy.connect.freePlanBody}
      </p>
      <Button
        variant="gold"
        size="sm"
        className="gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
        render={<Link href={upgradeHref} />}
      >
        {copy.connect.viewPlans}
        <ExternalLink className="size-3.5" aria-hidden />
      </Button>
    </IntegrationInsetPanel>
  );
}

function IncludedWithPlanCard({
  status,
  path,
  copy,
  planCopy,
}: {
  status: XaiIntegrationStatus;
  path: GrokConnectionPathSnapshot;
  copy: GrokHubCopy;
  planCopy: GrokPlanCopy;
}) {
  const live = path.live && path.kind === "live_platform";

  return (
    <IntegrationInsetPanel
      className={cn(
        "space-y-3",
        live
          ? "border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/5"
          : "border-amber-500/25 bg-amber-500/5",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          className={
            live
              ? "border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/15 text-[var(--captain-gold)]"
              : "border-amber-500/35 bg-amber-500/15 text-amber-100"
          }
        >
          {live
            ? planCopy.includedTitle
            : copy.includedCard.managedPendingTitle}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {status.planId === "saas_family"
            ? copy.includedCard.familyPlan
            : copy.includedCard.proPlan}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {live
          ? copy.includedCard.managedActive
          : copy.includedCard.managedPendingBody}
      </p>
      {live ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="gold"
            size="sm"
            className="gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
            onClick={() => requestCaptainAiAssistant()}
          >
            <MessageSquare className="size-3.5" aria-hidden />
            {copy.openGrok}
          </Button>
          <Link
            href="/help?q=grok-privacy"
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {copy.includedCard.privacyScope}
          </Link>
        </div>
      ) : (
        <Link
          href="/help?q=ai-enable"
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {copy.connect.troubleshootingHelp}
        </Link>
      )}
    </IntegrationInsetPanel>
  );
}

function ModelPicker({
  status,
  copy,
  demoMode,
  showIncludedPrimary,
  saving,
  onSelect,
}: {
  status: XaiIntegrationStatus;
  copy: GrokHubCopy;
  demoMode: boolean;
  showIncludedPrimary: boolean;
  saving: boolean;
  onSelect: (modelId: XaiModelId) => void;
}) {
  const canPick = status.configured || demoMode || showIncludedPrimary;

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">
        {copy.model.pickerLabel}
      </p>
      <div className="grid gap-1.5">
        {copy.models.map((option) => {
          const active = status.modelId === option.id;
          return (
            <button
              key={option.id}
              type="button"
              disabled={saving || !canPick}
              onClick={() => void onSelect(option.id)}
              className={cn(
                "captain-touch flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                active
                  ? "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/8"
                  : "border-border/50 bg-card/30 hover:bg-muted/20",
                !canPick && "opacity-60",
              )}
            >
              <span className="min-w-0">
                <span className="font-medium text-foreground">
                  {option.label}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {option.description}
                </span>
              </span>
              {active ? (
                <Check
                  className="size-4 shrink-0 text-[var(--captain-gold)]"
                  aria-hidden
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function GrokConnectionHub({ initial }: GrokConnectionHubProps) {
  const formatLocale = useFormatLocale();
  const showRadarPreview = useRadarPreviewAccess();
  const copy = useGrokHubCopy();
  const planCopy = useGrokPlanCopy();
  const aiCopy = useAiAssistantCopy();
  const { toastCaptainError } = useCaptainErrorToast();

  const [status, setStatus] = useState(initial);
  const [tab, setTab] = useState<GrokHubTabId>(
    initial.configured ? "overview" : "connect",
  );
  const initialPath = resolveGrokConnectionPath(initial);
  // Expand Advanced when BYOK already set, or paid plan needs an escape hatch.
  const [showAdvancedByok, setShowAdvancedByok] = useState(
    () => initial.hasUserApiKey || initialPath.kind === "included_setup",
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [testResult, setTestResult] = useState<XaiConnectionTestResult | null>(
    null,
  );
  const [lastTestError, setLastTestError] = useState<XaiErrorKind | null>(null);
  const [demoMode, setDemoMode] = useState(() => isGrokDemoModeEnabled());
  const [tradingHeavy, setTradingHeavy] = useState(() =>
    isGrokTradingHeavyEnabled(),
  );

  const modelLabelById = (modelId: string) =>
    copy.models.find((option) => option.id === modelId)?.label ?? modelId;

  async function refreshStatus() {
    try {
      const data = await captainFetchJson<{ status?: XaiIntegrationStatus }>(
        "/api/settings/integrations/xai",
      );
      if (data.status) setStatus(data.status);
    } catch {
      // Best-effort status refresh — ignore transient failures.
    }
  }

  async function patchSettings(body: {
    modelOverride?: string | null;
    apiKey?: string | null;
  }) {
    let nextStatus: XaiIntegrationStatus | null | undefined;
    await withBusy(setSaving, async () => {
      try {
        const data = await captainFetchJson<{
          status?: XaiIntegrationStatus;
        }>("/api/settings/integrations/xai", {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        if (data.status) setStatus(data.status);
        nextStatus = data.status ?? null;
      } catch (err) {
        toastCaptainError(copy.toasts.saveFailed, err, {
          fallbackMessage: copy.toasts.couldNotSaveSettings,
        });
        nextStatus = null;
      }
    });
    return nextStatus ?? null;
  }

  async function runTestConnection(draft?: string) {
    setLastTestError(null);
    await withBusy(setTesting, async () => {
      try {
        const data = await captainFetchJson<{
          result?: XaiConnectionTestResult;
          status?: XaiIntegrationStatus;
        }>("/api/test-grok", {
          method: "POST",
          body: JSON.stringify({
            apiKey: draft?.trim() ? draft.trim() : undefined,
          }),
        });
        if (data.result) {
          setTestResult(data.result);
          if (data.result.errorKind) setLastTestError(data.result.errorKind);
        }
        if (data.status) setStatus(data.status);
        if (data.result?.ok) {
          toast.success(copy.toasts.grokOnline(data.result.latencyMs), {
            description: data.result.replyPreview ?? undefined,
          });
        } else if (data.result?.errorKind) {
          toast.error(copy.toasts.connectionFailedTitle, {
            description: copy.toasts.connectionFailedDescription,
          });
        }
      } catch (err) {
        toastCaptainError(copy.toasts.testFailed, err);
      }
    });
  }

  async function saveModel(modelId: XaiModelId) {
    const modelOverride = modelId === status.envModelId ? null : modelId;
    const next = await patchSettings({ modelOverride });
    if (next) toast.success(copy.toasts.modelSaved);
  }

  function toggleTradingHeavy() {
    const next = !tradingHeavy;
    setTradingHeavy(next);
    setGrokTradingHeavyEnabled(next);
    toast.success(
      next ? copy.toasts.warRoomDepthOn : copy.toasts.warRoomDepthOff,
    );
  }

  async function saveApiKey() {
    const trimmed = apiKeyDraft.trim();
    if (!trimmed) return;
    const next = await patchSettings({ apiKey: trimmed });
    if (next) {
      setApiKeyDraft("");
      setShowApiKey(false);
      toast.success(copy.toasts.apiKeySaved);
      await runTestConnection();
    }
  }

  async function clearUserApiKey() {
    const next = await patchSettings({ apiKey: null });
    if (next) {
      setTestResult(null);
      setLastTestError(null);
      toast.success(copy.toasts.personalKeyRemoved);
    }
  }

  async function clearConversation() {
    await withBusy(setClearing, async () => {
      try {
        await captainFetchJson("/api/ai/conversation", { method: "DELETE" });
        await refreshStatus();
        toast.success(copy.toasts.conversationCleared);
      } catch (err) {
        toastCaptainError(copy.toasts.clearConversationFailed, err);
      }
    });
  }

  function toggleDemoMode() {
    const next = !demoMode;
    setDemoMode(next);
    setGrokDemoModeEnabled(next);
    toast.success(
      next ? copy.toasts.demoEnabledTitle : copy.toasts.demoDisabledTitle,
      {
        description: next
          ? copy.toasts.demoEnabledDescription
          : copy.toasts.demoDisabledDescription,
      },
    );
  }

  async function copyMaskedKey() {
    if (!status.apiKeyMasked) return;
    try {
      await navigator.clipboard.writeText(status.apiKeyMasked);
      toast.success(copy.toasts.maskedKeyCopied);
    } catch {
      toast.error(copy.toasts.couldNotCopy);
    }
  }

  const path = resolveGrokConnectionPath(status);

  function openAssistant() {
    if (demoMode) {
      requestCaptainAiAssistant();
      return;
    }
    if (path.live) {
      requestCaptainAiAssistant();
      return;
    }
    toast.error(
      path.kind === "plan_required"
        ? copy.toasts.grokOnProFamily
        : copy.toasts.connectGrokFirst,
      {
        description:
          path.kind === "plan_required"
            ? planCopy.freePlanUpgradeHint
            : copy.toasts.connectGrokFreeDescription,
      },
    );
    setTab("connect");
  }

  const errorContext = grokErrorContextFromStatus(status);
  const showIncludedPrimary =
    status.grokIncludedWithPlan && !status.hasUserApiKey;
  const isFreePlan =
    !status.grokIncludedWithPlan && status.planId === "saas_free";

  const badge = pathStatusLabel(path, testResult, copy);
  const shellStatus = grokPathToIntegrationStatus(path.kind);

  const advancedTitle = status.hasUserApiKey
    ? copy.connect.advancedTitleIncluded
    : isFreePlan
      ? copy.connect.advancedTitleFree
      : copy.connect.advancedTitleIncluded;
  const advancedDescription = status.hasUserApiKey
    ? copy.connect.advancedDescByok
    : isFreePlan
      ? copy.connect.advancedDescFree
      : copy.connect.advancedDescIncluded;

  return (
    <TooltipProvider delay={300}>
      <IntegrationPanelShell
        icon={Sparkles}
        title={copy.title}
        status={shellStatus}
        description={
          showIncludedPrimary || path.kind === "live_platform"
            ? copy.descriptionIncluded
            : copy.descriptionDefault
        }
        actions={
          <>
            <Button
              variant="gold"
              size="sm"
              className="captain-touch gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
              onClick={openAssistant}
            >
              <MessageSquare className="size-4" aria-hidden />
              {copy.openGrok}
            </Button>
            {status.hasConversation ? (
              <Button
                size="sm"
                variant="outline"
                className="captain-touch gap-2 border-border/70"
                disabled={clearing}
                onClick={() => void clearConversation()}
              >
                {clearing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="size-4" aria-hidden />
                )}
                {copy.clearHistory}
              </Button>
            ) : null}
          </>
        }
      >
        <SegmentedControl
          aria-label={copy.tablistAria}
          className="mb-5 w-full max-w-full captain-segmented--calm"
          options={copy.hubTabs.map(({ id, label }) => ({
            value: id,
            label,
            icon: HUB_TAB_ICONS[id],
          }))}
          value={tab}
          onChange={setTab}
        />

        {tab === "overview" ? (
          <div id="grok-panel-overview" className="space-y-4">
            <IntegrationInsetPanel className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <CaptainStatusDot
                  tone={
                    badge.tone === "ok"
                      ? "ok"
                      : badge.tone === "warn"
                        ? "warn"
                        : "idle"
                  }
                />
                <span className="font-medium text-foreground">
                  {badge.label}
                </span>
                <Badge variant="outline" className="font-mono text-xs">
                  {planCopy.labelForGrokPlanInclusion(
                    status.planId,
                    status.hasUserApiKey,
                    status.billingMode,
                  )}
                </Badge>
                {path.kind === "live_platform" ? (
                  <Badge variant="outline" className="text-xs">
                    {copy.badges.captainManaged}
                  </Badge>
                ) : null}
                {path.kind === "live_byok" ? (
                  <Badge variant="outline" className="text-xs">
                    {copy.connect.personalApiKeyBadge}
                  </Badge>
                ) : null}
              </div>
              <p className="captain-type-meta text-muted-foreground">
                {badge.whoPays}
              </p>
              {status.apiKeyMasked ? (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono text-xs text-muted-foreground">
                    {copy.activeKey(status.apiKeyMasked)}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => void copyMaskedKey()}
                  >
                    <Copy className="size-3" aria-hidden />
                    {copy.copyMasked}
                  </Button>
                </div>
              ) : null}
              <p className="font-mono text-xs text-muted-foreground">
                {copy.activeModel(modelLabelById(status.modelId))}
                <span className="block font-sans text-xs opacity-80">
                  {status.modelId}
                </span>
              </p>
              {testResult ? (
                <p className="captain-type-meta text-muted-foreground">
                  {copy.lastTest(
                    formatDateTime(testResult.testedAt, formatLocale),
                  )}
                  {testResult.ok && testResult.replyPreview
                    ? copy.lastTestOk(
                        testResult.latencyMs,
                        testResult.replyPreview,
                      )
                    : null}
                </p>
              ) : null}
              {status.dailyLimit > 0 ? (
                <UsageMeter
                  used={status.dailyUsed}
                  limit={status.dailyLimit}
                  usage={copy.usage}
                />
              ) : null}
              {status.monthly && status.monthly.limit > 0 ? (
                <GrokMonthlyUsageMeter
                  monthly={status.monthly}
                  usage={copy.usage}
                  formatLocale={formatLocale}
                />
              ) : null}
            </IntegrationInsetPanel>

            <ModelPicker
              status={status}
              copy={copy}
              demoMode={demoMode}
              showIncludedPrimary={path.live || showIncludedPrimary}
              saving={saving}
              onSelect={(modelId) => void saveModel(modelId)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/50 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">
                {copy.model.warRoomDepth}{" "}
                {showRadarPreview ? (
                  <Link
                    href="/radar?tab=war-room"
                    className="text-[var(--captain-gold-dim)] underline-offset-2 hover:underline"
                  >
                    {copy.model.warRoomLink}
                  </Link>
                ) : (
                  <span className="text-muted-foreground/80">
                    {copy.model.warRoomLink}
                  </span>
                )}
              </p>
              <Button
                size="sm"
                variant={tradingHeavy ? "gold" : "outline"}
                onClick={toggleTradingHeavy}
                className={cn(
                  "h-8 min-h-8 px-3 text-xs",
                  tradingHeavy &&
                    "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
                )}
              >
                {tradingHeavy ? copy.model.warRoomOn : copy.model.warRoomOff}
              </Button>
            </div>

            <IntegrationInsetPanel className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    {copy.demoSectionTitle}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {copy.demoSectionHint}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className={cn(
                    "captain-touch shrink-0 gap-2 border-border/70",
                    demoMode &&
                      "border-cyan-500/40 bg-cyan-500/10 text-cyan-200",
                  )}
                  onClick={toggleDemoMode}
                >
                  <FlaskConical className="size-4" aria-hidden />
                  {demoMode ? copy.demoOn : copy.demoMode}
                </Button>
              </div>
              {demoMode ? (
                <Badge className="border-cyan-500/30 bg-cyan-500/10 text-cyan-200">
                  {copy.badges.previewOnly}
                </Badge>
              ) : null}
            </IntegrationInsetPanel>

            <p className="captain-type-meta text-muted-foreground">
              {aiCopy.disclaimer}
            </p>
            {lastTestError ? (
              <GrokErrorCard kind={lastTestError} errorContext={errorContext} />
            ) : !path.live && path.kind === "plan_required" ? (
              <GrokErrorCard kind="plan_locked" errorContext={errorContext} />
            ) : !path.live && path.kind === "included_setup" ? (
              <GrokErrorCard kind="no_key" errorContext={errorContext} />
            ) : !path.live ? (
              <GrokErrorCard kind="no_key" errorContext={errorContext} />
            ) : null}
          </div>
        ) : null}

        {tab === "connect" ? (
          <div id="grok-panel-connect" className="space-y-4">
            {isFreePlan && !status.hasUserApiKey ? (
              <FreePlanUpgradePanel copy={copy} />
            ) : null}

            {showIncludedPrimary ? (
              <IncludedWithPlanCard
                status={status}
                path={path}
                copy={copy}
                planCopy={planCopy}
              />
            ) : null}

            <button
              type="button"
              className="captain-touch flex w-full items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/40 px-3.5 py-3 text-left hover:bg-muted/20"
              aria-expanded={showAdvancedByok}
              onClick={() => setShowAdvancedByok((open) => !open)}
            >
              <span>
                <span className="block text-sm font-medium text-foreground">
                  {advancedTitle}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                  {advancedDescription}
                </span>
              </span>
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-transform",
                  showAdvancedByok && "rotate-180",
                )}
                aria-hidden
              />
            </button>

            {showAdvancedByok ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {copy.connect.consumerNote}
                </p>

                <IntegrationInsetPanel className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="grok-api-key">
                      {status.hasUserApiKey
                        ? copy.connect.replaceApiKey
                        : copy.connect.apiKey}
                    </Label>
                    <div className="relative">
                      <Input
                        id="grok-api-key"
                        type={showApiKey ? "text" : "password"}
                        autoComplete="off"
                        placeholder={copy.connect.apiKeyPlaceholder}
                        value={apiKeyDraft}
                        onChange={(e) => setApiKeyDraft(e.target.value)}
                        disabled={saving || testing}
                        className="pr-10 font-mono text-xs"
                      />
                      <button
                        type="button"
                        className="captain-touch absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowApiKey((v) => !v)}
                        aria-label={
                          showApiKey
                            ? copy.connect.hideApiKey
                            : copy.connect.showApiKey
                        }
                      >
                        {showApiKey ? (
                          <EyeOff className="size-4" aria-hidden />
                        ) : (
                          <Eye className="size-4" aria-hidden />
                        )}
                      </button>
                    </div>
                    <p
                      className="captain-type-meta text-muted-foreground"
                      data-testid="grok-byok-own-data-note"
                    >
                      {copy.connect.byokOwnDataOnly}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-2 border-border/70"
                      render={
                        <a
                          href={XAI_CONSOLE_API_KEYS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={copy.connect.getKey}
                        />
                      }
                    >
                      {copy.connect.getKey}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={
                        testing || (!apiKeyDraft.trim() && !status.configured)
                      }
                      onClick={() =>
                        void runTestConnection(apiKeyDraft.trim() || undefined)
                      }
                      className="gap-2"
                    >
                      {testing ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Radio className="size-4" aria-hidden />
                      )}
                      {copy.connect.testConnection}
                    </Button>
                    <Button
                      size="sm"
                      disabled={saving || !apiKeyDraft.trim()}
                      onClick={() => void saveApiKey()}
                      className="gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
                    >
                      {saving ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : null}
                      {copy.connect.saveApiKey}
                    </Button>
                    {status.hasUserApiKey ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={saving}
                        onClick={() => void clearUserApiKey()}
                      >
                        {copy.connect.removePersonalKey}
                      </Button>
                    ) : null}
                  </div>
                  {status.hasUserApiKey && status.grokIncludedWithPlan ? (
                    <p className="captain-type-meta text-muted-foreground">
                      {copy.connect.removePersonalKeyHint}
                    </p>
                  ) : null}
                </IntegrationInsetPanel>

                {lastTestError ? (
                  <GrokErrorCard
                    kind={lastTestError}
                    errorContext={errorContext}
                  />
                ) : null}

                <p className="text-xs text-muted-foreground">
                  {copy.connect.keysEncrypted}{" "}
                  <Link
                    href="/help?q=ai-enable"
                    className="underline-offset-2 hover:text-foreground hover:underline"
                  >
                    {copy.connect.troubleshootingHelp}
                  </Link>
                </p>
              </>
            ) : null}
          </div>
        ) : null}
      </IntegrationPanelShell>
    </TooltipProvider>
  );
}

/** @deprecated Use GrokConnectionHub */
export const XaiIntegrationPanel = GrokConnectionHub;

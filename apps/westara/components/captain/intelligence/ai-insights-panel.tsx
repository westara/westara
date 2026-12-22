"use client";

import { Lightbulb, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { useEffect } from "react";
import { AiCopyButton } from "@/components/captain/ai-copy-button";
import { AiInsightsSkeleton } from "@/components/captain/ai-loading-skeletons";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { AiAnswerFeedback } from "@/components/captain/intelligence/ai-answer-feedback";
import {
  AiGeneratedTag,
  AiSourceNote,
} from "@/components/captain/intelligence/ai-generated-label";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import { Button } from "@/components/ui/button";
import { useAiAssistantCopy } from "@/hooks/use-ai-assistant-copy";
import { useAiInsightScopeLabels } from "@/hooks/use-ai-insight-scope-labels";
import { useAiInsights } from "@/hooks/use-ai-insights";
import { useAiInsightsCopy } from "@/hooks/use-ai-insights-copy";
import { buildPlanUpgradeRescuePanel } from "@/lib/billing/plan-upgrade-rescue-shared";
import { isModelGeneratedSource } from "@/lib/captain/ai/ai-generated-marking-shared";
import { aiInsightsCardFeedbackFingerprint } from "@/lib/captain/ai/ai-insights-fingerprint-shared";
import type {
  AiInsightAction,
  AiInsightCard,
  AiInsightsResult,
  CaptainOpenInsightsDetail,
} from "@/lib/captain/ai/ai-insights-shared";
import { introAskExamples } from "@/lib/captain/intro-scene/intro-scene-ask-examples";
import { cn } from "@/lib/utils";

function insightCardCopyText(card: AiInsightCard): string {
  const lines = [card.title, card.summary];
  if (card.detail?.trim()) lines.push(card.detail);
  return lines.join("\n\n");
}

function InsightActionButton({
  action,
  onFollowUp,
  onNavigate,
}: {
  action: AiInsightAction;
  onFollowUp: (prompt: string) => void;
  onNavigate: () => void;
}) {
  if (action.kind === "link" && action.href) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="ai-insight-action captain-touch captain-type-meta h-11 min-h-11 sm:h-10 sm:min-h-10"
        render={<Link href={action.href} onClick={onNavigate} />}
      >
        {action.label}
      </Button>
    );
  }

  if (action.kind === "ai_followup" && action.prompt) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ai-insight-action captain-touch captain-type-meta h-11 min-h-11 gap-1 sm:h-10 sm:min-h-10"
        onClick={() => onFollowUp(action.prompt ?? action.label)}
      >
        <Sparkles className="size-3" aria-hidden />
        {action.label}
      </Button>
    );
  }

  return null;
}

function InsightCardView({
  card,
  copy,
  onFollowUp,
  onNavigate,
  aiGenerated,
  feedbackFingerprint,
  feedbackCopy,
}: {
  card: AiInsightCard;
  aiGenerated: boolean;
  copy: ReturnType<typeof useAiInsightsCopy>;
  onFollowUp: (prompt: string) => void;
  onNavigate: () => void;
  feedbackFingerprint: string | null;
  feedbackCopy: ReturnType<typeof useAiAssistantCopy>["feedback"];
}) {
  return (
    <article
      className="ai-insight-card"
      aria-labelledby={`insight-${card.id}-title`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3
          id={`insight-${card.id}-title`}
          className="ai-insight-card__title min-w-0 flex-1 text-pretty break-words font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-sm"
        >
          {card.title}
        </h3>
        <AiCopyButton
          text={insightCardCopyText(card)}
          label={copy.copyInsight(card.title)}
          successMessage={copy.insightCopied}
          aiGenerated={aiGenerated}
        />
      </div>
      <p className="ai-insight-card__summary mt-1.5 break-words text-sm leading-relaxed text-foreground/90">
        {card.summary}
      </p>
      {card.detail ? (
        <p className="ai-insight-card__detail captain-type-meta mt-2 break-words font-mono text-muted-foreground">
          {card.detail}
        </p>
      ) : null}
      {card.actions.length > 0 ? (
        <div className="ai-insight-card__actions mt-3 flex flex-wrap gap-2">
          {card.actions.map((action) => (
            <InsightActionButton
              key={`${card.id}-${action.label}`}
              action={action}
              onFollowUp={onFollowUp}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ) : null}
      {aiGenerated && feedbackFingerprint ? (
        <AiAnswerFeedback
          task="insights"
          fingerprint={aiInsightsCardFeedbackFingerprint(
            feedbackFingerprint,
            card.id,
          )}
          copy={feedbackCopy}
          className="ai-insight-card__feedback"
        />
      ) : null}
    </article>
  );
}

function InsightsSourceBadge({
  source,
  copy,
}: {
  source: AiInsightsResult["source"];
  copy: ReturnType<typeof useAiInsightsCopy>;
}) {
  if (source === "grok") {
    return (
      <p className="captain-type-meta mt-2 text-muted-foreground/80">
        {copy.poweredByGrok}
      </p>
    );
  }

  return (
    <p className="captain-type-meta mt-2 text-muted-foreground/80">
      {copy.localAnalysis}
    </p>
  );
}

function QuotaNotice({
  message,
  copy,
}: {
  message: string;
  copy: ReturnType<typeof useAiInsightsCopy>;
}) {
  return (
    <p className="captain-type-meta mt-2 text-muted-foreground">
      {message}{" "}
      <Link
        href="/settings/integrations"
        className="text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
      >
        {copy.viewUsage}
      </Link>
    </p>
  );
}

export type AiInsightsPanelProps = {
  request: CaptainOpenInsightsDetail;
  enabled?: boolean;
  refreshNonce?: number;
  onFollowUp: (prompt: string) => void;
  onNavigate: () => void;
  onLoaded?: (result: AiInsightsResult) => void;
  onRefreshingChange?: (refreshing: boolean) => void;
  className?: string;
  testId?: string;
};

export function AiInsightsPanel({
  request,
  enabled = true,
  refreshNonce = 0,
  onFollowUp,
  onNavigate,
  onLoaded,
  onRefreshingChange,
  className,
  testId = "ai-insights-panel",
}: AiInsightsPanelProps) {
  const copy = useAiInsightsCopy();
  const askExamples = introAskExamples(useLocale());
  const { feedback: feedbackCopy } = useAiAssistantCopy();
  const scopeLabels = useAiInsightScopeLabels();
  const { insights, error, quotaHit, isInitialLoad, isRegenerating, retry } =
    useAiInsights(request, { enabled, refreshNonce });

  const {
    insightsUpdatedGrok,
    insightsUpdatedLocal,
    regenerating,
    regeneratingScope,
  } = copy;

  useEffect(() => {
    if (insights && onLoaded) onLoaded(insights);
  }, [insights, onLoaded]);

  useEffect(() => {
    onRefreshingChange?.(isRegenerating);
  }, [isRegenerating, onRefreshingChange]);

  const scopeLabel = scopeLabels[request.scope];
  const statusMessage =
    insights?.source === "grok" ? insightsUpdatedGrok : insightsUpdatedLocal;

  if (isInitialLoad) {
    return <AiInsightsSkeleton />;
  }

  if (error && !insights) {
    return (
      <CaptainEmptyState
        variant="calm"
        icon={Lightbulb}
        title={copy.unavailableTitle}
        description={quotaHit ? copy.quotaDescription : error}
        className="py-12"
      >
        {quotaHit ? (
          <Button
            variant="outline"
            size="sm"
            className="captain-touch"
            render={<Link href="/settings/integrations" />}
          >
            {copy.openIntegrations}
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={retry}
            className="captain-touch gap-1.5"
          >
            <RefreshCw className="size-4" aria-hidden />
            {copy.tryAgain}
          </Button>
        )}
      </CaptainEmptyState>
    );
  }

  if (!insights) return null;

  const aiGenerated = isModelGeneratedSource(insights.source);

  return (
    <div
      className={cn(
        "ai-insights-body space-y-4",
        isRegenerating && "ai-insights-refreshing",
        className,
      )}
      data-testid={testId}
      aria-busy={isRegenerating}
      {...(aiGenerated ? { "data-ai-generated": "true" } : {})}
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {isRegenerating
          ? regeneratingScope(scopeLabel.toLowerCase())
          : statusMessage}
      </div>

      {isRegenerating ? (
        <p className="ai-insights-regenerate-banner captain-type-meta text-center text-muted-foreground">
          {regenerating}
        </p>
      ) : null}

      {insights.planUpgradeFriction === "ai_insights" ? (
        <PlanUpgradeRescueCard
          panel={buildPlanUpgradeRescuePanel({ kind: "ai_insights" })}
          variant="compact"
        />
      ) : null}

      {error ? (
        <div
          className="rounded-lg border border-[var(--captain-crimson)]/25 bg-[var(--captain-crimson)]/5 px-3 py-2 text-sm text-foreground"
          role="alert"
        >
          <p>{error}</p>
          {quotaHit ? (
            <QuotaNotice message={copy.quotaMessage} copy={copy} />
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={retry}
              className="captain-touch captain-type-meta mt-2 h-11 min-h-11 gap-1.5 sm:h-10 sm:min-h-10"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              {copy.tryAgain}
            </Button>
          )}
        </div>
      ) : null}

      <div className="ai-insights-headline space-y-1">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="captain-type-label text-muted-foreground">
              {copy.summary}
            </p>
            {aiGenerated ? <AiGeneratedTag /> : null}
          </div>
          <AiCopyButton
            text={insights.headline}
            label={copy.copySummary}
            successMessage={copy.summaryCopied}
            aiGenerated={aiGenerated}
          />
        </div>
        <p className="mt-1 text-pretty break-words text-sm leading-relaxed text-foreground">
          {insights.headline}
        </p>
        <InsightsSourceBadge source={insights.source} copy={copy} />
      </div>

      {insights.cards.length === 0 ? (
        <CaptainEmptyState
          variant="calm"
          icon={Lightbulb}
          title={copy.emptyTitle}
          description={copy.emptyDescription}
          className="py-8"
        >
          {askExamples.map((question) => (
            <button
              key={question}
              type="button"
              className="captain-touch inline-flex min-h-11 items-center rounded-full border border-border/70 px-3 text-left text-sm text-foreground"
              onClick={() => onFollowUp(question)}
            >
              {question}
            </button>
          ))}
        </CaptainEmptyState>
      ) : (
        <div className="space-y-3">
          {insights.cards.map((card) => (
            <InsightCardView
              key={card.id}
              card={card}
              copy={copy}
              onFollowUp={onFollowUp}
              onNavigate={onNavigate}
              aiGenerated={aiGenerated}
              feedbackFingerprint={insights.feedbackFingerprint ?? null}
              feedbackCopy={feedbackCopy}
            />
          ))}
        </div>
      )}

      <footer className="ai-insights-label-footer border-t border-border/30 pt-3">
        <AiSourceNote aiGenerated={aiGenerated} />
      </footer>
    </div>
  );
}

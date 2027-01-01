"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import {
  HelpAnswerBody,
  HelpSearchEmpty,
  UsefulFeedback,
} from "@/components/captain/help/help-faq-parts";
import { AiCompactNote } from "@/components/captain/intelligence/ai-generated-label";
import { Input } from "@/components/ui/input";
import type { CaptainSearchCompositionProps } from "@/hooks/use-captain-search-query";
import { useIsSovereignOptional } from "@/hooks/use-no-built-in-ai-source";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { earlyAccessFeedbackHref } from "@/lib/captain/core/early-access-shared";
import { CAPTAIN_SEARCH_INPUT_PROPS } from "@/lib/captain/core/toolbar-ui-shared";
import {
  HELP_GUIDE_ASK_MIN_CHARS,
  type HelpGuideAskResult,
  type HelpGuideSource,
  helpQueryLooksLikeQuestion,
} from "@/lib/captain/help/help-guide-ask-shared";

export type HelpGuideMatchRow = {
  id: string;
  question: string;
  excerpt: string;
  meta: string;
};

type HelpGuideAskProps = {
  query: string;
  onQueryChange: (value: string) => void;
  compositionProps: CaptainSearchCompositionProps;
  matches: readonly HelpGuideMatchRow[];
  filtering: boolean;
  onOpenArticle: (id: string) => void;
  resultsLabel?: string;
};

type Phase = "idle" | "loading" | "ready" | "error" | "limited";

function isHelpGuideResult(value: unknown): value is HelpGuideAskResult {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return (
    status === "answer" ||
    status === "unknown" ||
    status === "articles" ||
    status === "no_match"
  );
}

/**
 * One Help & Learn field. Typing filters guides.
 * Ask Westara is a text action once the query is long enough.
 * Enter asks only when the text looks like a question.
 */
export function HelpGuideAsk({
  query,
  onQueryChange,
  compositionProps,
  matches,
  filtering,
  onOpenArticle,
  resultsLabel,
}: HelpGuideAskProps) {
  const t = useTranslations("help.ui.guideAsk");
  const feedback = useOptionalFeedbackSheet();
  const inputId = useId();
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<HelpGuideAskResult | null>(null);
  const [asked, setAsked] = useState("");

  const trimmed = query.trim();
  const canAsk =
    trimmed.length >= HELP_GUIDE_ASK_MIN_CHARS && phase !== "loading";

  async function submit(text: string) {
    const next = text.trim();
    if (next.length < HELP_GUIDE_ASK_MIN_CHARS || phase === "loading") return;
    if (next !== query) onQueryChange(next);
    setAsked(next);
    setPhase("loading");
    setResult(null);
    try {
      const data = await captainFetchJson<unknown>("/api/help/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: next }),
      });
      if (!isHelpGuideResult(data)) {
        setPhase("error");
        return;
      }
      setResult(data);
      setPhase("ready");
    } catch (err) {
      setPhase(
        err instanceof CaptainFetchError && err.status === 429
          ? "limited"
          : "error",
      );
    }
  }

  function dismissAnswer() {
    setResult(null);
    setAsked("");
    setPhase("idle");
  }

  function clear() {
    onQueryChange("");
    dismissAnswer();
  }

  function contactSupport() {
    if (feedback) feedback.openFeedback();
  }

  const sources: HelpGuideSource[] =
    result && result.status !== "no_match" ? result.sources.slice(0, 3) : [];
  const showContact =
    result?.status === "no_match" || result?.status === "unknown";
  const sovereign = useIsSovereignOptional();
  const showAsk = !sovereign && canAsk && phase === "idle";
  const showEmpty =
    filtering && matches.length === 0 && phase !== "loading" && !result;

  return (
    <section
      className="help-guide-ask space-y-3"
      data-testid="help-guide-ask"
      aria-busy={phase === "loading" || undefined}
    >
      <form
        className="space-y-1"
        onSubmit={(event) => {
          event.preventDefault();
          if (!sovereign && helpQueryLooksLikeQuestion(query))
            void submit(query);
        }}
      >
        <div className="relative min-w-0">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <label className="sr-only" htmlFor={inputId}>
            {t("composerAria")}
          </label>
          <Input
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              if (next.trim() !== asked) dismissAnswer();
              onQueryChange(next);
            }}
            placeholder={t("placeholder")}
            maxLength={400}
            className="captain-input captain-search-input captain-touch h-11 rounded-xl border-border/55 pr-12 pl-10 shadow-none"
            aria-label={t("composerAria")}
            aria-controls="help-main-panel"
            data-testid="help-guide-ask-input"
            {...CAPTAIN_SEARCH_INPUT_PROPS}
            {...compositionProps}
          />
          {query ? (
            <button
              type="button"
              onClick={clear}
              className="captain-focus-ring absolute top-1/2 right-1.5 inline-flex size-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
              aria-label={t("clear")}
              data-testid="help-guide-ask-clear"
            >
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
        {showAsk ? (
          <div className="space-y-1">
            <button
              type="button"
              className="captain-focus-ring captain-touch inline-flex h-11 items-center text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
              data-testid="help-ask-submit"
              onClick={() => void submit(query)}
            >
              {t("submit")}
            </button>
            <p className="captain-type-meta text-muted-foreground text-pretty">
              {t("disclaimer")}
            </p>
          </div>
        ) : null}
      </form>

      <div aria-live="polite" className="space-y-3">
        {phase === "loading" ? (
          <p className="captain-type-meta text-muted-foreground">
            {t("searching")}
          </p>
        ) : null}
        {phase === "error" ? (
          <div className="space-y-1">
            <p
              className="captain-type-meta text-muted-foreground"
              role="status"
            >
              {t("error")}
            </p>
            <button
              type="button"
              className="captain-focus-ring captain-touch inline-flex h-11 items-center text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
              onClick={() => void submit(asked || query)}
            >
              {t("retry")}
            </button>
          </div>
        ) : null}
        {phase === "limited" ? (
          <p className="captain-type-meta text-muted-foreground" role="status">
            {t("limited")}
          </p>
        ) : null}
        {result?.status === "answer" ? (
          <div
            className="space-y-2"
            data-testid="help-guide-ask-answer"
            data-ai-generated="true"
          >
            <HelpAnswerBody answer={result.answer} />
            <AiCompactNote />
            <p className="captain-type-meta text-muted-foreground text-pretty">
              {t("disclaimer")}
            </p>
          </div>
        ) : null}
        {showContact ? (
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">
              {t("noMatchTitle")}
            </p>
            <p className="captain-type-meta text-muted-foreground text-pretty">
              {t("noMatchHint")}
            </p>
          </div>
        ) : null}
        {result?.status === "articles" ? (
          <p className="captain-type-meta text-muted-foreground text-pretty">
            {t("unavailable")}
          </p>
        ) : null}
        {sources.length > 0 ? (
          <div className="space-y-1.5">
            <p className="captain-type-meta text-muted-foreground">
              {result?.status === "answer" ? t("sources") : t("closest")}
            </p>
            <ul className="space-y-1">
              {sources.map((source) => (
                <li key={source.id}>
                  <button
                    type="button"
                    className="captain-focus-ring captain-touch inline-flex min-h-11 items-center text-left text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
                    onClick={() => onOpenArticle(source.id)}
                  >
                    {source.question}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {result?.status === "answer" && sources[0] ? (
          <UsefulFeedback itemId={sources[0].id} />
        ) : null}
        {showContact ? (
          feedback ? (
            <button
              type="button"
              className="captain-focus-ring captain-touch inline-flex h-11 items-center text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
              onClick={contactSupport}
            >
              {t("contact")}
            </button>
          ) : (
            <a
              href={earlyAccessFeedbackHref()}
              className="captain-focus-ring captain-touch inline-flex h-11 items-center text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
            >
              {t("contact")}
            </a>
          )
        ) : null}
      </div>

      {filtering && matches.length > 0 ? (
        <section aria-labelledby="help-search-heading" className="space-y-2">
          <h2
            id="help-search-heading"
            className="px-0.5 text-sm font-semibold tracking-tight text-foreground"
          >
            {resultsLabel}
          </h2>
          <ul className="help-faq-panel divide-y divide-border/40">
            {matches.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpenArticle(item.id)}
                  className="help-guide-row captain-touch captain-focus-ring"
                >
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block text-[0.9375rem] font-medium leading-snug text-foreground sm:text-sm">
                      {item.question}
                    </span>
                    {item.excerpt ? (
                      <span className="mt-0.5 line-clamp-2 block captain-type-meta text-muted-foreground text-pretty">
                        {item.excerpt}
                      </span>
                    ) : null}
                    <span className="mt-0.5 block captain-type-meta text-muted-foreground/80">
                      {item.meta}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {showEmpty ? (
        <HelpSearchEmpty
          title={t("noGuides")}
          hint={t("noMatchHint")}
          clearLabel={t("clear")}
          browseLabel={sovereign ? undefined : t("noGuidesAsk")}
          onClear={clear}
          onBrowse={sovereign ? undefined : () => void submit(query)}
          contactLabel={t("contact")}
          onContact={feedback ? contactSupport : undefined}
          contactHref={feedback ? undefined : earlyAccessFeedbackHref()}
        />
      ) : null}
    </section>
  );
}

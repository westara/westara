"use client";

import type { UIMessage } from "ai";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Info,
  Plus,
  RefreshCw,
  RotateCw,
  X,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, type RefObject, useState } from "react";

import { AiCopyButton } from "@/components/captain/ai-copy-button";
import { GrokErrorCard } from "@/components/captain/grok-error-card";
import { AiAnswerFeedback } from "@/components/captain/intelligence/ai-answer-feedback";
import { AiAnswerMarkdown } from "@/components/captain/intelligence/ai-answer-markdown";
import {
  messageText,
  toolNamesFromMessage,
} from "@/components/captain/intelligence/ai-assistant-sheet-shared";
import { AiGeneratedTag } from "@/components/captain/intelligence/ai-generated-label";
import { AskSetupStarters } from "@/components/captain/intelligence/ask-setup-starters";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import type { AiAssistantCopy } from "@/hooks/use-ai-assistant-copy";
import { askReplyFeedbackTask } from "@/lib/captain/ai/ai-answer-feedback-shared";
import { askAnswerHasMore } from "@/lib/captain/ai/ai-answer-markdown-shared";
import type { AskStep } from "@/lib/captain/ai/ai-ask-steps-shared";
import { isAiTransportErrorText } from "@/lib/captain/ai/ai-client-error-shared";
import type { ActionProposalView } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import type {
  XaiErrorContext,
  XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";
import type { MessageFormatPart } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

const ASK_HELP_HREF = "/help?item=ai-analyst-not-advisor";
const MENU_PATH = "M4 8h16M4 16h10";
const CHART_PATH = "M4 20V10M10 20V4M16 20v-7M22 20H2";

function AskSparkle({ className }: { className?: string }) {
  return (
    <svg
      className={cn("ask-spark", className)}
      viewBox="0 0 24 24"
      role="presentation"
      focusable="false"
    >
      <path
        d="M12 2.5c.5 4.6 2.9 7 7.5 7.5v.1c-4.6.5-7 2.9-7.5 7.5h-.1c-.5-4.6-2.9-7-7.5-7.5V10c4.6-.5 7-2.9 7.5-7.5z"
        fill="currentColor"
      />
    </svg>
  );
}

function AskLineIcon({
  d,
  className,
  children,
}: {
  d?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      role="presentation"
      focusable="false"
    >
      {d ? <path d={d} /> : children}
    </svg>
  );
}

function AskScopeIcon({ className }: { className?: string }) {
  return (
    <AskLineIcon className={className}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
    </AskLineIcon>
  );
}

function AskSteps({
  steps,
  label,
}: {
  steps: readonly AskStep[];
  label: (step: AskStep) => string;
}) {
  return (
    <div className="ask-thinking" role="status" aria-live="polite" aria-busy>
      <div className="ask-thinking__row">
        <AskSparkle className="ask-spark--lead" />
        <div className="ask-steps">
          {steps.map((step) => (
            <span
              key={step.key}
              className={cn("ask-step", step.done ? "is-done" : "is-running")}
            >
              {step.done ? (
                <Check className="ask-step__check" aria-hidden />
              ) : (
                <i className="ask-step__dot" aria-hidden />
              )}
              {step.done ? label(step) : `${label(step)} …`}
            </span>
          ))}
        </div>
      </div>
      <div className="ask-skel" aria-hidden>
        <i style={{ width: "92%" }} />
        <i style={{ width: "84%" }} />
        <i style={{ width: "61%" }} />
      </div>
    </div>
  );
}

const NO_EXPLAIN_REPLIES: ReadonlySet<string> = new Set();

function AskAnswer({
  message,
  text,
  modelReply,
  streaming,
  copy,
  person,
  onNavigate,
  explainReplyIds,
}: {
  message: UIMessage;
  text: string;
  modelReply: boolean;
  streaming: boolean;
  copy: AiAssistantCopy;
  person: string;
  onNavigate: () => void;
  explainReplyIds: ReadonlySet<string>;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const hasMore = !streaming && askAnswerHasMore(text);
  return (
    <article
      className={cn("ask-answer", collapsed && hasMore && "is-collapsed")}
      aria-label={copy.answerAria}
      data-testid="ask-westara-answer"
      {...(modelReply ? { "data-ai-generated": "true" } : {})}
    >
      <AiAnswerMarkdown
        markdown={text}
        person={person}
        sourceAria={copy.sourceAria}
        onNavigate={onNavigate}
      />
      {hasMore ? (
        <button
          type="button"
          className="ask-less"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((prev) => !prev)}
        >
          {collapsed ? copy.moreInfo : copy.lessInfo}
          {collapsed ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
        </button>
      ) : null}
      <div className="ask-meta">
        {modelReply ? <AiGeneratedTag side="top" /> : null}
        <span className="ask-meta__sp" />
        {!streaming ? (
          <>
            <AiAnswerFeedback
              task={askReplyFeedbackTask(message.id, explainReplyIds)}
              fingerprint={
                explainReplyIds.has(message.id)
                  ? `explain:${message.id}`
                  : `chat:${message.id}`
              }
              toolNames={toolNamesFromMessage(message)}
              copy={copy.feedback}
              className="ask-feedback"
            />
            <AiCopyButton
              text={text}
              label={copy.copyReplyLabel}
              successMessage={copy.replyCopied}
              aiGenerated={modelReply}
              className="ask-icon-btn ask-icon-btn--sm"
            />
          </>
        ) : null}
      </div>
    </article>
  );
}

function AskErrorTile({
  copy,
  onRetry,
}: {
  copy: AiAssistantCopy;
  onRetry?: () => void;
}) {
  return (
    <div
      className="ask-tile ask-err"
      role="alert"
      data-testid="ask-westara-error"
    >
      <Info className="ask-err__icon" aria-hidden />
      <div className="min-w-0">
        <p className="ask-err__title">{copy.errorTitle}</p>
        <p className="ask-err__body">{copy.errorBody}</p>
        {onRetry ? (
          <button type="button" className="ask-retry" onClick={onRetry}>
            <RotateCw aria-hidden />
            {copy.retry}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function AskSheetHeader({
  surface,
  headerTitle,
  title,
  backAria,
  menuAria,
  allowClear,
  onClear,
  onBack,
  onRecap,
  menuNewChat,
  recapLink,
  menuWhatItSees,
  onNavigate,
  regenerateAria,
  onRefreshRecap,
  closeAria,
}: {
  surface: "ask" | "recap";
  headerTitle: string | null;
  title: string;
  backAria: string;
  menuAria: string;
  allowClear: boolean;
  onClear: () => void;
  onBack: () => void;
  onRecap: () => void;
  recapLink: string;
  menuWhatItSees: string;
  onNavigate: () => void;
  regenerateAria: string;
  onRefreshRecap: () => void;
  closeAria: string;
  menuNewChat: string;
}) {
  return (
    <header className="ask-head">
      {surface === "recap" ? (
        <button
          type="button"
          className="ask-icon-btn"
          aria-label={backAria}
          onClick={onBack}
        >
          <ChevronLeft aria-hidden />
        </button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            className="ask-icon-btn"
            aria-label={menuAria}
            data-testid="ask-westara-menu"
          >
            <AskLineIcon d={MENU_PATH} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={6}
            className="ask-menu w-auto min-w-[15rem]"
          >
            <DropdownMenuItem
              className="ask-menu__item"
              disabled={!allowClear}
              onClick={() => void onClear()}
            >
              <Plus aria-hidden />
              {menuNewChat}
            </DropdownMenuItem>
            <DropdownMenuItem className="ask-menu__item" onClick={onRecap}>
              <AskLineIcon d={CHART_PATH} />
              {recapLink}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="ask-menu__item"
              render={<Link href={ASK_HELP_HREF} />}
              onClick={onNavigate}
            >
              <Info aria-hidden />
              {menuWhatItSees}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <SheetTitle
        className={cn("ask-head__title", headerTitle == null && "sr-only")}
      >
        {headerTitle ?? title}
      </SheetTitle>
      <div className="flex items-center gap-0.5">
        {surface === "recap" ? (
          <button
            type="button"
            className="ask-icon-btn"
            aria-label={regenerateAria}
            onClick={onRefreshRecap}
          >
            <RefreshCw className="size-4" aria-hidden />
          </button>
        ) : null}
        <SheetClose
          render={
            <button
              type="button"
              className="ask-icon-btn"
              aria-label={closeAria}
            />
          }
        >
          <X aria-hidden />
        </SheetClose>
      </div>
    </header>
  );
}

export function AskFirstUse({
  copy,
  onAck,
  onNavigate,
}: {
  copy: AiAssistantCopy;
  onAck: () => void;
  onNavigate: () => void;
}) {
  return (
    <div
      className="ask-tile ask-first-use"
      data-testid="ask-westara-disclosure"
    >
      <p className="ask-first-use__title">{copy.firstUseTitle}</p>
      <p className="ask-first-use__body">{copy.firstUseBody}</p>
      <p className="ask-first-use__advice">{copy.firstUseAdvice}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" className="ask-retry" onClick={onAck}>
          {copy.firstUseAck}
        </button>
        <Link
          href={ASK_HELP_HREF}
          className="ask-first-use__more"
          onClick={onNavigate}
        >
          {copy.firstUseLearnMore}
        </Link>
      </div>
    </div>
  );
}

export function AskStartScreen({
  greetingParts,
  name,
  copy,
  scopeLine,
  planLocked,
  starters,
  onStarter,
  noData = false,
  onNavigate,
  monthLabel,
  onRecap,
}: {
  greetingParts: MessageFormatPart[] | null;
  name: string | null;
  copy: AiAssistantCopy;
  scopeLine: string;
  planLocked: boolean;
  starters: readonly { tag: string; q: string }[];
  onStarter: (text: string) => void;
  /** Nothing of the captain's own yet: the first questions are about setup. */
  noData?: boolean;
  onNavigate: () => void;
  monthLabel: string;
  onRecap: () => void;
}) {
  return (
    <div className="ask-start">
      <div className="ask-hello">
        <h2 className="ask-greet">
          {greetingParts
            ? greetingParts.map((part, index) =>
                part.type === "text" ? (
                  // biome-ignore lint/suspicious/noArrayIndexKey: static template parts
                  <span key={index}>{part.value}</span>
                ) : (
                  <span key={part.key} className="ask-greet__name">
                    {name}
                  </span>
                ),
              )
            : copy.greeting(null)}
        </h2>
        <p className="ask-purpose">{copy.purpose}</p>
        {scopeLine ? (
          <p className="ask-scope-line">
            <AskScopeIcon />
            <span>{scopeLine}</span>
          </p>
        ) : null}
      </div>
      {planLocked ? (
        <div className="ask-starters" data-testid="ai-assistant-plan-locked">
          {noData ? (
            <AskSetupStarters onNavigate={onNavigate} />
          ) : (
            <>
              <p className="ask-starters__label">{copy.lockedExamplesLabel}</p>
              {starters.map((starter) => (
                <div key={starter.q} className="ask-starter is-static">
                  <span className="ask-starter__tag">
                    <AskSparkle />
                    {starter.tag}
                  </span>
                  <span className="ask-starter__q">{starter.q}</span>
                </div>
              ))}
            </>
          )}
          <Link
            href="/settings/billing?plan=solo&source=ai_gate"
            className="ask-first-use__more"
          >
            {copy.lockedDemoLink}
          </Link>
        </div>
      ) : noData ? (
        <div className="ask-starters" data-testid="ask-setup-starters">
          <AskSetupStarters onNavigate={onNavigate} />
        </div>
      ) : (
        <div className="ask-starters">
          {starters.map((starter) => (
            <button
              key={starter.q}
              type="button"
              className="ask-starter"
              onClick={() => onStarter(starter.q)}
            >
              <span className="ask-starter__tag">
                <AskSparkle />
                {starter.tag}
              </span>
              <span className="ask-starter__q">{starter.q}</span>
            </button>
          ))}
        </div>
      )}
      {!planLocked ? (
        <button type="button" className="ask-recap-link" onClick={onRecap}>
          <AskLineIcon d={CHART_PATH} />
          <span>
            <b>{copy.recapLink(monthLabel)}</b>
            <span>{copy.recapLinkSub}</span>
          </span>
          <ChevronRight aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

export function AskChatThread({
  messages,
  isBusy,
  lastMessage,
  demoMode,
  planLocked,
  copy,
  person,
  onNavigate,
  awaitingReply,
  thinkingSteps,
  genericError,
  errorKind,
  showAiGateRescue,
  onRetry,
  quotaHit,
  captainName,
  errorContext,
  actionProposalView,
  categoryLabel,
  onReviewProposal,
  explainReplyIds = NO_EXPLAIN_REPLIES,
}: {
  messages: readonly UIMessage[];
  isBusy: boolean;
  lastMessage: UIMessage | undefined;
  demoMode: boolean;
  planLocked: boolean;
  copy: AiAssistantCopy;
  person: string;
  onNavigate: () => void;
  awaitingReply: boolean;
  thinkingSteps: readonly AskStep[];
  genericError: boolean;
  errorKind: XaiErrorKind | null;
  showAiGateRescue: boolean;
  onRetry: () => void;
  quotaHit: boolean;
  captainName: string;
  errorContext: XaiErrorContext;
  actionProposalView: ActionProposalView | null;
  categoryLabel: (category: string) => string;
  onReviewProposal: () => void;
  explainReplyIds?: ReadonlySet<string>;
}) {
  return (
    <div
      className="ask-chat"
      {...(planLocked ? { "data-testid": "ai-assistant-plan-locked" } : {})}
    >
      {messages.map((message) => {
        const isUser = message.role === "user";
        const text = messageText(message);
        if (isUser) {
          return (
            <div key={message.id} className="ask-user-bubble">
              {text}
            </div>
          );
        }
        if (!text.trim() || isAiTransportErrorText(text)) {
          return null;
        }
        const streaming = isBusy && message.id === lastMessage?.id;
        return (
          <AskAnswer
            key={message.id}
            message={message}
            text={text}
            modelReply={!demoMode}
            streaming={streaming}
            copy={copy}
            person={person}
            onNavigate={onNavigate}
            explainReplyIds={explainReplyIds}
          />
        );
      })}

      {awaitingReply && !planLocked ? (
        <AskSteps
          steps={thinkingSteps}
          label={(step) => copy.stepLabel(step.key)}
        />
      ) : null}

      {genericError ? (
        <AskErrorTile copy={copy} onRetry={onRetry} />
      ) : errorKind && !showAiGateRescue && !demoMode ? (
        <GrokErrorCard
          kind={errorKind}
          compact={quotaHit}
          captainName={captainName}
          errorContext={errorContext}
          tone="calm"
        />
      ) : null}

      {actionProposalView && !planLocked ? (
        <div className="ask-proposal">
          <p className="text-sm text-foreground">
            {actionProposalView.proposal.kind === "adjust_envelope"
              ? copy.adjustEnvelopeTitleWithCategory(
                  categoryLabel(actionProposalView.proposal.payload.category),
                )
              : actionProposalView.proposal.title}
          </p>
          <button
            type="button"
            className="ask-retry"
            onClick={onReviewProposal}
          >
            {copy.proposalReview}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AskComposerForm({
  canSend,
  onSubmit,
  input,
  onInput,
  copy,
  scopeAria,
  scopeChipLabel,
  isBusy,
  composerRef,
  note,
}: {
  canSend: boolean;
  onSubmit: (text: string) => void;
  input: string;
  onInput: (value: string) => void;
  copy: AiAssistantCopy;
  scopeAria: string;
  scopeChipLabel: string;
  isBusy: boolean;
  composerRef: RefObject<HTMLTextAreaElement | null>;
  note?: ReactNode;
}) {
  return (
    <div className="ask-composer">
      <form
        className={cn("ask-pill", canSend && "is-ready")}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(input);
        }}
      >
        <span className="ask-scope-chip" role="img" aria-label={scopeAria}>
          <AskScopeIcon />
          <span className="ask-scope-chip__label">{scopeChipLabel}</span>
        </span>
        <label htmlFor="captain-ai-message" className="sr-only">
          {copy.messageLabel}
        </label>
        <textarea
          ref={composerRef}
          id="captain-ai-message"
          name="captain-ai-message"
          value={input}
          onChange={(e) => onInput(e.target.value)}
          placeholder={copy.messagePlaceholder}
          rows={1}
          disabled={isBusy}
          autoComplete="off"
          spellCheck
          className="ask-pill__input"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit(input);
            }
          }}
        />
        <button
          type="submit"
          className="ask-send"
          aria-label={copy.send}
          disabled={!canSend}
        >
          <ArrowUp aria-hidden />
        </button>
      </form>
      {note}
    </div>
  );
}

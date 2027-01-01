"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useHouseholdPersonFilterLabel } from "@/components/captain/household/household-person-filter-chip";
import {
  AskChatThread,
  AskComposerForm,
  AskFirstUse,
  AskSheetHeader,
  AskStartScreen,
} from "@/components/captain/intelligence/ai-assistant-sheet-parts";
import {
  currentMonthLabel,
  greetingName,
  latestUserMessageText,
  messageText,
  resolveTransportErrorKind,
} from "@/components/captain/intelligence/ai-assistant-sheet-shared";
import { AiCompactNote } from "@/components/captain/intelligence/ai-generated-label";
import { AiInsightsPanel } from "@/components/captain/intelligence/ai-insights-panel";
import { AiRecategorizeConfirmSheet } from "@/components/captain/intelligence/ai-recategorize-confirm-sheet";
import { AskCreditMeter } from "@/components/captain/intelligence/ask-credit-meter";
import { AskFollowupChips } from "@/components/captain/intelligence/ask-followup-chips";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import { Sheet, SheetContent, SheetDescription } from "@/components/ui/sheet";
import { useAiAssistantCopy } from "@/hooks/use-ai-assistant-copy";
import { useAiInsightsCopy } from "@/hooks/use-ai-insights-copy";
import {
  type AskPanelSessionRestore,
  useAskPanelSessionPersistence,
} from "@/hooks/use-ask-panel-session-persistence";
import { useBridgeSetupProgress } from "@/hooks/use-bridge-setup-progress";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useHasFeature } from "@/hooks/use-entitlements";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMobileFormSheetKeyboardLayout } from "@/hooks/use-mobile-form-sheet-keyboard-layout";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { buildPlanUpgradeRescuePanel } from "@/lib/billing/plan-upgrade-rescue-shared";
import { isAskNetWorthMoveQuestion } from "@/lib/captain/ai/ai-ask-fast-path-shared";
import {
  askToolCallsFromParts,
  buildAskSteps,
} from "@/lib/captain/ai/ai-ask-steps-shared";
import { resolveInitialPromptSendDecision } from "@/lib/captain/ai/ai-assistant-initial-prompt-shared";
import { resolveAiAssistantGateUi } from "@/lib/captain/ai/ai-assistant-plan-gate-shared";
import {
  type AiChatMessage,
  readAskWestaraDisclosureAck,
  writeAskWestaraDisclosureAck,
} from "@/lib/captain/ai/ai-assistant-shared";
import type { AiChatContextRequest } from "@/lib/captain/ai/ai-chat-context-shared";
import {
  AI_CHAT_DEFAULT_MODE,
  resolveRecapInsightsRequest,
} from "@/lib/captain/ai/ai-chat-context-shared";
import { storedMessagesToUiMessages } from "@/lib/captain/ai/ai-chat-messages-shared";
import { isAiTransportErrorText } from "@/lib/captain/ai/ai-client-error-shared";
import type { CaptainOpenInsightsDetail } from "@/lib/captain/ai/ai-insights-shared";
import { buildPrepareExportProposalFromIntent } from "@/lib/captain/ai/ai-prepare-export-proposal-shared";
import { latestConfirmableActionProposalFromMessages } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import {
  aiAskConversationKey,
  canConfirmAiProposalUnderFilter,
} from "@/lib/captain/ai/ai-scope-shared";
import { classifyAiStreamError } from "@/lib/captain/ai/ai-stream-error";
import type { ExplainKpiToolInput } from "@/lib/captain/ai/ai-tools-shared";
import { lacksOwnFigures } from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  grokErrorContextFromStatus,
  isAiMonthlyLimitKind,
  isGrokDemoModeEnabled,
  type XaiErrorContext,
  type XaiIntegrationStatus,
} from "@/lib/captain/integrations/xai-integration-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import type { HouseholdRole } from "@/lib/household/roles-shared";
import { formatMessageParts } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

/**
 * „Westara fragen“ (P4, Design 08.10.2026): calm, number-first, one gold
 * accent. Header = menu · title · close; start = greeting + three tagged
 * facts-only starters + Überblick row; answers render as scannable documents
 * (safe markdown subset, numbered in-app sources); footer = follow-up chips,
 * composer pill and exactly one compact disclaimer line (Legal L-41).
 */

type AiAssistantSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPrompt?: string | null;
  /**
   * Prefill the composer without sending (Explain → Ask). Wins over
   * `initialPrompt` when both are present.
   */
  initialDraft?: string | null;
  /**
   * Monotonic key from `requestCaptainAiAssistant` — required so a second
   * Explain / follow-up re-sends while the sheet is already open and idle.
   */
  promptNonce?: number;
  chatContext?: AiChatContextRequest | null;
  /** One-shot Explain KPI payload for the first Ask send. */
  explainContext?: ExplainKpiToolInput | null;
  captainName?: string | null;
  initialSurface?: "ask" | "recap";
  /** Explicit monthly insights scope (from insights entry points). */
  insightsRequest?: CaptainOpenInsightsDetail | null;
  /** Household viewer — hide ActionProposal Confirm (`AiScope.isReadOnly`). */
  isReadOnly?: boolean;
  actorRole?: HouseholdRole;
  actorUserId?: string | null;
  householdId?: string | null;
  memberCount?: number;
  /** Clears shell `initialPrompt` / nonce once this sheet captured them. */
  onPromptConsumed?: () => void;
};

const COMPOSER_MAX_PX = 132;

export function AiAssistantSheet({
  open,
  onOpenChange,
  initialPrompt = null,
  initialDraft = null,
  promptNonce = 0,
  chatContext = null,
  explainContext = null,
  captainName = null,
  initialSurface = "ask",
  insightsRequest: insightsRequestProp = null,
  isReadOnly = false,
  actorRole = "owner",
  actorUserId = null,
  householdId = null,
  memberCount = 1,
  onPromptConsumed,
}: AiAssistantSheetProps) {
  const copy = useAiAssistantCopy();
  const insightsCopy = useAiInsightsCopy();
  const locale = useLocale();
  const { categoryLabel } = useBudgetCopy();
  const isMobile = useIsMobile();
  const isBottom = isMobile;
  const keyboard = useMobileFormSheetKeyboardLayout(open && isBottom);
  const keyboardStyle: CSSProperties | undefined =
    keyboard.maxHeightPx != null
      ? {
          maxHeight: `${keyboard.maxHeightPx}px`,
          ...(keyboard.bottomPx > 0
            ? { bottom: `${keyboard.bottomPx}px` }
            : {}),
        }
      : undefined;
  const personLabel = useHouseholdPersonFilterLabel(open && memberCount > 1);
  const searchParams = useSearchParams();
  const personFilter = parseHouseholdPersonFilter(
    searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
  const personParam = serializeHouseholdPersonFilter(personFilter);
  const conversationKey = aiAskConversationKey({
    personParam,
    householdId,
    memberCount,
  });
  const canConfirmWrites = canConfirmAiProposalUnderFilter({
    isReadOnly,
    actorRole,
    actorUserId: actorUserId ?? "",
    filter: personFilter,
    entitledMemberCount: memberCount,
  });
  const { toastCaptainError } = useCaptainErrorToast();
  const hasAiChatFeature = useHasFeature("ai_chat");
  const { data: setupProgress } = useBridgeSetupProgress(open);
  const [input, setInput] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [disclosureAcked, setDisclosureAcked] = useState(() =>
    readAskWestaraDisclosureAck(),
  );
  const [surface, setSurface] = useState<"ask" | "recap">(initialSurface);
  const [recapRefreshNonce, setRecapRefreshNonce] = useState(0);
  const [grokErrorContext, setGrokErrorContext] = useState<XaiErrorContext>({});
  const [xaiStatus, setXaiStatus] = useState<XaiIntegrationStatus | null>(null);
  const [xaiFetchSession, setXaiFetchSession] = useState(0);
  const [xaiSettledSession, setXaiSettledSession] = useState(-1);
  const [dismissedProposalId, setDismissedProposalId] = useState<string | null>(
    null,
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const chatMode = chatContext?.mode ?? AI_CHAT_DEFAULT_MODE;
  const chatContextRef = useRef<AiChatContextRequest | null>(chatContext);
  const explainContextRef = useRef<ExplainKpiToolInput | null>(
    explainContext ?? null,
  );
  const [pendingExplainReply, setPendingExplainReply] = useState(false);
  const [explainReplyIds, setExplainReplyIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const personParamRef = useRef(personParam);
  const resolvedCaptainName = captainName?.trim() || copy.roleUser || "You";
  const demoMode = open && isGrokDemoModeEnabled();
  const planUpgradePanel = useMemo(
    () => buildPlanUpgradeRescuePanel({ kind: "ai_gate" }),
    [],
  );

  // Keep latest chatContext / person chip available to the stable transport.
  useEffect(() => {
    chatContextRef.current = chatContext;
  }, [chatContext]);
  useEffect(() => {
    explainContextRef.current = explainContext ?? null;
  }, [explainContext]);
  useEffect(() => {
    personParamRef.current = personParam;
  }, [personParam]);

  /* eslint-disable react-hooks/refs -- stable transport reads latest chatContext via ref inside the *later-invoked* body fn (not at render time of useMemo); avoids resetting chat state */
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/ai/chat",
        body: () => {
          const explain = explainContextRef.current;
          return {
            reuseContext: true,
            person: personParamRef.current,
            ...(chatContextRef.current
              ? { context: chatContextRef.current }
              : {}),
            ...(explain ? { explainContext: explain } : {}),
          };
        },
      }),
    [],
  );
  /* eslint-enable react-hooks/refs */

  const { messages, sendMessage, status, setMessages, error, clearError } =
    useChat({
      transport,
    });

  // Tag the finished assistant turn during render. The id arrives from useChat
  // after send, so an effect would setState synchronously (react-hooks/set-state-in-effect).
  const explainCandidate = messages.at(-1);
  const explainReplyReadyId =
    pendingExplainReply &&
    status === "ready" &&
    !error &&
    explainCandidate?.role === "assistant" &&
    messageText(explainCandidate).trim()
      ? explainCandidate.id
      : null;
  if (explainReplyReadyId) {
    setPendingExplainReply(false);
    setExplainReplyIds((prev) => {
      if (prev.has(explainReplyReadyId)) return prev;
      const next = new Set(prev);
      next.add(explainReplyReadyId);
      return next;
    });
  }

  // Drop the one-shot explain payload after the reply is tagged. Ref write only.
  useEffect(() => {
    if (explainReplyIds.size === 0) return;
    explainContextRef.current = null;
  }, [explainReplyIds]);

  const isBusy = status === "submitted" || status === "streaming";
  const gate = resolveAiAssistantGateUi({
    hasAiChatFeature,
    demoMode,
    hasMessages: messages.length > 0,
    isBusy,
  });
  const { planLocked, showComposer, allowClear } = gate;
  const lastMessage = messages.at(-1);
  const awaitingReply =
    isBusy &&
    (messages.length === 0 ||
      lastMessage?.role === "user" ||
      (lastMessage?.role === "assistant" && !messageText(lastMessage).trim()));
  const actionProposalView = useMemo(() => {
    const fromIntent = buildPrepareExportProposalFromIntent(
      latestUserMessageText(messages),
    );
    if (fromIntent) return fromIntent;
    return latestConfirmableActionProposalFromMessages(messages);
  }, [messages]);

  const onRestoreSession = useCallback(
    (restore: AskPanelSessionRestore) => {
      setMessages(restore.messages);
      setSurface(restore.surface);
      setInput(restore.draft);
      setDismissedProposalId(null);
      setRecapRefreshNonce(0);
      if (restore.messages.length > 0) return;
      void captainFetchJson<{
        conversation?: { messages?: AiChatMessage[] } | null;
      }>("/api/ai/conversation")
        .then((data) => {
          const stored = data.conversation?.messages;
          if (!stored?.length) return;
          const ui = storedMessagesToUiMessages(stored);
          if (ui.length === 0) return;
          setMessages((current) => (current.length > 0 ? current : ui));
        })
        .catch(() => {
          // Greeting stays when the saved thread cannot be loaded.
        });
    },
    [setMessages],
  );

  const {
    resetConversationSession,
    shouldSkipAutoScrollToBottom,
    applyPendingScrollRestore,
  } = useAskPanelSessionPersistence({
    userId: actorUserId,
    conversationKey,
    open,
    hydrated,
    setHydrated,
    surface,
    draft: input,
    messages,
    scrollRef,
    initialSurface,
    onRestore: onRestoreSession,
  });

  const effectiveDisclosureAcked =
    open && hydrated ? readAskWestaraDisclosureAck() : disclosureAcked;

  const shouldFetchXaiStatus = open && !demoMode && !planLocked;
  const [prevShouldFetchXaiStatus, setPrevShouldFetchXaiStatus] =
    useState(shouldFetchXaiStatus);
  if (shouldFetchXaiStatus !== prevShouldFetchXaiStatus) {
    setPrevShouldFetchXaiStatus(shouldFetchXaiStatus);
    if (shouldFetchXaiStatus) {
      setXaiFetchSession((session) => session + 1);
      setXaiSettledSession(-1);
      setXaiStatus(null);
    }
  }
  const xaiStatusFetchSettled =
    shouldFetchXaiStatus && xaiSettledSession === xaiFetchSession;

  useEffect(() => {
    if (!shouldFetchXaiStatus) return;

    const session = xaiFetchSession;
    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/settings/integrations/xai");
        if (cancelled) return;
        if (!res.ok) {
          setXaiStatus(null);
          return;
        }
        const data = (await res.json()) as { status?: XaiIntegrationStatus };
        if (data.status && !cancelled) {
          setXaiStatus(data.status);
          setGrokErrorContext(grokErrorContextFromStatus(data.status));
        }
      } catch {
        if (!cancelled) setXaiStatus(null);
      } finally {
        if (!cancelled) setXaiSettledSession(session);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shouldFetchXaiStatus, xaiFetchSession]);

  const pendingPromptRef = useRef<string | null>(null);
  const pendingPromptNonceRef = useRef(0);
  const lastSentPromptNonceRef = useRef(0);

  const draftPrefillToken =
    !planLocked && open && initialDraft?.trim() && promptNonce > 0
      ? `${promptNonce}:${initialDraft.trim()}`
      : null;
  const [appliedDraftPrefillToken, setAppliedDraftPrefillToken] = useState<
    string | null
  >(null);
  if (draftPrefillToken && draftPrefillToken !== appliedDraftPrefillToken) {
    const draftText = draftPrefillToken.slice(
      draftPrefillToken.indexOf(":") + 1,
    );
    setAppliedDraftPrefillToken(draftPrefillToken);
    setInput(draftText);
  }

  // Capture prompt + nonce while open. Nonce ensures identical text re-queues.
  // Plan-locked sheets never auto-send — user would only hit a failed API call.
  // Skip when a draft was requested — user must press send.
  useEffect(() => {
    if (!open) {
      pendingPromptRef.current = null;
      pendingPromptNonceRef.current = 0;
      return;
    }
    if (planLocked) {
      pendingPromptRef.current = null;
      pendingPromptNonceRef.current = 0;
      return;
    }
    if (initialDraft?.trim()) {
      pendingPromptRef.current = null;
      pendingPromptNonceRef.current = 0;
      return;
    }
    if (open && initialPrompt?.trim() && promptNonce > 0) {
      if (pendingPromptNonceRef.current !== promptNonce) {
        pendingPromptRef.current = initialPrompt.trim();
        pendingPromptNonceRef.current = promptNonce;
        onPromptConsumed?.();
      }
    }
  }, [
    open,
    initialPrompt,
    initialDraft,
    promptNonce,
    planLocked,
    onPromptConsumed,
  ]);

  const noteExplainTurn = useCallback(() => {
    if (explainContextRef.current) setPendingExplainReply(true);
  }, []);

  const appendDemoTurn = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      noteExplainTurn();
      const userMsg: UIMessage = {
        id: `demo-user-${crypto.randomUUID()}`,
        role: "user",
        parts: [{ type: "text", text: trimmed }],
      };
      const assistantMsg: UIMessage = {
        id: `demo-assistant-${crypto.randomUUID()}`,
        role: "assistant",
        parts: [
          {
            type: "text",
            text: copy.pickDemoReply(trimmed, chatMode),
          },
        ],
      };
      setMessages([...messages, userMsg, assistantMsg]);
      setInput("");
    },
    [chatMode, copy, messages, noteExplainTurn, setMessages],
  );

  // Send when ready. Re-runs when disclosure / xAI status changes while open/idle.
  useEffect(() => {
    if (!open || !hydrated || isBusy || !pendingPromptRef.current) {
      return;
    }
    const text = pendingPromptRef.current;
    const nonce = pendingPromptNonceRef.current;
    const decision = resolveInitialPromptSendDecision({
      planLocked,
      demoMode,
      hasDraft: Boolean(initialDraft?.trim()),
      promptText: text,
      xaiStatus,
      disclosureAcked: effectiveDisclosureAcked,
      xaiStatusFetchSettled,
      promptNonce: nonce,
      lastSentPromptNonce: lastSentPromptNonceRef.current,
    });
    if (decision === "skip" || decision === "wait_for_status") {
      return;
    }
    if (decision === "prefill_disclosure") {
      setInput(text);
      return;
    }
    pendingPromptRef.current = null;
    lastSentPromptNonceRef.current = nonce;
    if (decision === "prefill_only") {
      setInput(text);
      return;
    }
    if (decision === "send_demo") {
      appendDemoTurn(text);
      return;
    }
    setInput("");
    noteExplainTurn();
    void sendMessage({ text });
  }, [
    open,
    hydrated,
    isBusy,
    planLocked,
    demoMode,
    sendMessage,
    initialDraft,
    xaiStatus,
    effectiveDisclosureAcked,
    xaiStatusFetchSettled,
    appendDemoTurn,
    noteExplainTurn,
  ]);

  const transportErrorKind = resolveTransportErrorKind(messages);

  const lastMessageId = messages.at(-1)?.id ?? "";
  const scrollKey = `${messages.length}:${lastMessageId}:${status}`;

  useEffect(() => {
    if (!open || !hydrated) return;
    applyPendingScrollRestore();
  }, [open, hydrated, applyPendingScrollRestore]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when messages stream
  useEffect(() => {
    if (!open) return;
    if (shouldSkipAutoScrollToBottom()) {
      applyPendingScrollRestore();
      return;
    }
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
    });
  }, [
    open,
    scrollKey,
    shouldSkipAutoScrollToBottom,
    applyPendingScrollRestore,
  ]);

  // Composer grows from one line to ~5 lines, then scrolls.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "";
    if (input) {
      el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_PX)}px`;
    }
  }, [input]);

  async function handleClear() {
    explainContextRef.current = null;
    setPendingExplainReply(false);
    setExplainReplyIds(new Set());
    setMessages([]);
    setInput("");
    clearError();
    resetConversationSession();
    try {
      await captainFetchJson("/api/ai/conversation", { method: "DELETE" });
      toast.success(copy.toasts.conversationCleared);
    } catch (err) {
      toastCaptainError(copy.toasts.clearFailedTitle, err, {
        fallbackMessage: copy.toasts.clearFailedDescription,
      });
    }
  }

  function submitText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || !gate.allowSend) return;
    if (surface !== "ask") setSurface("ask");

    if (demoMode) {
      appendDemoTurn(trimmed);
      return;
    }

    noteExplainTurn();
    void sendMessage({ text: trimmed });
    setInput("");
  }

  function handleMonthInsightsFollowUp(prompt: string) {
    setSurface("ask");
    submitText(prompt);
  }

  /** Resend the last question after a failed turn (drops the failed tail). */
  function retryLastQuestion() {
    const question = latestUserMessageText(messages).trim();
    if (!question || isBusy) return;
    let cut = messages.length;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user") {
        cut = i;
        break;
      }
    }
    clearError();
    setMessages(messages.slice(0, cut));
    void sendMessage({ text: question });
  }

  const navigateFromSheet = useCallback(() => {
    if (isMobile) onOpenChange(false);
  }, [isMobile, onOpenChange]);

  const starters = copy.starters(chatMode);
  const modeBadgeLabel = copy.modeBadge(chatMode);
  const dailyRemaining =
    xaiStatus != null
      ? Math.max(0, xaiStatus.dailyLimit - xaiStatus.dailyUsed)
      : null;
  const showUsageStrip =
    !demoMode &&
    !planLocked &&
    dailyRemaining != null &&
    xaiStatus != null &&
    xaiStatus.dailyLimit > 0 &&
    dailyRemaining <= Math.ceil(xaiStatus.dailyLimit * 0.2);

  const errorKind =
    !planLocked && error && !demoMode
      ? classifyAiStreamError(error)
      : !planLocked
        ? transportErrorKind
        : null;
  const quotaHit =
    errorKind === "daily_cap" ||
    errorKind === "monthly_cap" ||
    isAiMonthlyLimitKind(errorKind);
  const showAiGateRescue =
    planLocked || (errorKind === "plan_locked" && !demoMode);

  function ackDisclosure() {
    writeAskWestaraDisclosureAck();
    setDisclosureAcked(true);
  }

  const showFirstUse =
    open && !planLocked && !demoMode && hydrated && !effectiveDisclosureAcked;
  const recategorizeOpen =
    open &&
    actionProposalView != null &&
    actionProposalView.proposal.id !== dismissedProposalId;

  // Greeting carries the viewer's first name only in their own view (Ich, or
  // a solo shell). Alle and another member's view say a neutral hello.
  const ownView = personFilter.kind === "me" || personLabel == null;
  const name = ownView ? greetingName(captainName) : null;
  const greetingParts = name
    ? formatMessageParts(copy.greetingNamedTemplate)
    : null;
  const monthLabel = currentMonthLabel(locale);
  const recapInsightsRequest = useMemo(() => {
    if (surface !== "recap") return null;
    return insightsRequestProp ?? resolveRecapInsightsRequest(chatContext);
  }, [surface, insightsRequestProp, chatContext]);
  const recapScopeKey = recapInsightsRequest
    ? `${recapInsightsRequest.scope}:${recapInsightsRequest.year ?? ""}:${recapInsightsRequest.month ?? ""}:${recapInsightsRequest.focusCategory ?? ""}`
    : "idle";
  const scopeLine = [modeBadgeLabel, personLabel].filter(Boolean).join(" · ");
  const scopeChipLabel = planLocked
    ? copy.planLockedBadge
    : (personLabel ?? modeBadgeLabel);
  const lastText = lastMessage ? messageText(lastMessage) : "";
  const answerShown =
    !isBusy &&
    lastMessage?.role === "assistant" &&
    lastText.trim() !== "" &&
    !isAiTransportErrorText(lastText);
  const lastQuestion = latestUserMessageText(messages).trim();
  const followUps = answerShown
    ? copy.followUps(chatMode).filter((item) => item.trim() !== lastQuestion)
    : [];
  const thinkingSteps = buildAskSteps({
    calls:
      lastMessage?.role === "assistant"
        ? askToolCallsFromParts(lastMessage.parts)
        : [],
    mode: chatMode,
    pendingKey: isAskNetWorthMoveQuestion(lastQuestion)
      ? "explainingFigure"
      : null,
  });
  const showStart = surface === "ask" && messages.length === 0;
  const headerTitle =
    surface === "recap" ? copy.recapTab : showStart ? null : copy.title;
  const genericError =
    errorKind === "unknown" && !showAiGateRescue && !demoMode;
  const canSend = !isBusy && input.trim() !== "";

  return (
    <Sheet
      open={open}
      disablePointerDismissal={recategorizeOpen}
      onOpenChange={onOpenChange}
    >
      <SheetContent
        side={isBottom ? "bottom" : "right"}
        dismiss="drag"
        showCloseButton={false}
        overlayClassName="ask-scrim"
        style={keyboardStyle}
        data-testid="ask-westara-sheet"
        data-ask-state={
          surface === "recap" ? "recap" : showStart ? "start" : "chat"
        }
        className={cn(
          "captain-sheet ai-assistant-sheet ask-sheet flex min-h-0 w-full flex-col gap-0 overflow-hidden overscroll-y-contain bg-card p-0 md:max-w-[28rem]",
          // SheetContent sets data-[side=bottom]:h-auto. A definite height
          // keeps grabber / close on screen; unlayered CSS backs this.
          // Top band is --captain-phone-panel-top (status bar plus air).
          "data-[side=bottom]:h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] data-[side=bottom]:max-h-[calc(100dvh-var(--captain-phone-panel-top,3.75rem))] data-[side=bottom]:rounded-t-[1.25rem]",
        )}
      >
        <div className="ask-wash" aria-hidden />
        <AskSheetHeader
          surface={surface}
          headerTitle={headerTitle}
          title={copy.title}
          backAria={copy.backAria}
          menuAria={copy.menuAria}
          allowClear={allowClear}
          onClear={() => void handleClear()}
          onBack={() => setSurface("ask")}
          onRecap={() => setSurface("recap")}
          menuNewChat={copy.menuNewChat}
          recapLink={copy.recapLink(monthLabel)}
          menuWhatItSees={copy.menuWhatItSees}
          onNavigate={navigateFromSheet}
          regenerateAria={insightsCopy.regenerateAria}
          onRefreshRecap={() => setRecapRefreshNonce((n) => n + 1)}
          closeAria={copy.closeAria}
        />
        <AskCreditMeter open={open} />

        <div ref={scrollRef} className="ask-body ai-sheet-scroll">
          {surface === "recap" && recapInsightsRequest ? (
            <section
              className="ask-recap px-4 pb-4 md:px-5"
              data-testid="ask-westara-recap"
            >
              <p className="ask-recap__scope mb-3 text-sm text-muted-foreground">
                {[monthLabel, scopeLine].filter(Boolean).join(" · ")}
              </p>
              <AiInsightsPanel
                key={recapScopeKey}
                request={recapInsightsRequest}
                enabled={open}
                refreshNonce={recapRefreshNonce}
                onFollowUp={handleMonthInsightsFollowUp}
                onNavigate={() => onOpenChange(false)}
                testId="ask-westara-month-insights"
              />
            </section>
          ) : surface === "recap" ? null : (
            <>
              {showFirstUse ? (
                <AskFirstUse
                  copy={copy}
                  onAck={ackDisclosure}
                  onNavigate={navigateFromSheet}
                />
              ) : null}

              {demoMode ? (
                <SheetDescription className="ask-note">
                  {copy.demoBannerLead}{" "}
                  <Link
                    href="/settings/integrations#intelligence"
                    className="underline-offset-2 hover:underline"
                  >
                    {copy.demoBannerHubLink}
                  </Link>
                </SheetDescription>
              ) : planLocked ? (
                <SheetDescription className="ask-note">
                  {copy.sheetDescriptionLocked}
                </SheetDescription>
              ) : null}

              {showAiGateRescue ? (
                <div className="ask-rescue">
                  <PlanUpgradeRescueCard
                    panel={planUpgradePanel}
                    variant="compact"
                    persistent
                  />
                </div>
              ) : null}

              {showStart ? (
                <AskStartScreen
                  greetingParts={greetingParts}
                  name={name}
                  copy={copy}
                  scopeLine={scopeLine}
                  planLocked={planLocked}
                  starters={starters}
                  onStarter={submitText}
                  noData={lacksOwnFigures(setupProgress?.snapshot)}
                  onNavigate={navigateFromSheet}
                  monthLabel={monthLabel}
                  onRecap={() => setSurface("recap")}
                />
              ) : (
                <AskChatThread
                  messages={messages}
                  isBusy={isBusy}
                  lastMessage={lastMessage}
                  demoMode={demoMode}
                  planLocked={planLocked}
                  copy={copy}
                  person={personParam}
                  onNavigate={navigateFromSheet}
                  awaitingReply={awaitingReply}
                  thinkingSteps={thinkingSteps}
                  genericError={genericError}
                  errorKind={errorKind}
                  showAiGateRescue={showAiGateRescue}
                  onRetry={retryLastQuestion}
                  quotaHit={quotaHit}
                  captainName={resolvedCaptainName}
                  errorContext={grokErrorContext}
                  actionProposalView={actionProposalView}
                  categoryLabel={categoryLabel}
                  onReviewProposal={() => setDismissedProposalId(null)}
                  explainReplyIds={explainReplyIds}
                />
              )}
            </>
          )}
        </div>

        <footer className="ask-foot">
          {followUps.length > 0 && surface === "ask" ? (
            <AskFollowupChips
              items={followUps}
              ariaLabel={copy.followUpsAria}
              onSelect={submitText}
            />
          ) : null}

          {showUsageStrip && dailyRemaining != null ? (
            <p className="ask-usage" aria-live="polite">
              {dailyRemaining <= 5
                ? copy.usageStripLow(dailyRemaining)
                : copy.usageStrip(dailyRemaining)}
            </p>
          ) : null}

          {showComposer ? (
            <AskComposerForm
              canSend={canSend}
              onSubmit={submitText}
              input={input}
              onInput={setInput}
              copy={copy}
              scopeAria={copy.scopeChipAria(
                [modeBadgeLabel, personLabel].filter(Boolean).join(", "),
              )}
              scopeChipLabel={scopeChipLabel}
              isBusy={isBusy}
              composerRef={composerRef}
              note={!demoMode ? <AiCompactNote /> : null}
            />
          ) : null}
        </footer>
      </SheetContent>
      <AiRecategorizeConfirmSheet
        open={
          open &&
          actionProposalView != null &&
          actionProposalView.proposal.id !== dismissedProposalId
        }
        onOpenChange={(next) => {
          if (!next && actionProposalView) {
            setDismissedProposalId(actionProposalView.proposal.id);
          }
        }}
        view={actionProposalView}
        isReadOnly={isReadOnly}
        person={personParam}
        personLabel={personLabel}
        canConfirmWrites={canConfirmWrites}
      />
    </Sheet>
  );
}

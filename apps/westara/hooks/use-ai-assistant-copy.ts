"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import type { AskStepKey } from "@/lib/captain/ai/ai-ask-steps-shared";
import type { AiChatContextMode } from "@/lib/captain/ai/ai-chat-context-shared";
import { AI_CHAT_DEFAULT_MODE } from "@/lib/captain/ai/ai-chat-context-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type DemoReplies = {
  default: string;
  overweight: string;
  momentum: string;
  budget?: string;
  bridge?: string;
};

type ModeStringMap = Partial<Record<AiChatContextMode, string>>;
type ModePromptsMap = Partial<Record<AiChatContextMode, string[]>>;

function pickDemoReplyFromReplies(
  prompt: string,
  demoReplies: DemoReplies,
  mode: AiChatContextMode = AI_CHAT_DEFAULT_MODE,
): string {
  const lower = prompt.toLowerCase();
  if (
    lower.includes("overweight") ||
    lower.includes("concentration") ||
    lower.includes("übergewichtet") ||
    lower.includes("konzentration") ||
    lower.includes("risk") ||
    lower.includes("risiko")
  ) {
    return demoReplies.overweight;
  }
  if (lower.includes("momentum")) {
    return demoReplies.momentum;
  }
  if (
    mode === "budget" ||
    mode === "household" ||
    lower.includes("budget") ||
    lower.includes("overspend") ||
    lower.includes("über") ||
    lower.includes("kategorie")
  ) {
    return demoReplies.budget ?? demoReplies.default;
  }
  if (
    mode === "bridge" ||
    lower.includes("cash") ||
    lower.includes("family") ||
    lower.includes("haushalt") ||
    lower.includes("vermögen")
  ) {
    return demoReplies.bridge ?? demoReplies.default;
  }
  return demoReplies.default;
}

function readModePrompts(
  raw: unknown,
  mode: AiChatContextMode,
  fallback: string[],
): string[] {
  if (!raw || typeof raw !== "object") return fallback;
  const map = raw as ModePromptsMap;
  const list = map[mode];
  return Array.isArray(list) && list.length > 0 ? list : fallback;
}

function readModeString(
  raw: unknown,
  mode: AiChatContextMode,
  fallback: string,
): string {
  if (!raw || typeof raw !== "object") return fallback;
  const map = raw as ModeStringMap;
  const value = map[mode];
  return typeof value === "string" && value.trim() ? value : fallback;
}

/** One start-screen starter: a small category tag and the question sent. */
export type AskStarter = { tag: string; q: string };

function readModeStarters(raw: unknown, mode: AiChatContextMode): AskStarter[] {
  if (!raw || typeof raw !== "object") return [];
  const list = (raw as Partial<Record<AiChatContextMode, unknown>>)[mode];
  if (!Array.isArray(list)) return [];
  return list.filter(
    (row): row is AskStarter =>
      !!row &&
      typeof row === "object" &&
      typeof (row as AskStarter).tag === "string" &&
      typeof (row as AskStarter).q === "string",
  );
}

export function useAiAssistantCopy() {
  const t = useTranslations("aiAssistant");

  const suggestedPromptsDefault = useMemo(
    () => t.raw("suggestedPrompts") as string[],
    [t],
  );

  const demoReplies = useMemo(() => t.raw("demoReplies") as DemoReplies, [t]);

  const pickDemoReply = useCallback(
    (prompt: string, mode: AiChatContextMode = AI_CHAT_DEFAULT_MODE) =>
      pickDemoReplyFromReplies(prompt, demoReplies, mode),
    [demoReplies],
  );

  const suggestedPromptsRecap = useMemo(() => {
    const raw = t.raw("suggestedPromptsRecap");
    return Array.isArray(raw) && raw.length > 0
      ? (raw as string[])
      : suggestedPromptsDefault;
  }, [t, suggestedPromptsDefault]);

  const modeBadge = useCallback(
    (mode: AiChatContextMode = AI_CHAT_DEFAULT_MODE) =>
      readModeString(t.raw("modeBadge"), mode, ""),
    [t],
  );

  const starters = useCallback(
    (mode: AiChatContextMode = AI_CHAT_DEFAULT_MODE): AskStarter[] => {
      const raw = t.raw("starters");
      const own = readModeStarters(raw, mode);
      return own.length > 0 ? own : readModeStarters(raw, AI_CHAT_DEFAULT_MODE);
    },
    [t],
  );

  const followUps = useCallback(
    (mode: AiChatContextMode = AI_CHAT_DEFAULT_MODE): string[] =>
      readModePrompts(t.raw("followUps"), mode, []),
    [t],
  );

  const stepLabel = useCallback((key: AskStepKey) => t(`steps.${key}`), [t]);

  return useMemo(
    () => ({
      disclaimer: t("disclaimer"),
      starters,
      followUps,
      stepLabel,
      greeting: (name: string | null) =>
        name
          ? formatMessage(t.raw("greetingNamed") as string, { name })
          : t("greetingNeutral"),
      greetingNamedTemplate: t.raw("greetingNamed") as string,
      purpose: t("purpose"),
      scopeChipAria: (scope: string) =>
        formatMessage(t.raw("scopeChipAria") as string, { scope }),
      recapLink: (month: string) =>
        formatMessage(t.raw("recapLink") as string, { month }),
      recapLinkSub: t("recapLinkSub"),
      menuAria: t("menuAria"),
      menuNewChat: t("menuNewChat"),
      menuWhatItSees: t("menuWhatItSees"),
      backAria: t("backAria"),
      lessInfo: t("lessInfo"),
      moreInfo: t("moreInfo"),
      followUpsAria: t("followUpsAria"),
      answerAria: t("answerAria"),
      sourceAria: (n: number, label: string) =>
        formatMessage(t.raw("sourceAria") as string, { n, label }),
      errorTitle: t("errorTitle"),
      errorBody: t("errorBody"),
      retry: t("retry"),
      suggestedPrompts: suggestedPromptsDefault,
      suggestedPromptsRecap,
      emptyDescriptionRecap: t("emptyDescriptionRecap"),
      demoReplies,
      pickDemoReply,
      modeBadge,
      usageStrip: (remaining: number) =>
        formatMessage(t.raw("usageStrip"), { remaining }),
      usageStripLow: (remaining: number) =>
        formatMessage(t.raw("usageStripLow"), { remaining }),
      title: t("title"),
      firstUseTitle: t("firstUseTitle"),
      firstUseBody: t("firstUseBody"),
      firstUseAdvice: t("firstUseAdvice"),
      firstUseAck: t("firstUseAck"),
      firstUseLearnMore: t("firstUseLearnMore"),
      sheetDescriptionDemo: t("sheetDescriptionDemo"),
      sheetDescriptionLocked: t("sheetDescriptionLocked"),
      planLockedBadge: t("planLockedBadge"),
      lockedExamplesLabel: t("lockedExamplesLabel"),
      lockedDemoLink: t("lockedDemoLink"),
      askTab: t("askTab"),
      recapTab: t("recapTab"),
      recapEmpty: t("recapEmpty"),
      recapAria: t("recapAria"),
      recapCategoriesHeading: t("recapCategoriesHeading"),
      feedback: {
        up: t("feedbackUp"),
        down: t("feedbackDown"),
        thanks: t("feedbackThanks"),
        wrongBecause: t("wrongBecause"),
        reasons: {
          wrong_number: t("feedbackReasons.wrong_number"),
          wrong_scope: t("feedbackReasons.wrong_scope"),
          not_helpful: t("feedbackReasons.not_helpful"),
          other: t("feedbackReasons.other"),
        },
      },
      recategorizeTitle: t("recategorizeTitle"),
      recategorizeConfirm: t("recategorizeConfirm"),
      recategorizeDismiss: t("recategorizeDismiss"),
      recategorizeCount: t.raw("recategorizeCount") as string,
      recategorizeFromTo: t.raw("recategorizeFromTo") as string,
      recategorizeApplying: t("recategorizeApplying"),
      recategorizeApplied: t.raw("recategorizeApplied") as string,
      recategorizeFailed: t("recategorizeFailed"),
      recategorizeReadOnly: t("recategorizeReadOnly"),
      recategorizeReview: t("recategorizeReview"),
      proposalReview: t("proposalReview"),
      ruleProposalCount: t.raw("ruleProposalCount") as string,
      createRuleTitle: t("createRuleTitle"),
      createRuleApplied: t.raw("createRuleApplied") as string,
      createRuleFailed: t("createRuleFailed"),
      applyRuleTitle: t("applyRuleTitle"),
      applyRuleApplied: t.raw("applyRuleApplied") as string,
      applyRuleFailed: t("applyRuleFailed"),
      linkTransferTitle: t("linkTransferTitle"),
      linkTransferCount: t.raw("linkTransferCount") as string,
      linkTransferPreview: t("linkTransferPreview"),
      linkTransferApplied: t.raw("linkTransferApplied") as string,
      linkTransferFailed: t("linkTransferFailed"),
      adjustEnvelopeTitle: t("adjustEnvelopeTitle"),
      adjustEnvelopeTitleWithCategory: (category: string) =>
        formatMessage(
          (t.has("adjustEnvelopeTitleWithCategory")
            ? t.raw("adjustEnvelopeTitleWithCategory")
            : "Adjust envelope: {category}") as string,
          { category },
        ),
      adjustEnvelopeSource: t("adjustEnvelopeSource"),
      adjustEnvelopeApplied: t("adjustEnvelopeApplied"),
      adjustEnvelopeFailed: t("adjustEnvelopeFailed"),
      prepareExportTitle: t("prepareExportTitle"),
      prepareExportSubtitle: t("prepareExportSubtitle"),
      prepareExportBody: t("prepareExportBody"),
      prepareExportFormat: (format: string) =>
        formatMessage(t.raw("prepareExportFormat") as string, { format }),
      prepareExportApplied: t("prepareExportApplied"),
      prepareExportFailed: t("prepareExportFailed"),
      markAttributionTitle: t("markAttributionTitle"),
      markAttributionSubtitle: t("markAttributionSubtitle"),
      markAttributionBody: t("markAttributionBody"),
      markAttributionApplied: t("markAttributionApplied"),
      markAttributionFailed: t("markAttributionFailed"),
      markAttributionLabel: (value: string) => {
        if (value === "mine") return t("markAttributionLabels.mine");
        if (value === "joint") return t("markAttributionLabels.joint");
        if (value === "partner") return t("markAttributionLabels.partner");
        if (value === "unassigned")
          return t("markAttributionLabels.unassigned");
        return value;
      },
      clearConversationAria: t("clearConversationAria"),
      closeAria: t("closeAria"),
      demoBannerLead: t("demoBannerLead"),
      demoBannerHubLink: t("demoBannerHubLink"),
      emptyDescriptionDemo: t("emptyDescriptionDemo"),
      emptyDescriptionFollowUp: t("emptyDescriptionFollowUp"),
      emptyDescriptionDefault: t("emptyDescriptionDefault"),
      roleUser: t("roleUser"),
      roleAssistant: t("roleAssistant"),
      copyReplyLabel: t("copyReplyLabel"),
      replyCopied: t("replyCopied"),
      thinking: t("thinking"),
      messageLabel: t("messageLabel"),
      messagePlaceholder: t("messagePlaceholder"),
      send: t("send"),
      toasts: {
        assistantTitle: t("toasts.assistantTitle"),
        dailyCapDescription: t("toasts.dailyCapDescription"),
        conversationCleared: t("toasts.conversationCleared"),
        clearFailedTitle: t("toasts.clearFailedTitle"),
        clearFailedDescription: t("toasts.clearFailedDescription"),
      },
    }),
    [
      t,
      suggestedPromptsDefault,
      suggestedPromptsRecap,
      demoReplies,
      pickDemoReply,
      modeBadge,
      starters,
      followUps,
      stepLabel,
    ],
  );
}

export type AiAssistantCopy = ReturnType<typeof useAiAssistantCopy>;

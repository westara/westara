"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { XaiModelId } from "@/lib/captain/integrations/xai-integration-shared";
import { formatMessage } from "@/lib/i18n/message-format";

const HUB_TAB_IDS = ["overview", "connect"] as const;
export type GrokHubTabId = (typeof HUB_TAB_IDS)[number];

const MODEL_ENTRIES: { id: XaiModelId; key: string }[] = [
  { id: "grok-4.7", key: "grok47" },
  { id: "grok-4.6", key: "grok46" },
  { id: "grok-4.5", key: "grok45" },
  { id: "grok-4.3", key: "grok43" },
  { id: "grok-4.20-reasoning", key: "grok420Reasoning" },
  { id: "grok-4.20-non-reasoning", key: "grok420NonReasoning" },
  { id: "grok-4-heavy", key: "grok4Heavy" },
];

export function useGrokHubCopy() {
  const t = useTranslations("grokHub");
  const planT = useTranslations("grokPlan");

  return useMemo(() => {
    const includedTitle = planT("includedTitle");

    const models = MODEL_ENTRIES.map(({ id, key }) => ({
      id,
      label: t(`models.${key}.label`),
      description: t(`models.${key}.description`),
      badge: t(`models.${key}.badge`),
    }));

    const hubTabs = HUB_TAB_IDS.map((id) => ({
      id,
      label: t(`tabs.${id}`),
    }));

    return {
      title: t("title"),
      tablistAria: t("tablistAria"),
      hubTabs,
      descriptionIncluded: t("descriptionIncluded"),
      descriptionDefault: t("descriptionDefault"),
      openGrok: t("openGrok"),
      demoOn: t("demoOn"),
      demoMode: t("demoMode"),
      demoSectionTitle: t("demoSectionTitle"),
      demoSectionHint: t("demoSectionHint"),
      clearHistory: t("clearHistory"),
      usage: {
        dailyQuota: t("usage.dailyQuota"),
        usedOfLimit: (used: number, limit: number, remaining: number) =>
          formatMessage(t.raw("usage.usedOfLimit"), {
            used: String(used),
            limit: String(limit),
            remaining: String(remaining),
          }),
        tooltip: t("usage.tooltip"),
        progressAria: (used: number, limit: number) =>
          formatMessage(t.raw("usage.progressAria"), {
            used: String(used),
            limit: String(limit),
          }),
        resetsUtc: t("usage.resetsUtc"),
        monthlyQuota: t("usage.monthlyQuota"),
        monthlyQuotaHousehold: t("usage.monthlyQuotaHousehold"),
        monthlyUsedOfLimit: (used: number, limit: number, remaining: number) =>
          formatMessage(t.raw("usage.monthlyUsedOfLimit"), {
            used: String(used),
            limit: String(limit),
            remaining: String(remaining),
          }),
        monthlyProgressAria: (used: number, limit: number) =>
          formatMessage(t.raw("usage.monthlyProgressAria"), {
            used: String(used),
            limit: String(limit),
          }),
        monthlyResetsOn: (date: string) =>
          formatMessage(t.raw("usage.monthlyResetsOn"), { date }),
        note80: t("usage.note80"),
        note100: t("usage.note100"),
      },
      path: {
        liveByok: t("path.liveByok"),
        livePlatform: t("path.livePlatform"),
        includedSetup: t("path.includedSetup"),
        planRequired: t("path.planRequired"),
        notConnected: t("path.notConnected"),
        whoPaysCustomer: t("path.whoPaysCustomer"),
        whoPaysPlatform: t("path.whoPaysPlatform"),
        whoPaysNone: t("path.whoPaysNone"),
        testVerified: t("path.testVerified"),
        keySavedTest: t("path.keySavedTest"),
      },
      badges: {
        demoMode: t("badges.demoMode"),
        connectionVerified: t("badges.connectionVerified"),
        keySavedTestRecommended: t("badges.keySavedTestRecommended"),
        includedActivating: formatMessage(t.raw("badges.includedActivating"), {
          includedTitle,
        }),
        notConnected: t("badges.notConnected"),
        previewOnly: t("badges.previewOnly"),
        captainManaged: t("badges.captainManaged"),
      },
      activeKey: (masked: string) =>
        formatMessage(t.raw("activeKey"), { masked }),
      copyMasked: t("copyMasked"),
      activeModel: (label: string) =>
        formatMessage(t.raw("activeModel"), { label }),
      lastTest: (testedAt: string) =>
        formatMessage(t.raw("lastTest"), { testedAt }),
      lastTestOk: (latencyMs: number, preview: string) =>
        formatMessage(t.raw("lastTestOk"), {
          latencyMs: String(latencyMs),
          preview,
        }),
      models,
      includedCard: {
        familyPlan: t("includedCard.familyPlan"),
        proPlan: t("includedCard.proPlan"),
        managedActive: t("includedCard.managedActive"),
        managedPendingTitle: t("includedCard.managedPendingTitle"),
        managedPendingBody: t("includedCard.managedPendingBody"),
        privacyScope: t("includedCard.privacyScope"),
      },
      connect: {
        freePlanTitle: t("connect.freePlanTitle"),
        freePlanBody: t("connect.freePlanBody"),
        viewPlans: t("connect.viewPlans"),
        consumerNote: t("connect.consumerNote"),
        byokOwnDataOnly: t("connect.byokOwnDataOnly"),
        personalApiKeyBadge: t("connect.personalApiKeyBadge"),
        developerApiKey: t("connect.developerApiKey"),
        replaceApiKey: t("connect.replaceApiKey"),
        apiKey: t("connect.apiKey"),
        apiKeyPlaceholder: t("connect.apiKeyPlaceholder"),
        showApiKey: t("connect.showApiKey"),
        hideApiKey: t("connect.hideApiKey"),
        getKey: t("connect.getKey"),
        testConnection: t("connect.testConnection"),
        saveApiKey: t("connect.saveApiKey"),
        removePersonalKey: t("connect.removePersonalKey"),
        removePersonalKeyHint: t("connect.removePersonalKeyHint"),
        keysEncrypted: t("connect.keysEncrypted"),
        troubleshootingHelp: t("connect.troubleshootingHelp"),
        advancedTitleIncluded: t("connect.advancedTitleIncluded"),
        advancedTitleFree: t("connect.advancedTitleFree"),
        advancedDescIncluded: t("connect.advancedDescIncluded"),
        advancedDescFree: t("connect.advancedDescFree"),
        advancedDescByok: t("connect.advancedDescByok"),
      },
      model: {
        pickerLabel: t("model.pickerLabel"),
        warRoomDepth: t("model.warRoomDepth"),
        warRoomLink: t("model.warRoomLink"),
        warRoomOn: t("model.warRoomOn"),
        warRoomOff: t("model.warRoomOff"),
      },
      toasts: {
        saveFailed: t("toasts.saveFailed"),
        couldNotSaveSettings: t("toasts.couldNotSaveSettings"),
        testFailed: t("toasts.testFailed"),
        grokOnline: (latencyMs: number) =>
          formatMessage(t.raw("toasts.grokOnline"), {
            latencyMs: String(latencyMs),
          }),
        connectionFailedTitle: t("toasts.connectionFailedTitle"),
        connectionFailedDescription: t("toasts.connectionFailedDescription"),
        modelSaved: t("toasts.modelSaved"),
        warRoomDepthOn: t("toasts.warRoomDepthOn"),
        warRoomDepthOff: t("toasts.warRoomDepthOff"),
        apiKeySaved: t("toasts.apiKeySaved"),
        personalKeyRemoved: t("toasts.personalKeyRemoved"),
        conversationCleared: t("toasts.conversationCleared"),
        clearConversationFailed: t("toasts.clearConversationFailed"),
        demoEnabledTitle: t("toasts.demoEnabledTitle"),
        demoDisabledTitle: t("toasts.demoDisabledTitle"),
        demoEnabledDescription: t("toasts.demoEnabledDescription"),
        demoDisabledDescription: t("toasts.demoDisabledDescription"),
        maskedKeyCopied: t("toasts.maskedKeyCopied"),
        couldNotCopy: t("toasts.couldNotCopy"),
        grokOnProFamily: t("toasts.grokOnProFamily"),
        connectGrokFirst: t("toasts.connectGrokFirst"),
        connectGrokFreeDescription: t("toasts.connectGrokFreeDescription"),
      },
    };
  }, [t, planT]);
}

export type GrokHubCopy = ReturnType<typeof useGrokHubCopy>;
